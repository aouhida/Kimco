import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";
import { plainMessage } from "@/lib/errors";
import {
  OPEN_STATUSES, STATUS_META, collapseGroups, computeRecertDue, detectConflicts,
  filterNeedsMyAnswer, fmtTime12, getDateRange, parseIsoDate, shiftAnchorDate, todayInTz,
  type CalAppt, type CalView,
} from "@/calendar/calendarLogic";
import { useCalendarSession } from "@/calendar/calendarStore";
import { appointmentsApi } from "@/data/appointments";
import { setupApi } from "@/data/setup";
import { rosterApi, type PersonRow } from "@/data/roster";
import { reportsApi } from "@/data/reports";
import { evalsApi, equipLabel } from "@/data/evals";
import { CalendarToolbar } from "@/components/calendar/CalendarToolbar";
import { CalendarLegend } from "@/components/calendar/CalendarLegend";
import { MiniMonth } from "@/components/calendar/MiniMonth";
import { NeedsAnswerList } from "@/components/calendar/NeedsAnswerList";
import { TimeGrid } from "@/components/calendar/TimeGrid";
import { DayList } from "@/components/calendar/DayList";
import { MonthGrid } from "@/components/calendar/MonthGrid";
import { EvalDetails } from "@/components/calendar/EvalDetails";
import { ScheduleEvalDialog } from "@/components/calendar/ScheduleEvalDialog";

function formatRangeLabel(view: CalView, start: string, end: string, anchor: string): string {
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    parseIsoDate(iso).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
  if (view === "day") return fmt(anchor, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  if (view === "month") return fmt(anchor, { month: "long", year: "numeric" });
  return `${fmt(start, { month: "short", day: "numeric" })} – ${fmt(end, { month: "short", day: "numeric", year: "numeric" })}`;
}

export function CalendarPage() {
  const { role, can, profile } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [session, setSession] = useCalendarSession();
  const { view, date, filters, selectedId } = session;

  const [winWidth, setWinWidth] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 1280));
  const [schedPerson, setSchedPerson] = useState<PersonRow | null>(null);
  const [editAppt, setEditAppt] = useState<CalAppt | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const schedDialogOpen = !!schedPerson || !!editAppt;
  const anyModalOpen = schedDialogOpen || rosterOpen;
  const dialogOpenRef = useRef(anyModalOpen);
  dialogOpenRef.current = anyModalOpen;
  const paneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Support deep link ?appt=<id>
  useEffect(() => {
    const qId = params.get("appt");
    if (qId) {
      setSession({ selectedId: qId });
      setParams({}, { replace: true });
    }
  }, [params, setParams, setSession]);

  const range = useMemo(() => getDateRange(view, date), [view, date]);

  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const branches = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const evaluators = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators });
  const certTypes = useQuery({ queryKey: ["cert-types-full"], queryFn: appointmentsApi.certTypes });
  const equipAll = useQuery({ queryKey: ["equipment-all"], queryFn: evalsApi.equipment });
  const people = useQuery({ queryKey: ["people"], queryFn: rosterApi.people, enabled: can("schedule") >= 1 || role === "admin" });

  // Group timezone for "today" (fallback to first visible group or browser)
  const displayTz = useMemo(() => {
    if (filters.groupId) return groups.data?.find((g) => g.id === filters.groupId)?.timezone;
    return groups.data?.[0]?.timezone;
  }, [groups.data, filters.groupId]);
  const todayIso = todayInTz(displayTz);

  // CAL-10: Appointments for range, keyed by range (never refetched on filter changes)
  const apptsQ = useQuery({
    queryKey: ["cal-appts", range.start, range.end],
    queryFn: () => appointmentsApi.range(range.start, range.end),
    refetchInterval: anyModalOpen ? false : 60_000,
  });

  // CAL-12: Recert due only when user has report_due
  const recertQ = useQuery({
    queryKey: ["cal-recert", range.start, range.end],
    queryFn: reportsApi.peopleStatus,
    enabled: can("report_due") >= 1,
    refetchInterval: anyModalOpen ? false : 60_000,
  });

  // CAL-13: Needs your answer
  const needsQ = useQuery({
    queryKey: ["cal-needs-answer", todayIso],
    queryFn: () => appointmentsApi.needsAnswer(todayIso),
    refetchInterval: anyModalOpen ? false : 60_000,
  });

  // Selected appointment fallback if opened from NeedsAnswer or deep link outside current range
  const selectedFromRange = apptsQ.data?.find((a) => a.id === selectedId) ?? needsQ.data?.find((a) => a.id === selectedId) ?? null;
  const selectedOneQ = useQuery({
    queryKey: ["appt-one", selectedId],
    queryFn: async () => (await appointmentsApi.one(selectedId!))[0] ?? null,
    enabled: !!selectedId && !selectedFromRange,
  });
  const selectedAppt = selectedFromRange ?? selectedOneQ.data ?? null;

  // CAL-120 & CAL-121: Supabase Realtime on appointments; never repaints under open dialog
  useEffect(() => {
    const client = supabase();
    const channel = client
      .channel("cal-appointments-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, () => {
        if (dialogOpenRef.current) return;
        void qc.invalidateQueries({ queryKey: ["cal-appts"] });
        void qc.invalidateQueries({ queryKey: ["cal-needs-answer"] });
      })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [qc]);

  const myEvaluatorIds = useMemo(
    () => new Set((evaluators.data ?? []).filter((e) => profile?.id && e.user_id === profile.id).map((e) => e.id)),
    [evaluators.data, profile?.id]
  );
  const isCertifier = role === "evaluator" || myEvaluatorIds.size > 0;
  const canSchedule = role === "admin" || (role !== "client" && can("schedule") >= 1);

  // Browser-side filtering (no refetch on filter changes)
  const groupById = useMemo(() => new Map((groups.data ?? []).map((g) => [g.id, g])), [groups.data]);
  const locById = useMemo(() => new Map((locations.data ?? []).map((l) => [l.id, l])), [locations.data]);

  const filteredAppts = useMemo(() => {
    return (apptsQ.data ?? []).filter((a) => {
      const loc = locById.get(a.building_id);
      const grp = loc ? groupById.get(loc.campus_id) : (a.campus_id ? groupById.get(a.campus_id) : undefined);
      if (filters.accountId && grp?.client_id !== filters.accountId) return false;
      if (filters.branchId && grp?.branch_id !== filters.branchId) return false;
      if (filters.groupId && grp?.id !== filters.groupId) return false;
      if (filters.buildingId && a.building_id !== filters.buildingId) return false;
      if (filters.evaluatorId && a.evaluator_id !== filters.evaluatorId) return false;
      if (filters.onlyMe && !myEvaluatorIds.has(a.evaluator_id)) return false;
      if (filters.status === "open" && !OPEN_STATUSES.has(a.status)) return false;
      if (filters.status !== "open" && filters.status !== "all" && a.status !== filters.status) return false;
      return true;
    });
  }, [apptsQ.data, filters, locById, groupById, myEvaluatorIds]);

  // CAL-60..63: Double-booking detection across all open appointments loaded for the range
  const conflictsByAppt = useMemo(() => detectConflicts(apptsQ.data ?? []), [apptsQ.data]);
  const shownConflictCount = useMemo(() => filteredAppts.filter((a) => conflictsByAppt.has(a.id)).length, [filteredAppts, conflictsByAppt]);

  const items = useMemo(() => collapseGroups(filteredAppts), [filteredAppts]);
  const allEvaluatorIds = useMemo(() => (evaluators.data ?? []).map((e) => e.id), [evaluators.data]);
  const evaluatorsInView = useMemo(() => {
    const ids = new Set(filteredAppts.map((a) => a.evaluator_id));
    return (evaluators.data ?? []).filter((e) => ids.has(e.id));
  }, [filteredAppts, evaluators.data]);

  // CAL-70..72: Recert-due counts limited to Branch, Group, Location filters
  const recertByDay = useMemo(() => {
    if (!recertQ.data) return new Map();
    const scopedPeople = recertQ.data.filter((p) => {
      if (filters.groupId) {
        const g = groupById.get(filters.groupId);
        if (g && p.campus !== g.name) return false;
      }
      if (filters.buildingId) {
        const l = locById.get(filters.buildingId);
        if (l && p.building !== l.code) return false;
      }
      if (filters.branchId || filters.accountId) {
        const matchGroup = (groups.data ?? []).find((g) => g.name === p.campus);
        if (filters.branchId && matchGroup?.branch_id !== filters.branchId) return false;
        if (filters.accountId && matchGroup?.client_id !== filters.accountId) return false;
      }
      return true;
    });
    return computeRecertDue(scopedPeople, apptsQ.data ?? [], range.start, range.end);
  }, [recertQ.data, apptsQ.data, range.start, range.end, filters, groupById, locById, groups.data]);

  const needsAnswerItems = useMemo(
    () => filterNeedsMyAnswer(needsQ.data ?? [], myEvaluatorIds, canSchedule),
    [needsQ.data, myEvaluatorIds, canSchedule]
  );

  const shadedDays = useMemo(() => new Set(view === "month" ? [] : range.days), [view, range.days]);
  const rangeLabel = formatRangeLabel(view, range.start, range.end, date);

  const selectAppt = (id: string) => {
    setSession({ selectedId: id });
    if (winWidth <= 1000) {
      setTimeout(() => paneRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };

  // CAL-110: Print schedule table and log via log_print
  const handlePrint = () => {
    void reportsApi.logPrint("calendar", null, `${view} ${range.start}..${range.end}`);
    window.print();
  };

  const activeFilterSummary = [
    filters.accountId && `Account: ${accounts.data?.find((a) => a.id === filters.accountId)?.name ?? ""}`,
    filters.branchId && `Branch: ${branches.data?.find((b) => b.id === filters.branchId)?.name ?? ""}`,
    filters.groupId && `Group: ${groupById.get(filters.groupId)?.name ?? ""}`,
    filters.buildingId && `Location: ${locById.get(filters.buildingId)?.code ?? ""}`,
    filters.evaluatorId && `Certifier: ${evaluators.data?.find((e) => e.id === filters.evaluatorId)?.full_name ?? ""}`,
    filters.onlyMe && "Only me",
    `Status: ${filters.status === "open" ? "Open" : filters.status === "all" ? "All" : STATUS_META[filters.status]?.label ?? filters.status}`,
  ].filter(Boolean).join(" · ");

  const isNarrow = winWidth <= 720;
  const isStacked = winWidth <= 1000;
  const equipName = (id: string) => { const e = equipAll.data?.find((x) => x.config_id === id); return e ? equipLabel(e) : ""; };

  return (
    <div className="space-y-3">
      <CalendarToolbar
        view={view}
        rangeLabel={rangeLabel}
        filters={filters}
        accounts={accounts.data ?? []}
        branches={branches.data ?? []}
        groups={groups.data ?? []}
        locations={locations.data ?? []}
        evaluators={evaluators.data ?? []}
        isCertifier={isCertifier}
        canSchedule={canSchedule}
        people={people.data ?? []}
        onView={(v) => setSession({ view: v })}
        onShift={(d) => setSession({ date: shiftAnchorDate(view, date, d) })}
        onToday={() => setSession({ date: todayIso })}
        onFilters={(patch) => setSession((prev) => ({ ...prev, filters: { ...prev.filters, ...patch } }))}
        onPrint={handlePrint}
        onPickSchedulePerson={(p) => setSchedPerson(p)}
      />

      <CalendarLegend
        certTypes={certTypes.data ?? []}
        evaluatorsInView={evaluatorsInView}
        allEvaluatorIds={allEvaluatorIds}
        conflictCount={shownConflictCount}
      />

      {apptsQ.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(apptsQ.error)}</p>}

      {/* Main 3-column desktop / stacked <=1000px layout */}
      <div className={`grid gap-4 ${rosterOpen ? "" : "no-print"} ${isStacked ? "grid-cols-1" : selectedAppt ? "grid-cols-[240px_minmax(0,1fr)_340px]" : "grid-cols-[240px_minmax(0,1fr)]"}`}>
        <aside className="no-print space-y-4">
          <MiniMonth anchorDate={date} todayIso={todayIso} shadedDays={shadedDays} onSelectDate={(iso) => setSession({ date: iso })} />
          <NeedsAnswerList items={needsAnswerItems} onPick={(d, id) => { setSession({ date: d, selectedId: id }); }} />
        </aside>

        <div className="no-print min-w-0">
          {view === "month" ? (
            <MonthGrid
              days={range.days} anchorDate={date} todayIso={todayIso} items={items}
              selectedApptId={selectedId} myEvaluatorIds={myEvaluatorIds} conflictsByAppt={conflictsByAppt}
              allEvaluatorIds={allEvaluatorIds} recertByDay={recertByDay}
              onSelect={selectAppt} onOpenDay={(iso) => setSession({ view: "day", date: iso })}
            />
          ) : isNarrow ? (
            <DayList
              days={range.days} items={items} todayIso={todayIso}
              selectedApptId={selectedId} myEvaluatorIds={myEvaluatorIds} conflictsByAppt={conflictsByAppt}
              allEvaluatorIds={allEvaluatorIds} recertByDay={recertByDay} onSelect={selectAppt}
            />
          ) : (
            <TimeGrid
              view={view} days={range.days} items={items} todayIso={todayIso}
              selectedApptId={selectedId} myEvaluatorIds={myEvaluatorIds} conflictsByAppt={conflictsByAppt}
              allEvaluatorIds={allEvaluatorIds} recertByDay={recertByDay} displayTz={displayTz} onSelect={selectAppt}
            />
          )}
        </div>

        {selectedAppt && (
          <div ref={paneRef} className="min-w-0">
            <EvalDetails
              appt={selectedAppt}
              conflicts={conflictsByAppt.get(selectedAppt.id) ?? []}
              onClose={() => setSession({ selectedId: null })}
              onSelectAppt={(id) => setSession({ selectedId: id })}
              onEditAppt={(a) => setEditAppt(a)}
              onRosterOpenChange={setRosterOpen}
            />
          </div>
        )}
      </div>

      {/* CAL-110: Printable schedule table (active only when roster sheet modal is closed) */}
      {!rosterOpen && (
      <div className="print-area hidden print:block space-y-3">
        <div>
          <h1 className="text-xl font-bold">{view === "day" ? "Daily" : view === "week" ? "Weekly" : "Monthly"} eval schedule — {rangeLabel}</h1>
          <p className="text-xs text-slate-700">Filters: {activeFilterSummary}</p>
        </div>
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b-2 border-slate-800">
              {["Date", "Time (length)", "Employee", "EID", "Location", "Certifier", "Type", "Equipment", "Status"].map((h) => <th key={h} className="py-1.5 pr-2">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300">
            {filteredAppts.map((a) => (
              <tr key={a.id}>
                <td className="py-1 pr-2 whitespace-nowrap">{a.appt_date}</td>
                <td className="py-1 pr-2 whitespace-nowrap">{fmtTime12(a.appt_time)} ({a.duration_min}m)</td>
                <td className="py-1 pr-2">{a.first_name} {a.last_name}</td>
                <td className="py-1 pr-2">{a.bullhorn_id}</td>
                <td className="py-1 pr-2">{a.building} ({a.campus})</td>
                <td className="py-1 pr-2">{a.evaluator}</td>
                <td className="py-1 pr-2">{a.cert_type ?? "—"}</td>
                <td className="py-1 pr-2">{(a.config_ids ?? []).map(equipName).filter(Boolean).join("; ") || "—"}</td>
                <td className="py-1">{STATUS_META[a.status]?.label ?? a.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      <ScheduleEvalDialog
        open={schedDialogOpen}
        initialPerson={schedPerson}
        editAppt={editAppt}
        initialDate={date}
        onClose={() => { setSchedPerson(null); setEditAppt(null); }}
        onSaved={(id) => { if (id && !editAppt) setSession({ selectedId: id }); }}
      />
    </div>
  );
}

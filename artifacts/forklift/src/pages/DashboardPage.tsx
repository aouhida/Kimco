import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import {
  addDaysIso, getDateRange, parseIsoDate, shiftAnchorDate, todayInTz,
  type CalView,
} from "@/calendar/calendarLogic";
import { setCalendarSession } from "@/calendar/calendarStore";
import {
  EMPTY_SCOPE, computeAccountBreakdown, computeEvalSchedule, computeEvaluatorResults,
  computeFollowUps, computeKpis, computeLast30Days, computeMyDay, computeReadyToSchedule,
  computeRecertComingUp, computeWaitingOnMe, filterActivePeople, resolveScopeBuildingIds,
  type DashAppt, type ScopeSelection,
} from "@/dashboard/dashboardMath";
import { dashboardApi } from "@/data/dashboard";
import { appointmentsApi } from "@/data/appointments";
import { reportsApi } from "@/data/reports";
import { setupApi } from "@/data/setup";
import { ScopeFilter } from "@/components/dashboard/ScopeFilter";
import { KpiTiles } from "@/components/dashboard/KpiTiles";
import { FollowUpsCard } from "@/components/dashboard/FollowUpsCard";
import { MyDayCard } from "@/components/dashboard/MyDayCard";
import { WaitingOnMeCard } from "@/components/dashboard/WaitingOnMeCard";
import { ReadyToScheduleCard } from "@/components/dashboard/ReadyToScheduleCard";
import { EvaluatorResultsCard } from "@/components/dashboard/EvaluatorResultsCard";
import { EvalScheduleCard } from "@/components/dashboard/EvalScheduleCard";
import { RecertComingUpCard, WINDOW_LABELS } from "@/components/dashboard/RecertComingUpCard";
import { Last30DaysCard } from "@/components/dashboard/Last30DaysCard";
import { EvalDetails } from "@/components/calendar/EvalDetails";
import { ScheduleEvalDialog } from "@/components/calendar/ScheduleEvalDialog";

const KPI_KEYS = [
  "dash_kpi_active", "dash_kpi_current", "dash_kpi_due", "dash_kpi_nocert",
  "dash_kpi_expired", "dash_kpi_test", "dash_kpi_photo", "dash_kpi_print",
];

function formatRangeLabel(view: CalView, start: string, end: string, anchor: string) {
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    parseIsoDate(iso).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
  if (view === "day") return fmt(anchor, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  if (view === "month") return fmt(anchor, { month: "long", year: "numeric" });
  return `${fmt(start, { month: "short", day: "numeric" })} to ${fmt(end, { month: "short", day: "numeric", year: "numeric" })}`;
}

export function DashboardPage() {
  const { role, can, profile } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const isClient = role === "client";
  const isAdmin = role === "admin";
  const canSchedule = isAdmin || (!isClient && can("schedule") >= 1);

  const storageKey = profile?.id ? `dash-account-scope:${profile.id}` : null;
  const [scope, setScope] = useState<ScopeSelection>(() => {
    if (!storageKey) return EMPTY_SCOPE;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (Array.isArray(saved)) return { ...EMPTY_SCOPE, accountIds: saved };
    } catch { /* ignore */ }
    return EMPTY_SCOPE;
  });

  useEffect(() => {
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(scope.accountIds)); } catch { /* ignore */ }
  }, [storageKey, scope.accountIds]);

  const [fuWindow, setFuWindow] = useState<number | null>(30);
  const [rtsWindow, setRtsWindow] = useState<number>(60);
  const [recertWindow, setRecertWindow] = useState<number>(90);
  const [schedView, setSchedView] = useState<CalView>("week");
  const [schedDate, setSchedDate] = useState<string>(() => todayInTz());
  const [openAppt, setOpenAppt] = useState<DashAppt | null>(null);
  const [editAppt, setEditAppt] = useState<DashAppt | null>(null);

  // Setup lookups (always small & shared)
  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const branchesQ = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const evaluatorsQ = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators, enabled: !isClient });

  const myEvaluatorIds = useMemo(
    () => new Set((evaluatorsQ.data ?? []).filter((e) => profile?.id && e.user_id === profile.id).map((e) => e.id)),
    [evaluatorsQ.data, profile?.id]
  );
  const hasCertifierRecord = myEvaluatorIds.size > 0;
  const hasCalendarAccess = !isClient && (isAdmin || can("calendar") >= 1 || can("schedule") >= 1 || hasCertifierRecord);

  // Permission visibility flags (read from DB only, never fallback; Clients never get the 4 calendar cards)
  const showAnyKpi = KPI_KEYS.some((k) => can(k) >= 1);
  const showFollowUps = can("dash_followups") >= 1 && (role !== "evaluator" || hasCertifierRecord);
  const showMyDay = !isClient && hasCalendarAccess && hasCertifierRecord && can("dash_my_day") >= 1;
  const showWaiting = !isClient && hasCalendarAccess && can("dash_waiting") >= 1;
  const showReady = !isClient && hasCalendarAccess && can("dash_ready") >= 1;
  const showEvalResults = can("dash_eval_results") >= 1;
  const showEvalSchedule = !isClient && hasCalendarAccess && can("dash_schedule") >= 1;
  const showRecertList = can("dash_recert_list") >= 1;
  const showLast30 = can("dash_activity") >= 1;

  // Timezone from selected group (or first visible group) for "today" & ranges (Rule 13)
  const displayTz = useMemo(() => {
    if (scope.groupIds.length === 1) return groupsQ.data?.find((g) => g.id === scope.groupIds[0])?.timezone;
    return groupsQ.data?.[0]?.timezone;
  }, [groupsQ.data, scope.groupIds]);
  const todayIso = todayInTz(displayTz);
  const thirtyDaysAgo = addDaysIso(todayIso, -30);
  const schedRange = useMemo(() => getDateRange(schedView, schedDate), [schedView, schedDate]);

  // Shared queries — fetched ONLY when a visible card needs them
  const needPeople = showAnyKpi || showFollowUps || showReady || showRecertList || showLast30 || (showEvalSchedule && can("report_due") >= 1);
  const peopleQ = useQuery({ queryKey: ["dash-people-v2"], queryFn: dashboardApi.people, enabled: needPeople });
  const alertDaysQ = useQuery({ queryKey: ["dash-alert-days"], queryFn: dashboardApi.alertDays, enabled: showAnyKpi });
  const followUpQ = useQuery({ queryKey: ["dash-followups"], queryFn: dashboardApi.followUpData, enabled: showFollowUps });
  const evals30Q = useQuery({
    queryKey: ["dash-evals-30", thirtyDaysAgo],
    queryFn: () => dashboardApi.evalLog(thirtyDaysAgo),
    enabled: (showEvalResults || showLast30) && !showFollowUps, // reuse followUpQ.data.evals when FollowUps already fetched full evals
  });
  const openApptsQ = useQuery({
    queryKey: ["dash-open-appts"],
    queryFn: dashboardApi.openAppointments,
    enabled: showWaiting || showReady,
    refetchOnWindowFocus: true,
  });
  const todayApptsQ = useQuery({
    queryKey: ["dash-today-appts", todayIso],
    queryFn: () => dashboardApi.todayAppointments(todayIso),
    enabled: showMyDay,
    refetchOnWindowFocus: true,
  });
  const rangeApptsQ = useQuery({
    queryKey: ["dash-range-appts", schedRange.start, schedRange.end],
    queryFn: () => dashboardApi.rangeAppointments(schedRange.start, schedRange.end),
    enabled: showEvalSchedule,
    refetchOnWindowFocus: true,
  });

  const allowedBuildingIds = useMemo(
    () => resolveScopeBuildingIds(scope, accountsQ.data ?? [], branchesQ.data ?? [], groupsQ.data ?? [], locationsQ.data ?? []),
    [scope, accountsQ.data, branchesQ.data, groupsQ.data, locationsQ.data]
  );

  const activePeople = useMemo(
    () => filterActivePeople(peopleQ.data ?? [], allowedBuildingIds),
    [peopleQ.data, allowedBuildingIds]
  );

  const kpis = useMemo(() => computeKpis(activePeople), [activePeople]);

  // Per-account alert_days override if single account chosen, else global app_settings.alert_days
  const effectiveAlertDays = useMemo(() => {
    if (scope.accountIds.length === 1) {
      const acc = accountsQ.data?.find((a) => a.id === scope.accountIds[0]);
      if (acc?.alert_days) return acc.alert_days;
    }
    return alertDaysQ.data ?? 30;
  }, [scope.accountIds, accountsQ.data, alertDaysQ.data]);

  const accountBreakdown = useMemo(() => {
    if ((accountsQ.data?.length ?? 0) <= 1 || scope.accountIds.length > 0) return [];
    return computeAccountBreakdown(activePeople, accountsQ.data ?? [], groupsQ.data ?? [], locationsQ.data ?? []);
  }, [activePeople, accountsQ.data, groupsQ.data, locationsQ.data, scope.accountIds.length]);

  const evalsSource = showFollowUps ? (followUpQ.data?.evals ?? []) : (evals30Q.data ?? []);
  const evalsLoading = showFollowUps ? followUpQ.isLoading : evals30Q.isLoading;
  const evalsError = showFollowUps ? followUpQ.error : evals30Q.error;

  const followUps = useMemo(
    () => computeFollowUps({
      activePeople,
      evals: followUpQ.data?.evals ?? [],
      scanOwedEmployeeIds: followUpQ.data?.scanOwedEmployeeIds ?? new Set(),
      windowDays: fuWindow,
      todayIso,
      myEvaluatorIds,
      onlyMyCertifier: role === "evaluator",
    }),
    [activePeople, followUpQ.data, fuWindow, todayIso, myEvaluatorIds, role]
  );

  const myDayAppts = useMemo(() => computeMyDay(todayApptsQ.data ?? [], myEvaluatorIds, todayIso), [todayApptsQ.data, myEvaluatorIds, todayIso]);
  const waitingItems = useMemo(
    () => computeWaitingOnMe({ openAppts: openApptsQ.data ?? [], allowedBuildingIds, myEvaluatorIds, userId: profile?.id ?? null, isAdmin, canSchedule }),
    [openApptsQ.data, allowedBuildingIds, myEvaluatorIds, profile?.id, isAdmin, canSchedule]
  );
  const readyPeople = useMemo(() => computeReadyToSchedule(activePeople, openApptsQ.data ?? [], rtsWindow), [activePeople, openApptsQ.data, rtsWindow]);
  const evalResults = useMemo(() => computeEvaluatorResults(evalsSource, allowedBuildingIds, thirtyDaysAgo), [evalsSource, allowedBuildingIds, thirtyDaysAgo]);
  const evalSchedule = useMemo(() => computeEvalSchedule(rangeApptsQ.data ?? [], allowedBuildingIds, myEvaluatorIds), [rangeApptsQ.data, allowedBuildingIds, myEvaluatorIds]);
  const schedRecertCount = useMemo(() => {
    if (can("report_due") < 1) return null;
    return activePeople.filter((p) => p.active_lines > 0 && p.expires_on && p.expires_on >= schedRange.start && p.expires_on <= schedRange.end).length;
  }, [activePeople, schedRange.start, schedRange.end, can]);

  const recertPeople = useMemo(() => computeRecertComingUp(activePeople, recertWindow), [activePeople, recertWindow]);
  const last30 = useMemo(() => computeLast30Days(evalsSource, activePeople, allowedBuildingIds, thirtyDaysAgo), [evalsSource, activePeople, allowedBuildingIds, thirtyDaysAgo]);

  const showGroup = (groupsQ.data?.length ?? 0) > 1 && scope.groupIds.length !== 1;
  const reportQuerySuffix = allowedBuildingIds ? `b=${encodeURIComponent([...allowedBuildingIds].join(","))}` : "";

  const filterSummary = [
    scope.accountIds.length > 0 && `Accounts: ${scope.accountIds.map((id) => accountsQ.data?.find((a) => a.id === id)?.name ?? "").join(", ")}`,
    scope.branchIds.length > 0 && `Branches: ${scope.branchIds.map((id) => branchesQ.data?.find((b) => b.id === id)?.name ?? "").join(", ")}`,
    scope.groupIds.length > 0 && `Groups: ${scope.groupIds.map((id) => groupsQ.data?.find((g) => g.id === id)?.name ?? "").join(", ")}`,
    scope.buildingIds.length > 0 && `Locations: ${scope.buildingIds.map((id) => locationsQ.data?.find((l) => l.id === id)?.code ?? "").join(", ")}`,
  ].filter(Boolean).join(" · ") || "All locations";

  const handlePrint = () => {
    void reportsApi.logPrint("Printed dashboard", null, filterSummary);
    window.print();
  };

  const handleOpenCalendarForEvaluator = (evaluatorId: string) => {
    setCalendarSession({
      view: schedView,
      date: schedDate,
      filters: {
        accountId: scope.accountIds.length === 1 ? scope.accountIds[0]! : "",
        branchId: scope.branchIds.length === 1 ? scope.branchIds[0]! : "",
        groupId: scope.groupIds.length === 1 ? scope.groupIds[0]! : "",
        buildingId: scope.buildingIds.length === 1 ? scope.buildingIds[0]! : "",
        evaluatorId,
        status: "all",
        onlyMe: false,
      },
    });
    nav("/calendar");
  };

  const reloadApptCards = () => {
    void qc.invalidateQueries({ queryKey: ["dash-open-appts"] });
    void qc.invalidateQueries({ queryKey: ["dash-today-appts"] });
    void qc.invalidateQueries({ queryKey: ["dash-range-appts"] });
  };

  const smallCardsCount = [showMyDay, showWaiting, showReady, showEvalResults].filter(Boolean).length;
  const smallGridCols = smallCardsCount >= 4 ? "lg:grid-cols-4" : smallCardsCount === 3 ? "lg:grid-cols-3" : smallCardsCount === 2 ? "lg:grid-cols-2" : "grid-cols-1";

  return (
    <div className="space-y-5">
      <div className="no-print space-y-3">
        <p className="text-sm text-slate-700">
          Where certifications stand right now for the groups you can see. Recert dates match the expiration printed on each person&apos;s badge.
        </p>
        <ScopeFilter
          accounts={accountsQ.data ?? []}
          branches={branchesQ.data ?? []}
          groups={groupsQ.data ?? []}
          locations={locationsQ.data ?? []}
          value={scope}
          onChange={setScope}
          onPrint={handlePrint}
        />
      </div>

      {/* Print header (DASH-80) */}
      <div className="hidden print:block space-y-1 border-b border-slate-400 pb-2">
        <h1 className="text-xl font-bold">Dashboard</h1>
        <p className="text-xs text-slate-700">Filter: {filterSummary} · Printed {new Date().toLocaleString()}</p>
      </div>

      {/* 2. Tiles */}
      {showAnyKpi && (
        peopleQ.isLoading ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />)}</div>
        ) : (
          <KpiTiles
            kpis={kpis}
            alertDays={effectiveAlertDays}
            reportQuerySuffix={reportQuerySuffix}
            accountBreakdown={accountBreakdown}
            onPickAccount={(accountId) => setScope({ accountIds: [accountId], branchIds: [], groupIds: [], buildingIds: [] })}
          />
        )
      )}

      {/* 3. Follow-ups by certifier */}
      {showFollowUps && (
        <FollowUpsCard
          title={role === "evaluator" ? "My follow-ups" : "Follow-ups by certifier"}
          rows={followUps.rows}
          totalOpenPeople={followUps.totalOpenPeople}
          windowDays={fuWindow}
          onWindowChange={setFuWindow}
          defaultOpenEvaluatorId={role === "evaluator" ? (followUps.rows[0]?.evaluatorId ?? null) : null}
          showGroup={showGroup}
          isLoading={peopleQ.isLoading || followUpQ.isLoading}
          error={peopleQ.error ?? followUpQ.error}
        />
      )}

      {/* 4. Row of up to four small cards */}
      {smallCardsCount > 0 && (
        <div className={`no-print grid gap-4 ${smallGridCols}`}>
          {showMyDay && (
            <MyDayCard appts={myDayAppts} todayIso={todayIso} showGroup={showGroup}
              isLoading={todayApptsQ.isLoading} error={todayApptsQ.error} onOpenAppt={setOpenAppt} />
          )}
          {showWaiting && (
            <WaitingOnMeCard items={waitingItems} todayIso={todayIso} showGroup={showGroup}
              isLoading={openApptsQ.isLoading} error={openApptsQ.error} onOpenAppt={setOpenAppt} />
          )}
          {showReady && (
            <ReadyToScheduleCard people={readyPeople} windowDays={rtsWindow} onWindowChange={setRtsWindow} showGroup={showGroup}
              isLoading={peopleQ.isLoading || openApptsQ.isLoading} error={peopleQ.error ?? openApptsQ.error} />
          )}
          {showEvalResults && (
            <EvaluatorResultsCard rows={evalResults.rows} totalEvals={evalResults.totalEvals}
              isLoading={evalsLoading} error={evalsError} />
          )}
        </div>
      )}

      {/* 5. Eval schedule */}
      {showEvalSchedule && (
        <EvalScheduleCard
          view={schedView}
          rangeLabel={formatRangeLabel(schedView, schedRange.start, schedRange.end, schedDate)}
          rows={evalSchedule.rows}
          totals={evalSchedule.totals}
          recertDueCount={schedRecertCount}
          isLoading={rangeApptsQ.isLoading}
          error={rangeApptsQ.error}
          onView={setSchedView}
          onShift={(d) => setSchedDate((prev) => shiftAnchorDate(schedView, prev, d))}
          onToday={() => setSchedDate(todayIso)}
          onOpenEvaluator={handleOpenCalendarForEvaluator}
        />
      )}

      {/* 6. Recert coming up (2/3) beside Last 30 days (1/3); full width if only one is on */}
      {(showRecertList || showLast30) && (
        <div className={`grid gap-4 ${showRecertList && showLast30 ? "lg:grid-cols-3" : "grid-cols-1"}`}>
          {showRecertList && (
            <div className={showLast30 ? "lg:col-span-2" : ""}>
              <div className="hidden print:block text-sm font-bold mb-1">
                Recert coming up ({WINDOW_LABELS[recertWindow]} · {recertPeople.length} {recertPeople.length === 1 ? "person" : "people"})
              </div>
              <RecertComingUpCard
                people={recertPeople}
                windowDays={recertWindow}
                onWindowChange={setRecertWindow}
                showGroup={showGroup}
                isLoading={peopleQ.isLoading}
                error={peopleQ.error}
              />
            </div>
          )}
          {showLast30 && (
            <div>
              <Last30DaysCard
                total={last30.total}
                passed={last30.passed}
                failed={last30.failed}
                badgesPrinted={last30.badgesPrinted}
                canActivityReport={can("report_activity") >= 1}
                isLoading={evalsLoading || peopleQ.isLoading}
                error={evalsError ?? peopleQ.error}
              />
            </div>
          )}
        </div>
      )}

      {/* Shared Appointment Dialog (DASH-55) */}
      {openAppt && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label="Appointment details">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto">
            <EvalDetails
              appt={openAppt}
              onClose={() => { setOpenAppt(null); reloadApptCards(); }}
              onEditAppt={(a) => { setOpenAppt(null); setEditAppt(a); }}
            />
          </div>
        </div>
      )}

      <ScheduleEvalDialog
        open={!!editAppt}
        editAppt={editAppt}
        onClose={() => { setEditAppt(null); reloadApptCards(); }}
      />
    </div>
  );
}

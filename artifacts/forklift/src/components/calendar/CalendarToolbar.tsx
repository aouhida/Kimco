import { useMemo, useState } from "react";
import { STATUS_META, type CalView } from "@/calendar/calendarLogic";
import type { CalendarFilters } from "@/calendar/calendarStore";
import type { Account, Branch, Group, Location } from "@/data/setup";
import type { Evaluator } from "@/data/appointments";
import type { PersonRow } from "@/data/roster";

interface Props {
  view: CalView;
  rangeLabel: string;
  filters: CalendarFilters;
  accounts: Account[];
  branches: Branch[];
  groups: Group[];
  locations: Location[];
  evaluators: Evaluator[];
  isCertifier: boolean;
  canSchedule: boolean;
  people: PersonRow[];
  onView: (v: CalView) => void;
  onShift: (delta: -1 | 1) => void;
  onToday: () => void;
  onFilters: (patch: Partial<CalendarFilters>) => void;
  onPrint: () => void;
  onPickSchedulePerson: (p: PersonRow) => void;
}

export function CalendarToolbar({
  view, rangeLabel, filters, accounts, branches, groups, locations, evaluators,
  isCertifier, canSchedule, people, onView, onShift, onToday, onFilters, onPrint, onPickSchedulePerson,
}: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people
      .filter((p) => p.employee_status === "active" && (!q || `${p.first_name} ${p.last_name} ${p.bullhorn_id}`.toLowerCase().includes(q)))
      .slice(0, 12);
  }, [people, search]);

  const showAccount = accounts.length > 1;
  const filteredGroups = groups.filter((g) => (!filters.accountId || g.client_id === filters.accountId) && (!filters.branchId || g.branch_id === filters.branchId));
  const filteredLocs = locations.filter((l) => !filters.groupId || l.campus_id === filters.groupId);
  const hasCustomFilters = Boolean(
    filters.accountId || filters.branchId || filters.groupId || filters.buildingId || filters.evaluatorId || filters.status !== "open"
  );
  const filterSelectClass =
    "h-9 min-w-0 flex-1 max-w-[200px] truncate rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-200";

  return (
    <div className="no-print space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label="Calendar view">
          {(["day", "week", "month"] as CalView[]).map((v) => (
            <button key={v} type="button" onClick={() => onView(v)} aria-pressed={view === v}
              className={`min-h-11 rounded-md px-3 text-sm font-semibold capitalize ${view === v ? "bg-navy-900 text-white" : "text-slate-800 hover:bg-slate-100"}`}>
              {v}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1" role="group" aria-label="Date navigation">
          <button type="button" className="btn btn-secondary" onClick={() => onShift(-1)} aria-label="Previous">‹ Prev</button>
          <button type="button" className="btn btn-secondary" onClick={onToday}>Today</button>
          <button type="button" className="btn btn-secondary" onClick={() => onShift(1)} aria-label="Next">Next ›</button>
        </div>

        <h2 className="text-lg font-bold text-slate-900">{rangeLabel}</h2>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {isCertifier && (
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label="Certifier scope">
              <button type="button" aria-pressed={!filters.onlyMe} onClick={() => onFilters({ onlyMe: false })}
                className={`min-h-11 rounded-md px-3 text-sm font-semibold ${!filters.onlyMe ? "bg-navy-900 text-white" : "text-slate-800 hover:bg-slate-100"}`}>Everyone</button>
              <button type="button" aria-pressed={filters.onlyMe} onClick={() => onFilters({ onlyMe: true })}
                className={`min-h-11 rounded-md px-3 text-sm font-semibold ${filters.onlyMe ? "bg-navy-900 text-white" : "text-slate-800 hover:bg-slate-100"}`}>Only me</button>
            </div>
          )}
          <button type="button" className="btn btn-secondary" onClick={onPrint}>Print</button>
          {canSchedule && (
            <button type="button" className="btn btn-primary" aria-expanded={pickerOpen} onClick={() => setPickerOpen((o) => !o)}>
              {pickerOpen ? "Close search" : "Schedule eval"}
            </button>
          )}
        </div>
      </div>

      {pickerOpen && canSchedule && (
        <div className="card space-y-2 border-navy-700">
          <label className="label" htmlFor="cal-sched-q">Who is the eval for?</label>
          <input id="cal-sched-q" autoFocus className="field max-w-md" placeholder="Search by name or Employee ID…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {matches.map((p) => (
              <li key={p.employee_id}>
                <button type="button" className="btn btn-secondary w-full justify-between text-left"
                  onClick={() => { setPickerOpen(false); setSearch(""); onPickSchedulePerson(p); }}>
                  <span className="truncate font-semibold">{p.first_name} {p.last_name}</span>
                  <span className="text-xs text-slate-600">{p.bullhorn_id}{p.building ? ` · ${p.building}` : ""}</span>
                </button>
              </li>
            ))}
            {matches.length === 0 && <li className="text-sm text-slate-600">No active employee matches.</li>}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 md:flex-nowrap" role="region" aria-label="Calendar filters">
        {showAccount && (
          <select aria-label="Account filter" title="Account" className={filterSelectClass} value={filters.accountId}
            onChange={(e) => onFilters({ accountId: e.target.value, groupId: "", buildingId: "" })}>
            <option value="">All accounts</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
        {branches.length > 0 && (
          <select aria-label="Branch filter" title="Branch" className={filterSelectClass} value={filters.branchId}
            onChange={(e) => onFilters({ branchId: e.target.value, groupId: "", buildingId: "" })}>
            <option value="">All branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <select aria-label="Group filter" title="Group" className={filterSelectClass} value={filters.groupId}
          onChange={(e) => onFilters({ groupId: e.target.value, buildingId: "" })}>
          <option value="">All groups</option>
          {filteredGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select aria-label="Location filter" title="Location" className={filterSelectClass} value={filters.buildingId}
          onChange={(e) => onFilters({ buildingId: e.target.value })}>
          <option value="">All locations</option>
          {filteredLocs.map((l) => {
            const g = groups.find((x) => x.id === l.campus_id);
            return <option key={l.id} value={l.id}>{l.code}{g ? ` · ${g.name}` : ""}</option>;
          })}
        </select>
        <select aria-label="Certifier filter" title="Certifier" className={filterSelectClass} value={filters.evaluatorId}
          onChange={(e) => onFilters({ evaluatorId: e.target.value })}>
          <option value="">All certifiers</option>
          {evaluators.map((v) => <option key={v.id} value={v.id}>{v.full_name}</option>)}
        </select>
        <select aria-label="Status filter" title="Status" className={`${filterSelectClass} max-w-[230px]`} value={filters.status}
          onChange={(e) => onFilters({ status: e.target.value })}>
          <option value="open">Open (requested, accepted, proposed)</option>
          <option value="all">All statuses</option>
          {Object.entries(STATUS_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
        </select>
        {hasCustomFilters && (
          <button
            type="button"
            onClick={() => onFilters({ accountId: "", branchId: "", groupId: "", buildingId: "", evaluatorId: "", status: "open" })}
            className="h-9 shrink-0 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

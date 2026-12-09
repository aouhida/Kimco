import { Link } from "react-router-dom";
import type { Account, Branch, Group, Location } from "@/data/setup";

export interface RosterFilters {
  search: string;
  accountId: string;
  branchId: string;
  groupId: string;
  buildingId: string;
  status: "active" | "terminated" | "";
  missingPhoto: boolean;
  missingTest: boolean;
}

interface Props {
  filters: RosterFilters;
  onFilters: (patch: Partial<RosterFilters>) => void;
  accounts: Account[];
  branches: Branch[];
  groups: Group[];
  locations: Location[];
  dupCodes: Set<string>;
  canPhotoFilter: boolean;
  canTestFilter: boolean;
  canAddEmployee: boolean;
  shownCount: number;
  activeCount: number;
  missingPhotoCount: number;
  missingTestCount: number;
  totalLoaded: number;
}

export function RosterToolbar({
  filters,
  onFilters,
  accounts,
  branches,
  groups,
  locations,
  dupCodes,
  canPhotoFilter,
  canTestFilter,
  canAddEmployee,
  shownCount,
  activeCount,
  missingPhotoCount,
  missingTestCount,
  totalLoaded,
}: Props) {
  const showAccount = accounts.length > 1;
  const filteredGroups = groups.filter(
    (g) => (!filters.accountId || g.client_id === filters.accountId) && (!filters.branchId || g.branch_id === filters.branchId)
  );
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const filteredLocs = locations.filter((l) => {
    if (filters.groupId) return l.campus_id === filters.groupId;
    const g = groupById.get(l.campus_id);
    if (filters.accountId && g?.client_id !== filters.accountId) return false;
    if (filters.branchId && g?.branch_id !== filters.branchId) return false;
    return true;
  });

  const hasCustomFilters = Boolean(
    filters.search ||
      filters.accountId ||
      filters.branchId ||
      filters.groupId ||
      filters.buildingId ||
      filters.status !== "active" ||
      filters.missingPhoto ||
      filters.missingTest
  );

  const selectClass =
    "h-9 min-w-0 flex-1 max-w-[190px] truncate rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-200";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-700">
          Everyone on the roster for the groups you can see. Click a name to see certifications, training records and actions.
        </p>
        {canAddEmployee && (
          <Link to="/employees/add" className="btn btn-primary min-h-9 h-9 px-3 text-sm shrink-0">
            + Add employee
          </Link>
        )}
      </div>

      {/* Single-row streamlined filter bar */}
      <div className="flex flex-wrap items-center gap-1.5 lg:flex-nowrap" role="search" aria-label="Roster filters">
        <input
          type="search"
          aria-label="Search name or EID"
          placeholder="Search name or EID…"
          className="h-9 min-w-44 flex-[1.4] max-w-xs rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-200"
          value={filters.search}
          onChange={(e) => onFilters({ search: e.target.value })}
        />

        {showAccount && (
          <select
            aria-label="Account filter"
            title="Account"
            className={selectClass}
            value={filters.accountId}
            onChange={(e) => onFilters({ accountId: e.target.value, groupId: "", buildingId: "" })}
          >
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}

        {branches.length > 0 && (
          <select
            aria-label="Branch filter"
            title="Branch"
            className={selectClass}
            value={filters.branchId}
            onChange={(e) => onFilters({ branchId: e.target.value, groupId: "", buildingId: "" })}
          >
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Group filter"
          title="Group"
          className={selectClass}
          value={filters.groupId}
          onChange={(e) => onFilters({ groupId: e.target.value, buildingId: "" })}
        >
          <option value="">All groups</option>
          {filteredGroups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Location filter"
          title="Location"
          className={selectClass}
          value={filters.buildingId}
          onChange={(e) => onFilters({ buildingId: e.target.value })}
        >
          <option value="">All locations</option>
          {filteredLocs.map((l) => {
            const g = groupById.get(l.campus_id);
            const showGrp = g && (dupCodes.has(l.code.trim().toLowerCase()) || !filters.groupId);
            return (
              <option key={l.id} value={l.id}>
                {l.code}
                {showGrp ? ` · ${g.name}` : ""}
              </option>
            );
          })}
        </select>

        <select
          aria-label="Status filter"
          title="Status"
          className="h-9 min-w-0 shrink-0 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-200"
          value={filters.status}
          onChange={(e) => onFilters({ status: e.target.value as RosterFilters["status"] })}
        >
          <option value="active">Active</option>
          <option value="terminated">Terminated</option>
          <option value="">All statuses</option>
        </select>

        {hasCustomFilters && (
          <button
            type="button"
            onClick={() =>
              onFilters({
                search: "",
                accountId: "",
                branchId: "",
                groupId: "",
                buildingId: "",
                status: "active",
                missingPhoto: false,
                missingTest: false,
              })
            }
            className="h-9 shrink-0 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
        )}
      </div>

      {/* Checkboxes + Count line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-4">
          {canPhotoFilter && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-800">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-400"
                checked={filters.missingPhoto}
                onChange={(e) => onFilters({ missingPhoto: e.target.checked })}
              />
              Missing photo
            </label>
          )}
          {canTestFilter && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-800">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-400"
                checked={filters.missingTest}
                onChange={(e) => onFilters({ missingTest: e.target.checked })}
              />
              Missing required test
            </label>
          )}
        </div>

        <p role="status" className="font-medium text-slate-700">
          {totalLoaded > 0 ? (
            <>
              <strong className="text-slate-900">{shownCount.toLocaleString()}</strong> shown
              {" · "}
              {activeCount.toLocaleString()} active
              {canPhotoFilter ? ` · ${missingPhotoCount.toLocaleString()} missing photos` : ""}
              {canTestFilter ? ` · ${missingTestCount.toLocaleString()} missing tests` : ""}
            </>
          ) : (
            "0 shown"
          )}
        </p>
      </div>
    </div>
  );
}

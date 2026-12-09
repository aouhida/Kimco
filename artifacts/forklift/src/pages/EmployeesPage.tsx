import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { employeesApi } from "@/data/employees";
import { setupApi } from "@/data/setup";
import { listsApi } from "@/data/lists";
import { buildDuplicateCodeSet, formatLocationCode } from "@/employees/employeeHelpers";
import { RosterToolbar, type RosterFilters } from "@/components/employees/RosterToolbar";
import {
  RosterTable,
  type ColumnFilters,
  type EnrichedEmployee,
  type SortKey,
} from "@/components/employees/RosterTable";
import { EmployeeProfile } from "@/components/employees/EmployeeProfile";

const EMPTY_COL_FILTERS: ColumnFilters = {
  eid: "",
  name: "",
  location: "",
  group: "",
  photo: "",
  test: "",
  status: "",
};

export function EmployeesPage() {
  const { can } = useAuth();
  const { id: routeId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [winWidth, setWinWidth] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 1280));
  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const [filters, setFilters] = useState<RosterFilters>({
    search: "",
    accountId: "",
    branchId: "",
    groupId: "",
    buildingId: "",
    status: "active",
    missingPhoto: false,
    missingTest: false,
  });
  const [colFilters, setColFilters] = useState<ColumnFilters>(EMPTY_COL_FILTERS);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [returnFocusToId, setReturnFocusToId] = useState<string | null>(null);
  const lastOpenedIdRef = useRef<string | null>(null);

  const canPhotos = can("photos") >= 1;
  const canTests = can("tests") >= 1;
  const canPhotoFilter = canPhotos && can("dash_kpi_photo") >= 1;
  const canTestFilter = canTests && can("dash_kpi_test") >= 1;
  const canAddEmployee = can("add_employee") >= 1;

  // Paged data queries (EMP-10, EMP-11, EMP-12, EMP-13)
  const rosterQ = useQuery({
    queryKey: ["employees-roster"],
    queryFn: employeesApi.roster,
    staleTime: 60_000,
  });
  const testStatusQ = useQuery({
    queryKey: ["employees-test-status"],
    queryFn: employeesApi.testStatusMap,
    enabled: canTests,
    staleTime: 60_000,
  });
  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const branchesQ = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const agenciesQ = useQuery({ queryKey: ["agencies"], queryFn: listsApi.agencies.list });

  // Support legacy ?eid=<bullhorn_id> links by resolving to /employees/:id
  useEffect(() => {
    const qEid = searchParams.get("eid");
    if (!qEid || routeId || !rosterQ.data) return;
    const match = rosterQ.data.find((e) => String(e.bullhorn_id) === qEid.trim());
    if (match) {
      navigate(`/employees/${match.id}`, { replace: true });
    }
  }, [searchParams, routeId, rosterQ.data, navigate]);

  useEffect(() => {
    if (routeId) lastOpenedIdRef.current = routeId;
  }, [routeId]);

  const accounts = accountsQ.data ?? [];
  const branches = branchesQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locations = locationsQ.data ?? [];
  const agencies = agenciesQ.data ?? [];

  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const agencyById = useMemo(() => new Map(agencies.map((a) => [a.id, a])), [agencies]);
  const dupCodes = useMemo(() => buildDuplicateCodeSet(locations), [locations]);

  // Enrich loaded roster once per data update
  const enriched = useMemo<EnrichedEmployee[]>(() => {
    const testMap = testStatusQ.data ?? {};
    return (rosterQ.data ?? []).map((e) => {
      const loc = locById.get(e.home_building_id);
      const grp = loc ? groupById.get(loc.campus_id) : undefined;
      const tStatus = testMap[e.id]?.status === "On file" ? "On file" : "Missing";
      return {
        id: e.id,
        bullhorn_id: e.bullhorn_id,
        first_name: e.first_name,
        last_name: e.last_name,
        agency_id: e.agency_id,
        agency_name: agencyById.get(e.agency_id)?.name ?? "—",
        home_building_id: e.home_building_id,
        location_label: formatLocationCode(e.home_building_id, locById, groupById, dupCodes),
        group_id: grp?.id ?? "",
        group_name: grp?.name ?? "",
        photo_path: e.photo_path,
        has_photo: Boolean(e.photo_path),
        test_status: tStatus,
        status: e.status,
        status_date: e.status_date,
      };
    });
  }, [rosterQ.data, testStatusQ.data, locById, groupById, agencyById, dupCodes]);

  // Counts across everyone the user can see (EMP-34: missing counts over active people only)
  const totals = useMemo(() => {
    let active = 0;
    let missingPhoto = 0;
    let missingTest = 0;
    for (const e of enriched) {
      if (e.status === "active") {
        active++;
        if (!e.has_photo) missingPhoto++;
        if (e.test_status === "Missing") missingTest++;
      }
    }
    return { active, missingPhoto, missingTest };
  }, [enriched]);

  // Browser-side filtering + sorting (EMP-21, EMP-30..35)
  const filteredSorted = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const cfEid = colFilters.eid.trim().toLowerCase();
    const cfName = colFilters.name.trim().toLowerCase();
    const cfLoc = colFilters.location.trim().toLowerCase();
    const cfGrp = colFilters.group.trim().toLowerCase();

    const list = enriched.filter((e) => {
      // Toolbar filters
      if (filters.status && e.status !== filters.status) return false;
      if (filters.buildingId && e.home_building_id !== filters.buildingId) return false;
      if (filters.groupId && e.group_id !== filters.groupId) return false;
      if (filters.accountId || filters.branchId) {
        const grp = e.group_id ? groupById.get(e.group_id) : undefined;
        if (filters.accountId && grp?.client_id !== filters.accountId) return false;
        if (filters.branchId && grp?.branch_id !== filters.branchId) return false;
      }
      if (filters.missingPhoto && e.has_photo) return false;
      if (filters.missingTest && e.test_status !== "Missing") return false;
      if (q) {
        const eidStr = String(e.bullhorn_id);
        const fullName = `${e.first_name} ${e.last_name}`.toLowerCase();
        if (!eidStr.includes(q) && !fullName.includes(q)) return false;
      }

      // Column filters
      if (cfEid && !String(e.bullhorn_id).includes(cfEid)) return false;
      if (cfName && !`${e.last_name}, ${e.first_name} ${e.first_name} ${e.last_name}`.toLowerCase().includes(cfName)) {
        return false;
      }
      if (cfLoc && !e.location_label.toLowerCase().includes(cfLoc)) return false;
      if (cfGrp && !e.group_name.toLowerCase().includes(cfGrp)) return false;
      if (colFilters.photo === "yes" && !e.has_photo) return false;
      if (colFilters.photo === "missing" && e.has_photo) return false;
      if (colFilters.test === "on file" && e.test_status !== "On file") return false;
      if (colFilters.test === "missing" && e.test_status !== "Missing") return false;
      if (colFilters.status && e.status !== colFilters.status) return false;

      return true;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      switch (sortKey) {
        case "eid":
          return (a.bullhorn_id - b.bullhorn_id) * dir;
        case "name":
          return (`${a.last_name}, ${a.first_name}`).localeCompare(`${b.last_name}, ${b.first_name}`) * dir;
        case "location":
          return a.location_label.localeCompare(b.location_label) * dir;
        case "group":
          return a.group_name.localeCompare(b.group_name) * dir;
        case "photo":
          return (Number(a.has_photo) - Number(b.has_photo)) * dir;
        case "test":
          return a.test_status.localeCompare(b.test_status) * dir;
        case "status":
          return a.status.localeCompare(b.status) * dir;
      }
    });

    return list;
  }, [enriched, filters, colFilters, sortKey, sortDir, groupById]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const handleSelect = (id: string) => {
    navigate(`/employees/${id}`);
  };

  const handleCloseProfile = () => {
    const backId = routeId ?? lastOpenedIdRef.current;
    navigate("/employees");
    if (backId) setReturnFocusToId(backId);
  };

  const selectedRaw = useMemo(
    () => (routeId ? (rosterQ.data ?? []).find((e) => e.id === routeId) ?? null : null),
    [routeId, rosterQ.data]
  );

  const isNarrow = winWidth <= 1024;
  const showList = !isNarrow || !routeId;
  const showProfile = Boolean(routeId);

  return (
    <div className="space-y-3">
      {showList && (
        <RosterToolbar
          filters={filters}
          onFilters={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
          accounts={accounts}
          branches={branches}
          groups={groups}
          locations={locations}
          dupCodes={dupCodes}
          canPhotoFilter={canPhotoFilter}
          canTestFilter={canTestFilter}
          canAddEmployee={canAddEmployee}
          shownCount={filteredSorted.length}
          activeCount={totals.active}
          missingPhotoCount={totals.missingPhoto}
          missingTestCount={totals.missingTest}
          totalLoaded={enriched.length}
        />
      )}

      {(rosterQ.error || testStatusQ.error) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {plainMessage(rosterQ.error ?? testStatusQ.error)}
        </p>
      )}

      {rosterQ.isLoading && <p role="status" className="text-sm text-slate-600">Loading roster…</p>}

      <div
        className={`grid gap-4 items-start ${
          showList && showProfile ? "grid-cols-[minmax(0,1fr)_440px] xl:grid-cols-[minmax(0,1fr)_480px]" : "grid-cols-1"
        }`}
      >
        {showList && (
          <div className="min-w-0">
            <RosterTable
              rows={filteredSorted}
              selectedId={routeId ?? null}
              showPhotoCol={canPhotos}
              showTestCol={canTests}
              colFilters={colFilters}
              onColFilters={(patch) => setColFilters((prev) => ({ ...prev, ...patch }))}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={handleSort}
              onSelect={handleSelect}
              returnFocusToId={returnFocusToId}
              onFocusRestored={() => setReturnFocusToId(null)}
            />
          </div>
        )}

        {showProfile && routeId && (
          <div className="min-w-0">
            <EmployeeProfile
              employeeId={routeId}
              initialEmployee={selectedRaw}
              onClose={handleCloseProfile}
              closeLabel={isNarrow ? "← Back to roster" : "Close"}
            />
          </div>
        )}
      </div>
    </div>
  );
}

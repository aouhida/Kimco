import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { employeesApi, type RosterEmployee } from "@/data/employees";
import { setupApi } from "@/data/setup";
import { recordsApi } from "@/data/records";
import { listsApi } from "@/data/lists";
import { buildDuplicateCodeSet, formatLocationCode } from "@/employees/employeeHelpers";
import { requiredTestsForLocation, todayInTimeZone } from "@/records/recordsLogic";
import type { ComboLookups } from "@/equipment/equipmentLogic";
import { EidLink } from "@/components/employees/EidLink";
import { EmployeePicker } from "@/components/records/EmployeePicker";
import { RequiredTestChips } from "@/components/records/RequiredTestChips";
import { RecordForm } from "@/components/records/RecordForm";
import { RecordList } from "@/components/records/RecordList";
import { BulkUpload } from "@/components/records/BulkUpload";
import { AllRecordsTable } from "@/components/records/AllRecordsTable";
import { RemovedFilesPanel } from "./RemovedFilesPanel";

type Tab = "one" | "bulk" | "all";

/** Redesigned Training Records page (Spec 11: TR-01..TR-57, A7, A8). */
export function RecordsPage() {
  const { role } = useAuth();
  const qc = useQueryClient();
  const { employeeId: routeEmpId } = useParams<{ employeeId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<Tab>("one");
  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    routeEmpId ?? searchParams.get("employee") ?? "",
  );
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const incoming = routeEmpId ?? searchParams.get("employee");
    if (incoming) {
      setSelectedEmpId(incoming);
      setTab("one");
    }
  }, [routeEmpId, searchParams]);

  const rosterQ = useQuery({ queryKey: ["employees-roster"], queryFn: employeesApi.roster, staleTime: 60_000 });
  const docTypesQ = useQuery({ queryKey: ["doc-types"], queryFn: recordsApi.docTypes, staleTime: 60_000 });
  const certTypesQ = useQuery({ queryKey: ["cert-types"], queryFn: recordsApi.certTypes, staleTime: 60_000 });
  const docRulesQ = useQuery({ queryKey: ["doc-rules"], queryFn: listsApi.docRules, staleTime: 60_000 });
  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts, staleTime: 60_000 });
  const branchesQ = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches, staleTime: 60_000 });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups, staleTime: 60_000 });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations, staleTime: 60_000 });
  const eqTypesQ = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list, staleTime: 60_000 });
  const brandsQ = useQuery({ queryKey: ["l-brands"], queryFn: listsApi.brands.list, staleTime: 60_000 });
  const attsQ = useQuery({ queryKey: ["l-atts"], queryFn: listsApi.attachments.list, staleTime: 60_000 });
  const powersQ = useQuery({ queryKey: ["l-powers"], queryFn: listsApi.powerTrains.list, staleTime: 60_000 });
  const configsQ = useQuery({ queryKey: ["l-configs"], queryFn: listsApi.configs, staleTime: 60_000 });
  const buildingEquipQ = useQuery({ queryKey: ["l-all-bldg-eq"], queryFn: listsApi.allBuildingEquip, staleTime: 60_000 });
  const settingsQ = useQuery({ queryKey: ["app-settings"], queryFn: listsApi.settings, staleTime: 60_000 });

  const empRecordsQ = useQuery({
    queryKey: ["employee-records", selectedEmpId],
    queryFn: () => recordsApi.forEmployee(selectedEmpId),
    enabled: Boolean(selectedEmpId),
  });

  const employees = rosterQ.data ?? [];
  const docTypes = docTypesQ.data ?? [];
  const certTypes = certTypesQ.data ?? [];
  const docRules = docRulesQ.data ?? [];
  const accounts = accountsQ.data ?? [];
  const branches = branchesQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locations = locationsQ.data ?? [];
  const configs = configsQ.data ?? [];
  const buildingEquip = buildingEquipQ.data ?? [];

  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const dupCodes = useMemo(() => buildDuplicateCodeSet(locations), [locations]);

  const comboLookups = useMemo<ComboLookups>(
    () => ({
      typesById: new Map((eqTypesQ.data ?? []).map((t) => [t.id, t])),
      brandsById: new Map((brandsQ.data ?? []).map((b) => [b.id, b])),
      attachmentsById: new Map((attsQ.data ?? []).map((a) => [a.id, a])),
      powerTrainsById: new Map((powersQ.data ?? []).map((p) => [p.id, p])),
    }),
    [eqTypesQ.data, brandsQ.data, attsQ.data, powersQ.data],
  );

  const selectedEmp: RosterEmployee | undefined = useMemo(
    () => employees.find((e) => e.id === selectedEmpId),
    [employees, selectedEmpId],
  );

  const selectedLoc = selectedEmp ? locById.get(selectedEmp.home_building_id) : undefined;
  const selectedGroup = selectedLoc ? groupById.get(selectedLoc.campus_id) : undefined;
  const selectedAccount = selectedGroup ? accountById.get(selectedGroup.client_id) : undefined;

  const todayIso = useMemo(
    () => todayInTimeZone(selectedGroup?.timezone || groups[0]?.timezone || "America/Los_Angeles"),
    [selectedGroup?.timezone, groups],
  );

  const chips = useMemo(() => {
    if (!selectedEmp) return [];
    return requiredTestsForLocation(
      docTypes,
      docRules,
      selectedEmp.home_building_id,
      selectedAccount?.id ?? null,
      selectedAccount?.name ?? null,
      empRecordsQ.data ?? [],
    );
  }, [selectedEmp, docTypes, docRules, selectedAccount, empRecordsQ.data]);

  const handleRecordChanged = (message?: string) => {
    if (message) setToast(message);
    void qc.invalidateQueries({ queryKey: ["employee-records", selectedEmpId] });
    void qc.invalidateQueries({ queryKey: ["records"] });
    void qc.invalidateQueries({ queryKey: ["all-records"] });
    void qc.invalidateQueries({ queryKey: ["employees-test-status"] });
    void qc.invalidateQueries({ queryKey: ["removed-files"] });
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: "one", label: "One employee" },
    { key: "bulk", label: "Bulk upload" },
    { key: "all", label: "All records" },
  ];

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        Every test, sign-in sheet and form, kept on each employee&apos;s record. Each record needs a documentation
        type, a certification type and a location. Equipment is optional. A passed Client written test must be on file
        before a hands-on eval.
      </p>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Training records views">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`btn ${tab === t.key ? "btn-primary" : "btn-secondary"}`}
            onClick={() => {
              setTab(t.key);
              setToast(null);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {toast && (
        <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
          {toast}
        </div>
      )}

      {tab === "one" && (
        <div className="space-y-4">
          <div className="card space-y-3">
            <EmployeePicker
              employees={employees}
              locById={locById}
              groupById={groupById}
              dupCodes={dupCodes}
              selectedId={selectedEmpId}
              onSelect={(emp) => {
                setSelectedEmpId(emp.id);
                setToast(null);
                setSearchParams({ employee: emp.id }, { replace: true });
              }}
            />

            {selectedEmp && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="text-base font-bold text-slate-900">
                    {selectedEmp.first_name} {selectedEmp.last_name}
                  </span>
                  <span className="text-slate-600">
                    (<EidLink employeeId={selectedEmp.id} eid={selectedEmp.bullhorn_id} />)
                  </span>
                  <span className="text-slate-600">
                    · {formatLocationCode(selectedEmp.home_building_id, locById, groupById, dupCodes)}
                  </span>
                  {selectedAccount && (
                    <span className="text-slate-500">· {selectedAccount.name}</span>
                  )}
                </div>
                <RequiredTestChips chips={chips} />
              </div>
            )}
          </div>

          {selectedEmp ? (
            <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
              <RecordForm
                employee={selectedEmp}
                docTypes={docTypes}
                docRules={docRules}
                certTypes={certTypes}
                locations={locations}
                groups={groups}
                accounts={accounts}
                configs={configs}
                buildingEquip={buildingEquip}
                comboLookups={comboLookups}
                todayIso={todayIso}
                onSaved={handleRecordChanged}
              />
              <RecordList
                employee={selectedEmp}
                records={empRecordsQ.data}
                isLoading={empRecordsQ.isLoading}
                error={empRecordsQ.error}
                docTypes={docTypes}
                docRules={docRules}
                certTypes={certTypes}
                locations={locations}
                groups={groups}
                accounts={accounts}
                configs={configs}
                buildingEquip={buildingEquip}
                comboLookups={comboLookups}
                locById={locById}
                groupById={groupById}
                dupCodes={dupCodes}
                todayIso={todayIso}
                uploadMode={settingsQ.data?.test_upload_mode ?? null}
                onChanged={handleRecordChanged}
              />
            </div>
          ) : (
            <p className="text-sm text-slate-600">Pick an active employee above to add or review their training records.</p>
          )}
        </div>
      )}

      {tab === "bulk" && (
        <BulkUpload
          employees={employees}
          docTypes={docTypes}
          docRules={docRules}
          certTypes={certTypes}
          locations={locations}
          groups={groups}
          locById={locById}
          groupById={groupById}
          dupCodes={dupCodes}
          todayIso={todayIso}
        />
      )}

      {tab === "all" && (
        <AllRecordsTable
          docTypes={docTypes}
          certTypes={certTypes}
          accounts={accounts}
          branches={branches}
          groups={groups}
          locations={locations}
          configs={configs}
          comboLookups={comboLookups}
          locById={locById}
          groupById={groupById}
          dupCodes={dupCodes}
        />
      )}

      {role === "admin" && <RemovedFilesPanel />}
    </div>
  );
}

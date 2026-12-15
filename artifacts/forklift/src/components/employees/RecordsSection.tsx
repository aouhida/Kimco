import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { recordsApi, type WrittenTestRow } from "@/data/records";
import { listsApi, type DocTypeRow } from "@/data/lists";
import type { DocRuleRow } from "@/setup/docRulesLogic";
import { setupApi, type Group, type Location } from "@/data/setup";
import type { CertType } from "@/data/appointments";
import type { RosterEmployee } from "@/data/employees";
import { requiredTestsForLocation } from "@/records/recordsLogic";
import type { ComboLookups } from "@/equipment/equipmentLogic";
import { RequiredTestChips } from "@/components/records/RequiredTestChips";
import { RecordForm } from "@/components/records/RecordForm";
import { RecordList } from "@/components/records/RecordList";

interface Props {
  employee: RosterEmployee;
  records: WrittenTestRow[] | undefined;
  isLoading: boolean;
  error: unknown;
  docTypes: DocTypeRow[];
  docRules: DocRuleRow[];
  certTypes: CertType[];
  locations: Location[];
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  canEdit: boolean;
  canOpenFiles: boolean;
  todayIso: string;
  openAddSignal: number;
  onChanged: () => void;
}

/** Employee Profile Training Records section — reuses shared RecordForm, RecordList, RequiredTestChips (Spec 11 Part B). */
export function RecordsSection({
  employee,
  records,
  isLoading,
  error,
  docTypes,
  docRules,
  certTypes,
  locations,
  locById,
  groupById,
  dupCodes,
  canEdit,
  todayIso,
  openAddSignal,
  onChanged,
}: Props) {
  const { can } = useAuth();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setAdding(false);
    setToast(null);
  }, [employee.id]);

  useEffect(() => {
    if (openAddSignal > 0 && canEdit && employee.status === "active") {
      setAdding(true);
      setTimeout(() => sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    }
  }, [openAddSignal, canEdit, employee.status]);

  const accountsQ = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts, staleTime: 60_000 });
  const eqTypesQ = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list, staleTime: 60_000 });
  const brandsQ = useQuery({ queryKey: ["l-brands"], queryFn: listsApi.brands.list, staleTime: 60_000 });
  const attsQ = useQuery({ queryKey: ["l-atts"], queryFn: listsApi.attachments.list, staleTime: 60_000 });
  const powersQ = useQuery({ queryKey: ["l-powers"], queryFn: listsApi.powerTrains.list, staleTime: 60_000 });
  const configsQ = useQuery({ queryKey: ["l-configs"], queryFn: listsApi.configs, staleTime: 60_000 });
  const buildingEquipQ = useQuery({ queryKey: ["l-all-bldg-eq"], queryFn: listsApi.allBuildingEquip, staleTime: 60_000 });
  const settingsQ = useQuery({ queryKey: ["app-settings"], queryFn: listsApi.settings, staleTime: 60_000 });
  const fullDocTypesQ = useQuery({ queryKey: ["doc-types"], queryFn: recordsApi.docTypes, staleTime: 60_000 });

  const accounts = accountsQ.data ?? [];
  const groups = useMemo(() => [...groupById.values()], [groupById]);
  const fullDocTypes = fullDocTypesQ.data ?? docTypes;

  const comboLookups = useMemo<ComboLookups>(
    () => ({
      typesById: new Map((eqTypesQ.data ?? []).map((t) => [t.id, t])),
      brandsById: new Map((brandsQ.data ?? []).map((b) => [b.id, b])),
      attachmentsById: new Map((attsQ.data ?? []).map((a) => [a.id, a])),
      powerTrainsById: new Map((powersQ.data ?? []).map((p) => [p.id, p])),
    }),
    [eqTypesQ.data, brandsQ.data, attsQ.data, powersQ.data],
  );

  const homeLoc = locById.get(employee.home_building_id);
  const homeGroup = homeLoc ? groupById.get(homeLoc.campus_id) : undefined;
  const homeAccount = homeGroup ? accounts.find((a) => a.id === homeGroup.client_id) : undefined;

  const chips = useMemo(
    () =>
      requiredTestsForLocation(
        fullDocTypes,
        docRules,
        employee.home_building_id,
        homeAccount?.id ?? null,
        homeAccount?.name ?? null,
        records ?? [],
      ),
    [fullDocTypes, docRules, employee.home_building_id, homeAccount, records],
  );

  return (
    <section ref={sectionRef} className="space-y-2.5 border-b border-slate-200 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Training and certification records</h3>
        <div className="flex items-center gap-2">
          {can("tests") === 2 && (
            <Link
              to={`/records/${employee.id}`}
              className="text-xs font-semibold text-navy-800 underline hover:text-navy-950"
            >
              Open in Training records
            </Link>
          )}
          {canEdit && employee.status === "active" && !adding && (
            <button
              type="button"
              className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs"
              onClick={() => setAdding(true)}
            >
              + Add record
            </button>
          )}
        </div>
      </div>

      <RequiredTestChips chips={chips} />

      {toast && (
        <p role="status" className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900">
          {toast}
        </p>
      )}

      {adding && (
        <RecordForm
          employee={employee}
          docTypes={fullDocTypes}
          docRules={docRules}
          certTypes={certTypes}
          locations={locations}
          groups={groups}
          accounts={accounts}
          configs={configsQ.data ?? []}
          buildingEquip={buildingEquipQ.data ?? []}
          comboLookups={comboLookups}
          todayIso={todayIso}
          onSaved={(msg) => {
            setAdding(false);
            setToast(msg);
            onChanged();
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      <RecordList
        employee={employee}
        records={records}
        isLoading={isLoading}
        error={error}
        docTypes={fullDocTypes}
        docRules={docRules}
        certTypes={certTypes}
        locations={locations}
        groups={groups}
        accounts={accounts}
        configs={configsQ.data ?? []}
        buildingEquip={buildingEquipQ.data ?? []}
        comboLookups={comboLookups}
        locById={locById}
        groupById={groupById}
        dupCodes={dupCodes}
        todayIso={todayIso}
        uploadMode={settingsQ.data?.test_upload_mode ?? null}
        onChanged={(msg) => {
          if (msg) setToast(msg);
          onChanged();
        }}
      />
    </section>
  );
}

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { setupApi } from "@/data/setup";
import { listsApi } from "@/data/lists";
import type { RosterEmployee } from "@/data/employees";
import { EidLink } from "@/components/employees/EidLink";
import { StepBar, type WizardStepDef, type WizardStepId } from "@/components/addEmployee/StepBar";
import { DetailsStep } from "@/components/addEmployee/DetailsStep";
import { PhotoStep } from "@/components/addEmployee/PhotoStep";
import { DoneStep } from "@/components/addEmployee/DoneStep";

export function AddEmployeePage() {
  const { can } = useAuth();
  const qc = useQueryClient();

  const photoStepEnabled = can("photo_upload") >= 1;

  const steps = useMemo<WizardStepDef[]>(() => {
    const list: WizardStepDef[] = [{ id: "details", label: "Details" }];
    if (photoStepEnabled) list.push({ id: "photo", label: "Photo" });
    list.push({ id: "done", label: "Done" });
    return list;
  }, [photoStepEnabled]);

  const [stepId, setStepId] = useState<WizardStepId>("details");
  const [savedEmployee, setSavedEmployee] = useState<RosterEmployee | null>(null);
  const [savedLocLabel, setSavedLocLabel] = useState<string>("");
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const divisionsQ = useQuery({ queryKey: ["setup-divisions"], queryFn: setupApi.divisions });
  const branchesQ = useQuery({ queryKey: ["setup-branches"], queryFn: setupApi.branches });
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const agenciesQ = useQuery({ queryKey: ["agencies"], queryFn: listsApi.agencies.list });

  const divisions = divisionsQ.data ?? [];
  const branches = branchesQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locations = locationsQ.data ?? [];
  const agencies = agenciesQ.data ?? [];

  const currentIndex = Math.max(0, steps.findIndex((s) => s.id === stepId));
  const nextStepId = (from: WizardStepId): WizardStepId => {
    const idx = steps.findIndex((s) => s.id === from);
    return steps[idx + 1]?.id ?? "done";
  };

  const insertIntoRosterCache = (emp: RosterEmployee) => {
    qc.setQueryData<RosterEmployee[]>(["employees-roster"], (prev) => {
      if (!prev) return prev;
      const exists = prev.some((r) => r.id === emp.id);
      const next = exists ? prev.map((r) => (r.id === emp.id ? emp : r)) : [...prev, emp];
      return next.sort((a, b) => `${a.last_name}, ${a.first_name}`.localeCompare(`${b.last_name}, ${b.first_name}`));
    });
    qc.setQueryData(["employee-one", emp.id], emp);
    void qc.invalidateQueries({ queryKey: ["people"] });
  };

  const handleDetailsSaved = (emp: RosterEmployee, locLabel: string, msg: string) => {
    setSavedEmployee(emp);
    setSavedLocLabel(locLabel);
    setBannerMsg(msg);
    insertIntoRosterCache(emp);
    setStepId(nextStepId("details"));
  };

  const handlePhotoSaved = (path: string, previewUrl: string) => {
    setPhotoPreviewUrl(previewUrl);
    if (savedEmployee) {
      const updated: RosterEmployee = { ...savedEmployee, photo_path: path };
      setSavedEmployee(updated);
      insertIntoRosterCache(updated);
    }
  };

  const handleAddAnother = () => {
    setSavedEmployee(null);
    setSavedLocLabel("");
    setBannerMsg(null);
    setPhotoPreviewUrl(null);
    setStepId("details");
    setResetKey((k) => k + 1);
  };

  const loadErr = divisionsQ.error ?? branchesQ.error ?? groupsQ.error ?? locationsQ.error ?? agenciesQ.error;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <p className="text-sm text-slate-700">
        Add one person quickly using their Bullhorn ID, and optionally add their badge photo. Training records and eval scheduling are handled under Certification.
      </p>

      <div className="card space-y-4">
        <StepBar steps={steps} currentIndex={currentIndex} />

        {savedEmployee && stepId !== "details" && (
          <div className="rounded-lg border border-navy-200 bg-navy-50 px-3 py-2 text-sm text-navy-950">
            <span className="font-bold">{savedEmployee.first_name} {savedEmployee.last_name}</span>
            {" · EID "}
            <EidLink employeeId={savedEmployee.id} eid={savedEmployee.bullhorn_id} />
            {" · "}
            <span>{savedLocLabel}</span>
          </div>
        )}

        {bannerMsg && stepId !== "details" && (
          <p role="status" className="text-xs font-semibold text-emerald-800">
            {bannerMsg}
          </p>
        )}

        {loadErr && (
          <p role="alert" className="text-sm font-semibold text-red-800">
            {plainMessage(loadErr)}
          </p>
        )}

        {stepId === "details" && (
          <DetailsStep
            key={resetKey}
            locations={locations}
            groups={groups}
            branches={branches}
            divisions={divisions}
            agencies={agencies}
            onSaved={handleDetailsSaved}
          />
        )}

        {stepId === "photo" && savedEmployee && (
          <PhotoStep
            employee={savedEmployee}
            photoPreviewUrl={photoPreviewUrl}
            onPhotoSaved={handlePhotoSaved}
            onContinue={() => {
              setBannerMsg(null);
              setStepId(nextStepId("photo"));
            }}
          />
        )}

        {stepId === "done" && savedEmployee && (
          <DoneStep
            employee={savedEmployee}
            photoStepEnabled={photoStepEnabled}
            hasPhoto={Boolean(savedEmployee.photo_path)}
            onAddAnother={handleAddAnother}
          />
        )}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { recordsApi, type DocTypeLookup, type Lookup, type WrittenTestRow } from "@/data/records";
import type { BuildingEquipRow, EquipConfig } from "@/data/lists";
import type { Account, Group, Location } from "@/data/setup";
import type { RosterEmployee } from "@/data/employees";
import { applicableDocTypes, formatDocTypeLabel } from "@/records/recordsLogic";
import type { DocRuleRow } from "@/setup/docRulesLogic";
import { formatComboName, sortCombos, type ComboLookups } from "@/equipment/equipmentLogic";
import { FileCapture } from "./FileCapture";

interface Props {
  employee: RosterEmployee;
  editing?: WrittenTestRow | null;
  /** When true, only attaches a file to a pending-scan or removed-file record (non-admin D15 path). */
  fileOnly?: boolean;
  docTypes: DocTypeLookup[];
  docRules: DocRuleRow[];
  certTypes: Lookup[];
  locations: Location[];
  groups: Group[];
  accounts: Account[];
  configs: EquipConfig[];
  buildingEquip: BuildingEquipRow[];
  comboLookups: ComboLookups;
  todayIso: string;
  onSaved: (message: string) => void;
  onCancel?: () => void;
}

/** Shared Add / Edit / Upload-scan RecordForm (TR-20..TR-29). */
export function RecordForm({
  employee,
  editing = null,
  fileOnly = false,
  docTypes,
  docRules,
  certTypes,
  locations,
  groups,
  accounts,
  configs,
  buildingEquip,
  comboLookups,
  todayIso,
  onSaved,
  onCancel,
}: Props) {
  const { role, profile } = useAuth();
  const isEdit = Boolean(editing);

  const defaultCertId = useMemo(() => {
    const newCert = certTypes.find((c) => c.name.toLowerCase().includes("new cert"));
    return newCert?.id ?? certTypes[0]?.id ?? "";
  }, [certTypes]);

  const [buildingId, setBuildingId] = useState(editing?.building_id ?? employee.home_building_id ?? "");
  const [docTypeId, setDocTypeId] = useState(editing?.doc_type_id ?? "");
  const [certTypeId, setCertTypeId] = useState(editing?.cert_type_id ?? defaultCertId);
  const [date, setDate] = useState(editing?.test_date ?? todayIso);
  const [result, setResult] = useState<"pass" | "fail">(editing?.passed === false ? "fail" : "pass");
  const [score, setScore] = useState(editing?.score != null ? String(editing.score) : "");
  const [selectedConfigs, setSelectedConfigs] = useState<string[]>(editing?.config_ids ?? []);
  const [proctor, setProctor] = useState(
    editing ? (editing.proctor ?? "") : role === "evaluator" ? (profile?.full_name ?? "") : "",
  );
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Keep certType default synced when certTypes load for a fresh add form
  useEffect(() => {
    if (!editing && !certTypeId && defaultCertId) {
      setCertTypeId(defaultCertId);
    }
  }, [editing, certTypeId, defaultCertId]);

  // Reset form if employee changes in add mode
  useEffect(() => {
    if (!editing) {
      setBuildingId(employee.home_building_id ?? "");
      setDocTypeId("");
      setCertTypeId(defaultCertId);
      setDate(todayIso);
      setResult("pass");
      setScore("");
      setSelectedConfigs([]);
      setProctor(role === "evaluator" ? (profile?.full_name ?? "") : "");
      setNotes("");
      setFile(null);
      setFieldErrors({});
    }
  }, [employee.id, employee.home_building_id, editing, defaultCertId, todayIso, role, profile?.full_name]);

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);

  const chosenLoc = locById.get(buildingId);
  const chosenGroup = chosenLoc ? groupById.get(chosenLoc.campus_id) : undefined;
  const chosenAccount = chosenGroup ? accountById.get(chosenGroup.client_id) : undefined;

  // Locations grouped by group (active + edited location if turned off)
  const groupedLocations = useMemo(() => {
    const visible = locations.filter((l) => l.active || l.id === editing?.building_id);
    const byGrp = new Map<string, { groupName: string; locs: Location[] }>();
    for (const l of visible) {
      const g = groupById.get(l.campus_id);
      const key = l.campus_id;
      const entry = byGrp.get(key) ?? { groupName: g?.name ?? "Other", locs: [] };
      entry.locs.push(l);
      byGrp.set(key, entry);
    }
    return [...byGrp.values()]
      .sort((a, b) => a.groupName.localeCompare(b.groupName))
      .map((g) => ({ ...g, locs: g.locs.sort((a, b) => a.code.localeCompare(b.code)) }));
  }, [locations, editing?.building_id, groupById]);

  // Applicable documentation types for chosen location via unified docRule (TR-20, TR-29, SET-31)
  const visibleDocTypes = useMemo(
    () => applicableDocTypes(docTypes, buildingId || null, chosenAccount?.id ?? null, docRules, editing?.doc_type_id ?? null),
    [docTypes, buildingId, chosenAccount?.id, docRules, editing?.doc_type_id],
  );

  // If location changes and current docTypeId is no longer applicable (in add mode), clear it (TR-20)
  useEffect(() => {
    if (!docTypeId) return;
    if (!visibleDocTypes.some((d) => d.id === docTypeId)) {
      setDocTypeId("");
    }
  }, [visibleDocTypes, docTypeId]);

  const chosenDocType = docTypes.find((d) => d.id === docTypeId);
  const isTest = chosenDocType?.is_test ?? false;

  // Active combos at chosen location (+ any already-selected combos in edit mode, TR-29)
  const locationCombos = useMemo(() => {
    if (!buildingId) return [];
    const activeAtLoc = new Set(
      buildingEquip.filter((be) => be.building_id === buildingId && be.active).map((be) => be.config_id),
    );
    const editSelected = new Set(editing?.config_ids ?? []);
    const matching = configs.filter(
      (c) => (c.active && activeAtLoc.has(c.id)) || editSelected.has(c.id),
    );
    return sortCombos(matching, comboLookups);
  }, [buildingId, buildingEquip, configs, editing?.config_ids, comboLookups]);

  const needsFileInEdit = Boolean(editing && (editing.scan_pending || editing.file_removed_at));
  const showFileField = fileOnly || !isEdit || needsFileInEdit;
  const fileRequired = fileOnly || !isEdit || needsFileInEdit;

  const save = useMutation({
    mutationFn: async () => {
      if (fileOnly && editing) {
        return recordsApi.attachFile({ id: editing.id, eid: employee.bullhorn_id, file: file! });
      }
      const payload = {
        eid: employee.bullhorn_id,
        docType: docTypeId,
        certType: certTypeId,
        building: buildingId,
        date,
        passed: isTest ? result === "pass" : null,
        score: isTest && score.trim() !== "" ? Number(score) : null,
        proctor,
        notes,
        file,
        configIds: selectedConfigs,
      };
      if (editing) {
        return recordsApi.update({ ...payload, id: editing.id, existingFilePath: editing.file_path });
      }
      return recordsApi.add({ ...payload, employeeId: employee.id });
    },
    onSuccess: () => {
      if (fileOnly) {
        onSaved("File uploaded");
        return;
      }
      if (isEdit) {
        onSaved("Record updated");
        return;
      }
      const docLabel = chosenDocType ? formatDocTypeLabel(chosenDocType, chosenAccount?.name) : "Record";
      setDocTypeId("");
      setDate(todayIso);
      setResult("pass");
      setScore("");
      setSelectedConfigs([]);
      setNotes("");
      setFile(null);
      setFieldErrors({});
      onSaved(`${docLabel} saved`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};

    if (fileOnly) {
      if (!file) errs.file = "Attach the file or take a photo of it.";
    } else {
      if (!docTypeId) errs.docType = "Pick the documentation type.";
      if (!certTypeId) errs.certType = "Pick the certification type.";
      if (!buildingId) errs.building = "Pick the location.";
      if (!date || date > todayIso) errs.date = "Pick a valid date (today or earlier).";
      if (isTest && score.trim() !== "") {
        const n = Number(score);
        if (Number.isNaN(n) || n < 0 || n > 100) errs.score = "Score must be between 0 and 100.";
      }
      if (fileRequired && !file) errs.file = "Attach the file or take a photo of it.";
    }

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    save.mutate();
  };

  const toggleConfig = (id: string) => {
    setSelectedConfigs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  if (fileOnly && editing) {
    return (
      <form
        className="space-y-3 rounded-lg border border-navy-300 bg-navy-50/40 p-3"
        onSubmit={handleSubmit}
        noValidate
      >
        <p className="text-sm font-bold text-slate-900">
          {editing.scan_pending ? "Upload scan of paper test" : "Upload replacement file"}
        </p>
        <FileCapture
          id={`rec-file-only-${editing.id}`}
          label="Scan of the paper test (PDF or photo)"
          required
          file={file}
          error={fieldErrors.file ?? null}
          onChange={(f, err) => {
            setFile(f);
            setFieldErrors((prev) => ({ ...prev, file: err ?? "" }));
          }}
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary min-h-11" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Upload file"}
          </button>
          {onCancel && (
            <button type="button" className="btn btn-secondary min-h-11" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
        {save.error && (
          <p role="alert" className="text-sm font-semibold text-red-800">
            {plainMessage(save.error)}
          </p>
        )}
      </form>
    );
  }

  const formId = editing ? `edit-${editing.id}` : "add";

  return (
    <form
      className={isEdit ? "space-y-3 rounded-lg border border-navy-300 bg-navy-50/40 p-3.5" : "card space-y-4"}
      onSubmit={handleSubmit}
      noValidate
      aria-label={isEdit ? "Edit training record" : "Add a record"}
    >
      <h3 className="text-base font-bold text-slate-900">{isEdit ? "Edit record" : "Add a record"}</h3>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${formId}-loc`}>
            Location *
          </label>
          <select
            id={`${formId}-loc`}
            className="field"
            value={buildingId}
            aria-invalid={Boolean(fieldErrors.building)}
            aria-describedby={fieldErrors.building ? `${formId}-loc-err` : undefined}
            onChange={(e) => {
              setBuildingId(e.target.value);
              if (!isEdit) setSelectedConfigs([]);
              setFieldErrors((p) => ({ ...p, building: "" }));
            }}
          >
            <option value="">Pick a location…</option>
            {groupedLocations.map((g) => (
              <optgroup key={g.groupName} label={g.groupName}>
                {g.locs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {g.groupName} · {l.code}
                    {l.street ? ` · ${l.street}` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {fieldErrors.building && (
            <p id={`${formId}-loc-err`} role="alert" className="mt-1 text-xs font-semibold text-red-800">
              {fieldErrors.building}
            </p>
          )}
        </div>

        <div>
          <label className="label" htmlFor={`${formId}-doc`}>
            Documentation type *
          </label>
          <select
            id={`${formId}-doc`}
            className="field"
            value={docTypeId}
            aria-invalid={Boolean(fieldErrors.docType)}
            aria-describedby={fieldErrors.docType ? `${formId}-doc-err` : undefined}
            onChange={(e) => {
              setDocTypeId(e.target.value);
              setFieldErrors((p) => ({ ...p, docType: "" }));
            }}
          >
            <option value="">Pick a type</option>
            {visibleDocTypes.map((d) => (
              <option key={d.id} value={d.id}>
                {formatDocTypeLabel(d, chosenAccount?.name)}
                {!d.active ? " (turned off)" : ""}
              </option>
            ))}
          </select>
          {fieldErrors.docType && (
            <p id={`${formId}-doc-err`} role="alert" className="mt-1 text-xs font-semibold text-red-800">
              {fieldErrors.docType}
            </p>
          )}
        </div>

        <div>
          <label className="label" htmlFor={`${formId}-cert`}>
            Certification type *
          </label>
          <select
            id={`${formId}-cert`}
            className="field"
            value={certTypeId}
            aria-invalid={Boolean(fieldErrors.certType)}
            aria-describedby={fieldErrors.certType ? `${formId}-cert-err` : undefined}
            onChange={(e) => {
              setCertTypeId(e.target.value);
              setFieldErrors((p) => ({ ...p, certType: "" }));
            }}
          >
            <option value="">Pick a certification type</option>
            {certTypes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {fieldErrors.certType && (
            <p id={`${formId}-cert-err`} role="alert" className="mt-1 text-xs font-semibold text-red-800">
              {fieldErrors.certType}
            </p>
          )}
        </div>

        <div>
          <label className="label" htmlFor={`${formId}-date`}>
            Date *
          </label>
          <input
            id={`${formId}-date`}
            type="date"
            max={todayIso}
            className="field"
            value={date}
            aria-invalid={Boolean(fieldErrors.date)}
            aria-describedby={fieldErrors.date ? `${formId}-date-err` : undefined}
            onChange={(e) => {
              setDate(e.target.value);
              setFieldErrors((p) => ({ ...p, date: "" }));
            }}
          />
          {fieldErrors.date && (
            <p id={`${formId}-date-err`} role="alert" className="mt-1 text-xs font-semibold text-red-800">
              {fieldErrors.date}
            </p>
          )}
        </div>

        {isTest && (
          <>
            <div>
              <label className="label" htmlFor={`${formId}-res`}>
                Result *
              </label>
              <select
                id={`${formId}-res`}
                className="field"
                value={result}
                onChange={(e) => setResult(e.target.value as "pass" | "fail")}
              >
                <option value="pass">Passed</option>
                <option value="fail">Failed</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`${formId}-score`}>
                Score (optional)
              </label>
              <input
                id={`${formId}-score`}
                type="number"
                min={0}
                max={100}
                step="0.5"
                className="field"
                placeholder="0 – 100"
                value={score}
                aria-invalid={Boolean(fieldErrors.score)}
                aria-describedby={fieldErrors.score ? `${formId}-score-err` : undefined}
                onChange={(e) => {
                  setScore(e.target.value);
                  setFieldErrors((p) => ({ ...p, score: "" }));
                }}
              />
              {fieldErrors.score && (
                <p id={`${formId}-score-err`} role="alert" className="mt-1 text-xs font-semibold text-red-800">
                  {fieldErrors.score}
                </p>
              )}
            </div>
          </>
        )}

        <div>
          <label className="label" htmlFor={`${formId}-proctor`}>
            Proctor or trainer (optional)
          </label>
          <input
            id={`${formId}-proctor`}
            className="field"
            value={proctor}
            onChange={(e) => setProctor(e.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor={`${formId}-notes`}>
            Notes (optional)
          </label>
          <input
            id={`${formId}-notes`}
            className="field"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>

      <fieldset className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <legend className="text-sm font-semibold text-slate-800">Equipment (optional)</legend>
        {!buildingId ? (
          <p className="text-xs text-slate-600">Pick a location to see its equipment.</p>
        ) : locationCombos.length === 0 ? (
          <p className="text-xs text-slate-600">No equipment set up at this location.</p>
        ) : (
          <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
            {locationCombos.map((c) => {
              const checked = selectedConfigs.includes(c.id);
              const label = formatComboName(c, comboLookups);
              return (
                <label
                  key={c.id}
                  className="flex min-h-9 cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-slate-900 hover:bg-white"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={checked}
                    onChange={() => toggleConfig(c.id)}
                  />
                  <span>
                    {label}
                    {!c.active && <span className="ml-1.5 badge badge-off">combo off</span>}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      {showFileField && (
        <FileCapture
          id={`${formId}-file`}
          label={needsFileInEdit ? "Scan of the paper test (PDF or photo)" : "File (PDF or photo)"}
          required={fileRequired}
          file={file}
          error={fieldErrors.file ?? null}
          onChange={(f, err) => {
            setFile(f);
            setFieldErrors((p) => ({ ...p, file: err ?? "" }));
          }}
        />
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary min-h-11" disabled={save.isPending}>
          {save.isPending ? "Saving…" : isEdit ? "Save changes" : "Save record"}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-secondary min-h-11" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      {save.error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {plainMessage(save.error)}
        </p>
      )}
    </form>
  );
}

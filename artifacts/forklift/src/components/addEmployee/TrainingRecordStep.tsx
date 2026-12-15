import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { IconCamera, IconPaperclip } from "@tabler/icons-react";
import { plainMessage } from "@/lib/errors";
import { recordsApi } from "@/data/records";
import { listsApi } from "@/data/lists";
import { docRule } from "@/setup/docRulesLogic";
import { appointmentsApi } from "@/data/appointments";
import type { RosterEmployee } from "@/data/employees";
import type { Branch, Division, Group, Location } from "@/data/setup";
import { LocationPicker } from "@/components/shared/LocationPicker";

export interface SavedRecordSummary {
  docTypeName: string;
  date: string;
  isTest: boolean;
  passed: boolean | null;
  gatesEval: boolean;
}

interface Props {
  employee: RosterEmployee;
  todayIso: string;
  locations: Location[];
  groups: Group[];
  branches: Branch[];
  divisions: Division[];
  canGoBack: boolean;
  onBack: () => void;
  onSaved: (summary: SavedRecordSummary) => void;
  onSkip: () => void;
}

/** Step 3: Optional Training record (A5: ADD-40 to ADD-43). */
export function TrainingRecordStep({
  employee,
  todayIso,
  locations,
  groups,
  branches,
  divisions,
  canGoBack,
  onBack,
  onSaved,
  onSkip,
}: Props) {
  const docTypesQ = useQuery({ queryKey: ["doc-types-all"], queryFn: listsApi.docTypes });
  const docRulesQ = useQuery({ queryKey: ["doc-rules"], queryFn: listsApi.docRules });
  const certTypesQ = useQuery({ queryKey: ["cert-types-full"], queryFn: appointmentsApi.certTypes });

  const activeDocTypes = useMemo(() => (docTypesQ.data ?? []).filter((d) => d.active), [docTypesQ.data]);
  const certTypes = certTypesQ.data ?? [];

  const homeAccountId = useMemo(() => {
    const loc = locations.find((l) => l.id === employee.home_building_id);
    const grp = loc ? groups.find((g) => g.id === loc.campus_id) : undefined;
    return grp?.client_id ?? null;
  }, [locations, groups, employee.home_building_id]);

  // Identify the required written test for this person's home location via unified docRule
  const requiredTestDoc = useMemo(() => {
    const rules = docRulesQ.data ?? [];
    return activeDocTypes.find((d) => {
      if (!d.is_test) return false;
      const { rule } = docRule(d.id, employee.home_building_id, homeAccountId, rules);
      return rule === "eval" || rule === "schedule";
    });
  }, [activeDocTypes, docRulesQ.data, employee.home_building_id, homeAccountId]);

  // Default to Kimco forklift test if present, else required test, else first active doc type
  const defaultDocTypeId = useMemo(() => {
    const kimco = activeDocTypes.find((d) => /kimco.*forklift|forklift.*test|written test/i.test(d.name));
    return kimco?.id ?? requiredTestDoc?.id ?? activeDocTypes[0]?.id ?? "";
  }, [activeDocTypes, requiredTestDoc]);

  const [docTypeId, setDocTypeId] = useState("");
  const [certTypeId, setCertTypeId] = useState("");
  const [buildingId, setBuildingId] = useState(employee.home_building_id);
  const [date, setDate] = useState(todayIso);
  const [result, setResult] = useState<"pass" | "fail">("pass");
  const [score, setScore] = useState("");
  const [proctor, setProctor] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const cameraFileRef = useRef<HTMLInputElement | null>(null);
  const pickerFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!docTypeId && defaultDocTypeId) setDocTypeId(defaultDocTypeId);
  }, [docTypeId, defaultDocTypeId]);

  useEffect(() => {
    if (!certTypeId && certTypes.length > 0) setCertTypeId(certTypes[0]!.id);
  }, [certTypeId, certTypes]);

  const chosenDoc = activeDocTypes.find((d) => d.id === docTypeId);
  const isTest = chosenDoc?.is_test ?? false;

  const doesDocGateEval = (docId: string): boolean => {
    const loc = locations.find((l) => l.id === buildingId);
    const grp = loc ? groups.find((g) => g.id === loc.campus_id) : undefined;
    const { rule } = docRule(docId, buildingId, grp?.client_id ?? null, docRulesQ.data ?? []);
    return rule === "eval" || rule === "schedule";
  };

  const pickFile = (f: File | undefined) => {
    setFileErr(null);
    setFile(null);
    if (!f) return;
    if (!/^(application\/pdf|image\/(jpeg|png))$/.test(f.type)) {
      setFileErr("Use a PDF, JPEG or PNG file.");
      return;
    }
    if (f.size > 10_000_000) {
      setFileErr("That file is over 10 MB.");
      return;
    }
    setFile(f);
  };

  const save = useMutation({
    mutationFn: () =>
      recordsApi.add({
        employeeId: employee.id,
        eid: employee.bullhorn_id,
        docType: docTypeId,
        certType: certTypeId,
        building: buildingId,
        date,
        passed: isTest ? result === "pass" : null,
        score: isTest && score !== "" ? Number(score) : null,
        proctor,
        notes,
        file,
      }),
    onSuccess: () => {
      onSaved({
        docTypeName: chosenDoc?.name ?? "Training record",
        date,
        isTest,
        passed: isTest ? result === "pass" : null,
        gatesEval: isTest && result === "pass" && doesDocGateEval(docTypeId),
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (!docTypeId) return setFormErr("Choose a documentation type.");
    if (!certTypeId) return setFormErr("Choose a certification type.");
    if (!buildingId) return setFormErr("Choose a location.");
    if (!date) return setFormErr("Enter the record date.");
    save.mutate();
  };

  const clientTestLabel = requiredTestDoc?.name ?? "written test";

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit}>
      <p className="text-sm text-slate-700">
        Optional. Capture the Kimco forklift test or any other record now. A passed {clientTestLabel} is needed before an eval can be recorded.
      </p>

      <div>
        <label className="label" htmlFor="tr-doc">Documentation type</label>
        <select
          id="tr-doc"
          className="field"
          value={docTypeId}
          onChange={(e) => setDocTypeId(e.target.value)}
        >
          <option value="">Choose…</option>
          {activeDocTypes.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="tr-cert">Certification type</label>
          <select
            id="tr-cert"
            className="field"
            value={certTypeId}
            onChange={(e) => setCertTypeId(e.target.value)}
          >
            <option value="">Choose…</option>
            {certTypes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="tr-date">Date</label>
          <input
            id="tr-date"
            type="date"
            max={todayIso}
            className="field"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      <LocationPicker
        id="tr-loc"
        label="Location"
        value={buildingId}
        onChange={setBuildingId}
        locations={locations}
        groups={groups}
        branches={branches}
        divisions={divisions}
      />

      {isTest && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="tr-res">Result</label>
            <select
              id="tr-res"
              className="field"
              value={result}
              onChange={(e) => setResult(e.target.value as "pass" | "fail")}
            >
              <option value="pass">Pass</option>
              <option value="fail">Fail</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="tr-score">Score (optional)</label>
            <input
              id="tr-score"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="0.01"
              className="field"
              value={score}
              onChange={(e) => setScore(e.target.value)}
            />
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="tr-proctor">Proctor (optional)</label>
          <input
            id="tr-proctor"
            className="field"
            value={proctor}
            onChange={(e) => setProctor(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="tr-notes">Notes (optional)</label>
          <input
            id="tr-notes"
            className="field"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-2">
        <span className="label">File (optional — PDF, JPEG or PNG, up to 10 MB)</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-secondary flex-1 min-w-36"
            onClick={() => cameraFileRef.current?.click()}
          >
            <IconCamera size={18} aria-hidden="true" />
            Take photo of form
          </button>
          <button
            type="button"
            className="btn btn-secondary flex-1 min-w-36"
            onClick={() => pickerFileRef.current?.click()}
          >
            <IconPaperclip size={18} aria-hidden="true" />
            Choose file
          </button>
        </div>
        <input
          ref={cameraFileRef}
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          ref={pickerFileRef}
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          className="sr-only"
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {file && (
          <p className="flex items-center justify-between rounded bg-slate-100 px-3 py-1.5 text-xs text-slate-800">
            <span className="truncate font-medium">{file.name}</span>
            <button type="button" className="ml-2 font-semibold text-red-700 underline" onClick={() => setFile(null)}>
              Remove
            </button>
          </p>
        )}
        {fileErr && <p role="alert" className="text-sm font-semibold text-red-800">{fileErr}</p>}
      </div>

      {(formErr || save.error) && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {formErr ?? plainMessage(save.error)}
        </p>
      )}

      <div className="flex flex-col gap-2 pt-2">
        <button type="submit" className="btn btn-primary w-full" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save record"}
        </button>
        <div className="flex gap-2">
          {canGoBack && (
            <button type="button" className="btn btn-secondary flex-1" disabled={save.isPending} onClick={onBack}>
              Back
            </button>
          )}
          <button type="button" className="btn btn-secondary flex-1" disabled={save.isPending} onClick={onSkip}>
            Skip
          </button>
        </div>
      </div>
    </form>
  );
}

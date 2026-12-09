import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { recordsApi, type WrittenTestRow } from "@/data/records";
import { listsApi, type GateRuleRow, type DocTypeRow } from "@/data/lists";
import { MachinePicker } from "@/components/shared/MachinePicker";
import type { CertType } from "@/data/appointments";
import type { Group, Location } from "@/data/setup";
import type { RosterEmployee } from "@/data/employees";
import { fmtDateShort, formatLocationCode } from "@/employees/employeeHelpers";

type GateRule = GateRuleRow;

interface Props {
  employee: RosterEmployee;
  records: WrittenTestRow[] | undefined;
  isLoading: boolean;
  error: unknown;
  docTypes: DocTypeRow[];
  gateRules: GateRule[];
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

function RecordInlineForm({
  employee,
  editing,
  docTypes,
  certTypes,
  locations,
  groupById,
  dupCodes,
  todayIso,
  onDone,
}: {
  employee: RosterEmployee;
  editing: WrittenTestRow | null;
  docTypes: DocTypeRow[];
  certTypes: CertType[];
  locations: Location[];
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  todayIso: string;
  onDone: (saved: boolean) => void;
}) {
  const [docType, setDocType] = useState(editing?.doc_type_id ?? "");
  const [certType, setCertType] = useState(editing?.cert_type_id ?? "");
  const [building, setBuilding] = useState(editing?.building_id ?? employee.home_building_id ?? "");
  const [date, setDate] = useState(editing?.test_date ?? todayIso);
  const [result, setResult] = useState(editing?.passed === false ? "fail" : "pass");
  const [score, setScore] = useState(editing?.score != null ? String(editing.score) : "");
  const [proctor, setProctor] = useState(editing?.proctor ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [machines, setMachines] = useState<string[]>(editing?.config_ids ?? []);
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);

  const activeDocTypes = docTypes.filter((d) => d.active || d.id === editing?.doc_type_id);
  const chosenDoc = docTypes.find((d) => d.id === docType);
  const isTest = chosenDoc?.is_test ?? false;
  const activeLocs = locations.filter((l) => l.active || l.id === editing?.building_id);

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
    mutationFn: () => {
      const payload = {
        eid: employee.bullhorn_id,
        docType,
        certType,
        building,
        date,
        passed: isTest ? result === "pass" : null,
        score: isTest && score !== "" ? Number(score) : null,
        proctor,
        notes,
        file,
        configIds: machines,
      };
      if (editing) {
        return recordsApi.update({ ...payload, id: editing.id, existingFilePath: editing.file_path });
      }
      return recordsApi.add({ ...payload, employeeId: employee.id });
    },
    onSuccess: () => onDone(true),
  });

  return (
    <form
      className="space-y-2.5 rounded-lg border border-navy-200 bg-navy-50/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h4 className="text-xs font-bold text-slate-900">{editing ? "Edit training record" : "Add training record"}</h4>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className="label text-xs" htmlFor="emp-rec-doc">Documentation type</label>
          <select id="emp-rec-doc" required className="field min-h-9 h-9 text-xs" value={docType} onChange={(e) => setDocType(e.target.value)}>
            <option value="">Choose…</option>
            {activeDocTypes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label text-xs" htmlFor="emp-rec-cert">Certification type</label>
          <select id="emp-rec-cert" required className="field min-h-9 h-9 text-xs" value={certType} onChange={(e) => setCertType(e.target.value)}>
            <option value="">Choose…</option>
            {certTypes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label text-xs" htmlFor="emp-rec-bld">Location</label>
          <select id="emp-rec-bld" required className="field min-h-9 h-9 text-xs" value={building} onChange={(e) => setBuilding(e.target.value)}>
            <option value="">Choose…</option>
            {activeLocs.map((l) => {
              const g = groupById.get(l.campus_id);
              const showGrp = g && dupCodes.has(l.code.trim().toLowerCase());
              return (
                <option key={l.id} value={l.id}>
                  {l.code}{showGrp ? ` · ${g.name}` : ""}
                </option>
              );
            })}
          </select>
        </div>
        <div>
          <label className="label text-xs" htmlFor="emp-rec-date">Date</label>
          <input id="emp-rec-date" type="date" required max={todayIso} className="field min-h-9 h-9 text-xs" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        {isTest && (
          <>
            <div>
              <label className="label text-xs" htmlFor="emp-rec-res">Result</label>
              <select id="emp-rec-res" className="field min-h-9 h-9 text-xs" value={result} onChange={(e) => setResult(e.target.value)}>
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
              </select>
            </div>
            <div>
              <label className="label text-xs" htmlFor="emp-rec-score">Score (optional)</label>
              <input id="emp-rec-score" type="number" min={0} max={100} step="0.01" className="field min-h-9 h-9 text-xs" value={score} onChange={(e) => setScore(e.target.value)} />
            </div>
          </>
        )}
        <div>
          <label className="label text-xs" htmlFor="emp-rec-proctor">Proctor (optional)</label>
          <input id="emp-rec-proctor" className="field min-h-9 h-9 text-xs" value={proctor} onChange={(e) => setProctor(e.target.value)} />
        </div>
        <div>
          <label className="label text-xs" htmlFor="emp-rec-notes">Notes (optional)</label>
          <input id="emp-rec-notes" className="field min-h-9 h-9 text-xs" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>

      <MachinePicker selected={machines} onChange={setMachines} />

      <div>
        <label className="label text-xs" htmlFor="emp-rec-file">
          {editing?.file_path ? "Replace file (optional, PDF/JPEG/PNG up to 10 MB)" : "File (PDF, JPEG or PNG, up to 10 MB)"}
        </label>
        <input id="emp-rec-file" type="file" accept="application/pdf,image/jpeg,image/png" className="field min-h-9 h-9 pt-1 text-xs" onChange={(e) => pickFile(e.target.files?.[0])} />
        {fileErr && <p role="alert" className="mt-1 text-xs font-semibold text-red-800">{fileErr}</p>}
      </div>

      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary min-h-9 h-9 px-3 text-xs" disabled={save.isPending}>
          {save.isPending ? "Saving…" : editing ? "Save changes" : "Save record"}
        </button>
        <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={() => onDone(false)}>
          Cancel
        </button>
      </div>
      {save.error && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(save.error)}</p>}
    </form>
  );
}

/** A6 #2: Training and certification records with required-test chips for home location. */
export function RecordsSection({
  employee,
  records,
  isLoading,
  error,
  docTypes,
  gateRules,
  certTypes,
  locations,
  locById,
  groupById,
  dupCodes,
  canEdit,
  canOpenFiles,
  todayIso,
  openAddSignal,
  onChanged,
}: Props) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<WrittenTestRow | null>(null);

  useEffect(() => {
    setAdding(false);
    setEditing(null);
  }, [employee.id]);

  useEffect(() => {
    if (openAddSignal > 0 && canEdit && employee.status === "active") {
      setEditing(null);
      setAdding(true);
      setTimeout(() => sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    }
  }, [openAddSignal, canEdit, employee.status]);

  const openFile = useMutation({
    mutationFn: (path: string) => recordsApi.openFile(path),
    onSuccess: (url) => {
      window.open(url, "_blank", "noopener");
    },
  });

  const docById = useMemo(() => new Map(docTypes.map((d) => [d.id, d])), [docTypes]);
  const eqTypesQ = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list });
  const eqById = useMemo(() => new Map((eqTypesQ.data ?? []).map((e) => [e.id, e.name])), [eqTypesQ.data]);
  const certTypeById = useMemo(() => new Map(certTypes.map((c) => [c.id, c])), [certTypes]);

  // Required-test chips for the person's home location (respecting doc_gate_rules overrides)
  const requiredChips = useMemo(() => {
    const ruleByDoc = new Map<string, string>();
    for (const r of gateRules) {
      if (r.building_id === employee.home_building_id) ruleByDoc.set(r.doc_type_id, r.timing);
    }
    const requiredDocs = docTypes.filter((d) => {
      if (!d.active) return false;
      const override = ruleByDoc.get(d.id);
      if (override === "none") return false;
      if (override === "eval" || override === "schedule") return true;
      return d.gates_eval || d.gates_schedule;
    });
    const recs = records ?? [];
    return requiredDocs.map((d) => {
      const hasValid = recs.some((r) => r.doc_type_id === d.id && (d.is_test ? r.passed === true : true));
      return { id: d.id, name: d.name, onFile: hasValid };
    });
  }, [docTypes, gateRules, employee.home_building_id, records]);

  return (
    <section ref={sectionRef} className="space-y-2 border-b border-slate-200 pb-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Training and certification records</h3>
        {canEdit && employee.status === "active" && !adding && !editing && (
          <button type="button" className="btn btn-secondary min-h-8 h-8 px-2.5 text-xs" onClick={() => setAdding(true)}>
            + Add record
          </button>
        )}
      </div>

      {requiredChips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {requiredChips.map((chip) => (
            <span key={chip.id} className={`badge ${chip.onFile ? "badge-ok" : "badge-warn"}`}>
              {chip.name}: {chip.onFile ? "on file" : "missing"}
            </span>
          ))}
        </div>
      )}

      {(adding || editing) && (
        <RecordInlineForm
          employee={employee}
          editing={editing}
          docTypes={docTypes}
          certTypes={certTypes}
          locations={locations}
          groupById={groupById}
          dupCodes={dupCodes}
          todayIso={todayIso}
          onDone={(saved) => {
            setAdding(false);
            setEditing(null);
            if (saved) onChanged();
          }}
        />
      )}

      {isLoading && <p role="status" className="text-xs text-slate-600">Loading…</p>}
      {(error || openFile.error) && (
        <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(error ?? openFile.error)}</p>
      )}

      {!isLoading && !error && (records?.length ?? 0) === 0 && (
        <p className="text-xs text-slate-600">No training records yet.</p>
      )}

      {(records?.length ?? 0) > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs">
          {records!.map((r) => {
            const dt = docById.get(r.doc_type_id);
            const ct = certTypeById.get(r.cert_type_id);
            const loc = formatLocationCode(r.building_id, locById, groupById, dupCodes);
            return (
              <li key={r.id} className="space-y-1 p-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {dt?.is_test && (
                    <span className={`badge ${r.passed ? "badge-ok" : "badge-bad"}`}>
                      {r.passed ? "Pass" : "Fail"}
                      {r.score != null ? ` · ${r.score}` : ""}
                    </span>
                  )}
                  <span className="font-semibold text-slate-900">{dt?.name ?? "Document"}</span>
                  <span className="text-slate-600">{fmtDateShort(r.test_date)}</span>
                  {ct && <span className="text-slate-600">· {ct.name}</span>}
                  <span className="text-slate-600">· {loc}</span>
                  {r.proctor && <span className="text-slate-600">· Proctor: {r.proctor}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-slate-600">
                  {r.file_path && canOpenFiles ? (
                    <button
                      type="button"
                      className="font-semibold text-navy-700 underline hover:text-navy-900"
                      disabled={openFile.isPending}
                      onClick={() => openFile.mutate(r.file_path!)}
                    >
                      Open file
                    </button>
                  ) : r.file_path ? (
                    <span>File on record</span>
                  ) : (
                    <span>No file</span>
                  )}
                  {r.notes && <span>· {r.notes}</span>}
                  {canEdit && (
                    <button
                      type="button"
                      className="ml-auto font-semibold text-navy-700 underline hover:text-navy-900"
                      onClick={() => {
                        setAdding(false);
                        setEditing(r);
                      }}
                    >
                      Edit
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

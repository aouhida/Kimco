import { RemovedFilesPanel } from "./RemovedFilesPanel";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { rosterApi } from "@/data/roster";
import { setupApi } from "@/data/setup";
import { recordsApi, type RecordRow } from "@/data/records";
import { listsApi } from "@/data/lists";
import { MachinePicker } from "@/components/shared/MachinePicker";
import { EidLink } from "@/components/employees/EidLink";

const today = () => new Date().toLocaleDateString("en-CA");
const Err = ({ e }: { e: unknown }) => (e ? <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{plainMessage(e)}</p> : null);

function AddRecord({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const people = useQuery({ queryKey: ["people"], queryFn: rosterApi.people });
  const docs = useQuery({ queryKey: ["doc-types"], queryFn: recordsApi.docTypes });
  const certs = useQuery({ queryKey: ["cert-types"], queryFn: recordsApi.certTypes });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const [q, setQ] = useState(""); const [empId, setEmpId] = useState("");
  const [doc, setDoc] = useState(""); const [cert, setCert] = useState(""); const [building, setBuilding] = useState("");
  const [date, setDate] = useState(today()); const [result, setResult] = useState("pass"); const [score, setScore] = useState("");
  const [proctor, setProctor] = useState(""); const [notes, setNotes] = useState(""); const [file, setFile] = useState<File | null>(null);
  const [machines, setMachines] = useState<string[]>([]);
  const [fileErr, setFileErr] = useState<string | null>(null);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return (people.data ?? []).filter((p) => `${p.first_name} ${p.last_name} ${p.bullhorn_id}`.toLowerCase().includes(t)).slice(0, 8);
  }, [q, people.data]);
  const person = people.data?.find((p) => p.employee_id === empId);
  const docType = docs.data?.find((d) => d.id === doc);
  const isTest = docType?.is_test ?? false;

  const save = useMutation({
    mutationFn: () => recordsApi.add({
      employeeId: empId, eid: person!.bullhorn_id, docType: doc, certType: cert, building, date,
      passed: isTest ? result === "pass" : null, score: isTest && score !== "" ? Number(score) : null, proctor, notes, file, configIds: machines,
    }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["records"] }); onDone(); },
  });

  const pickFile = (f: File | undefined) => {
    setFileErr(null); setFile(null);
    if (!f) return;
    if (!/^(application\/pdf|image\/(jpeg|png))$/.test(f.type)) return setFileErr("Use a PDF, JPEG or PNG file.");
    if (f.size > 10_000_000) return setFileErr("That file is over 10 MB.");
    setFile(f);
  };

  return (
    <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} aria-label="Add a training record">
      <h3 className="text-lg font-bold">Add a record</h3>
      <div>
        <label className="label" htmlFor="r-find">Employee (name or EID)</label>
        {person ? <p className="flex items-center gap-3 font-semibold">{person.first_name} {person.last_name} ({person.bullhorn_id})
          <button type="button" className="btn btn-secondary" onClick={() => { setEmpId(""); setBuilding(""); }}>Change</button></p> : (
          <>
            <input id="r-find" className="field max-w-md" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            <ul className="mt-1 max-w-md">{matches.map((p) => <li key={p.employee_id}>
              <button type="button" className="btn btn-secondary mt-1 w-full justify-start" onClick={() => { setEmpId(p.employee_id); setBuilding(p.home_building_id ?? ""); setQ(""); }}>{p.first_name} {p.last_name} ({p.bullhorn_id}) {p.building ?? ""}</button></li>)}</ul>
          </>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor="r-doc">Documentation type</label>
          <select id="r-doc" required className="field" value={doc} onChange={(e) => setDoc(e.target.value)}><option value="">Choose…</option>{docs.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        <div><label className="label" htmlFor="r-cert">Certification type</label>
          <select id="r-cert" required className="field" value={cert} onChange={(e) => setCert(e.target.value)}><option value="">Choose…</option>{certs.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        <div><label className="label" htmlFor="r-bld">Location</label>
          <select id="r-bld" required className="field" value={building} onChange={(e) => setBuilding(e.target.value)}><option value="">Choose…</option>{locations.data?.filter((l) => l.active).map((l) => <option key={l.id} value={l.id}>{l.code} – {l.city}, {l.state}</option>)}</select></div>
        <div><label className="label" htmlFor="r-date">Date</label><input id="r-date" type="date" required max={today()} className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        {isTest && <>
          <div><label className="label" htmlFor="r-res">Result</label><select id="r-res" className="field" value={result} onChange={(e) => setResult(e.target.value)}><option value="pass">Pass</option><option value="fail">Fail</option></select></div>
          <div><label className="label" htmlFor="r-score">Score (optional)</label><input id="r-score" type="number" min={0} max={100} step="0.01" className="field" value={score} onChange={(e) => setScore(e.target.value)} /></div></>}
        <div><label className="label" htmlFor="r-pro">Proctor (optional)</label><input id="r-pro" className="field" value={proctor} onChange={(e) => setProctor(e.target.value)} /></div>
      </div>
      <MachinePicker selected={machines} onChange={setMachines} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="r-notes">Notes (optional)</label><input id="r-notes" className="field" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <div><label className="label" htmlFor="r-file">File (PDF, JPEG or PNG, up to 10 MB)</label><input id="r-file" type="file" accept="application/pdf,image/jpeg,image/png" className="field pt-2" onChange={(e) => pickFile(e.target.files?.[0])} />
          {fileErr && <p role="alert" className="mt-1 text-sm font-semibold text-red-800">{fileErr}</p>}</div>
      </div>
      <div className="flex gap-2"><button className="btn btn-primary" disabled={save.isPending || !person}>Save record</button><button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button></div>
      <Err e={save.error} />
    </form>
  );
}

function RemoveFile({ rec, onDone }: { rec: RecordRow; onDone: () => void }) {
  const qc = useQueryClient();
  const reasons = useQuery({ queryKey: ["file-reasons"], queryFn: recordsApi.removeReasons });
  const [id, setId] = useState(""); const [text, setText] = useState("");
  const r = reasons.data?.find((x) => x.id === id);
  const go = useMutation({
    mutationFn: () => recordsApi.removeFile(rec, r!.needs_text ? `${r!.label}: ${text.trim()}` : r!.label),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["records"] }); onDone(); },
  });
  return (
    <form className="card space-y-3 border-amber-400" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
      <p className="font-bold">Remove the file from {rec.first_name} {rec.last_name}'s {rec.doc_type} record</p>
      <p className="text-sm">The file is hidden now and held for 30 days. An Admin can restore it during that time.</p>
      <div className="max-w-md"><label className="label" htmlFor="rm-r">Reason</label>
        <select id="rm-r" required className="field" value={id} onChange={(e) => setId(e.target.value)}><option value="">Choose…</option>{reasons.data?.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      {r?.needs_text && <div className="max-w-md"><label className="label" htmlFor="rm-t">Details</label><input id="rm-t" required className="field" value={text} onChange={(e) => setText(e.target.value)} /></div>}
      <div className="flex gap-2"><button className="btn btn-danger" disabled={go.isPending}>Remove file</button><button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button></div>
      <Err e={go.error ?? reasons.error} />
    </form>
  );
}

export function RecordsPage() {
  const { can, role } = useAuth();
  const records = useQuery({ queryKey: ["records"], queryFn: recordsApi.list });
  const eqTypes = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list });
  const machineName = (id: string) => eqTypes.data?.find((t) => t.id === id)?.name;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<RecordRow | null>(null);
  const [q, setQ] = useState(""); const [type, setType] = useState("");
  const open = useMutation({ mutationFn: (p: string) => recordsApi.openFile(p), onSuccess: (url) => { window.open(url, "_blank", "noopener"); } });

  const rows = (records.data ?? []).filter((r) => (!type || r.doc_type === type) && (!q.trim() || `${r.first_name} ${r.last_name} ${r.bullhorn_id}`.toLowerCase().includes(q.trim().toLowerCase())));
  const types = [...new Set((records.data ?? []).map((r) => r.doc_type))].sort();

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-slate-700">Written tests and other required documents. Files are private and open for one minute at a time.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="rs-q">Search</label><input id="rs-q" className="field w-64" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or EID" /></div>
        <div><label className="label" htmlFor="rs-t">Type</label><select id="rs-t" className="field" value={type} onChange={(e) => setType(e.target.value)}><option value="">All</option>{types.map((t) => <option key={t}>{t}</option>)}</select></div>
        {can("tests") === 2 && !adding && <button className="btn btn-primary" onClick={() => setAdding(true)}>Add a record</button>}
      </div>
      {adding && <AddRecord onDone={() => setAdding(false)} />}
      {removing && <RemoveFile rec={removing} onDone={() => setRemoving(null)} />}
      <Err e={records.error ?? open.error} />
      <p className="text-sm text-slate-700">{rows.length} record{rows.length === 1 ? "" : "s"}</p>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><caption className="sr-only">Training records</caption>
        <thead className="bg-slate-100"><tr><th className="p-3">Date</th><th className="p-3">Person</th><th className="p-3">Type</th><th className="p-3">Machines</th><th className="p-3">Result</th><th className="p-3">Location</th><th className="p-3">File</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className="border-t border-slate-200">
            <td className="p-3 whitespace-nowrap">{r.record_date}</td>
            <td className="p-3 font-semibold">{r.first_name} {r.last_name} <span className="font-normal text-slate-600">(<EidLink employeeId={r.employee_id} eid={r.bullhorn_id} />)</span></td>
            <td className="p-3">{r.doc_type}<span className="block text-slate-600">{r.cert_type}</span></td>
            <td className="p-3">{(r.config_ids ?? []).map(machineName).filter(Boolean).join(", ") || "—"}</td>
            <td className="p-3">{r.is_test ? <span className={`badge ${r.passed ? "badge-ok" : "badge-bad"}`}>{r.passed ? "Pass" : "Fail"}{r.score != null ? ` ${r.score}` : ""}</span> : <span className="badge badge-off">On record</span>}</td>
            <td className="p-3">{r.building}<span className="block text-slate-600">{r.client}</span></td>
            <td className="p-3 space-x-2">
              {r.file_path && <button className="btn btn-secondary" onClick={() => open.mutate(r.file_path!)} aria-label={`Open file for ${r.first_name} ${r.last_name}`}>Open</button>}
              {r.file_path && role === "admin" && <button className="btn btn-secondary" onClick={() => setRemoving(r)} aria-label={`Remove file for ${r.first_name} ${r.last_name}`}>Remove</button>}
              {!r.file_path && r.file_removed_at && <span className="badge badge-warn">File removed</span>}
              {!r.file_path && !r.file_removed_at && r.scan_status && <span className={`badge ${r.scan_status === "Overdue" ? "badge-bad" : "badge-warn"}`}>Scan {r.scan_status.toLowerCase()}</span>}
              {!r.file_path && !r.file_removed_at && !r.scan_status && <span className="text-slate-600">No file</span>}
            </td></tr>))}</tbody></table></div>
      {role === "admin" && <RemovedFilesPanel />}
    </div>
  );
}

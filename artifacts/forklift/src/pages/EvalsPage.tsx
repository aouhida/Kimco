import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { appointmentsApi, type Appt } from "@/data/appointments";
import { recordsApi } from "@/data/records";
import { evalsApi, equipLabel } from "@/data/evals";
import { EidLink } from "@/components/employees/EidLink";
import { STATUS, fmtTime } from "./ApptPanel";

const today = () => new Date().toLocaleDateString("en-CA");
type Choice = "pass" | "fail" | "";

function RecordEval({ a, onDone }: { a: Appt; onDone: () => void }) {
  const qc = useQueryClient();
  const equipment = useQuery({ queryKey: ["equipment", a.building_id], queryFn: () => appointmentsApi.equipment(a.building_id) });
  const certs = useQuery({ queryKey: ["cert-types"], queryFn: recordsApi.certTypes });
  const opts = useQuery({ queryKey: ["eval-options"], queryFn: evalsApi.options });
  const [choice, setChoice] = useState<Record<string, Choice>>({});
  const [cert, setCert] = useState(""); const [notes, setNotes] = useState("");
  const [reason, setReason] = useState(""); const [password, setPassword] = useState(""); const [overriding, setOverriding] = useState(false);

  const items = Object.entries(choice).filter(([, v]) => v).map(([config_id, v]) => ({ config_id, passed: v === "pass" }));
  const base = { employee: a.employee_id, building: a.building_id, evaluator: a.evaluator_id, date: a.appt_date, items, notes, certType: cert, appt: a.id };
  const done = () => { void qc.invalidateQueries({ queryKey: ["appts"] }); void qc.invalidateQueries({ queryKey: ["people"] }); void qc.invalidateQueries({ queryKey: ["certs", a.employee_id] }); onDone(); };
  const save = useMutation({ mutationFn: () => evalsApi.save(base), onSuccess: done });
  const override = useMutation({ mutationFn: () => evalsApi.override({ ...base, reason, password }), onSuccess: done });

  return (
    <form className="mt-3 space-y-3 border-t border-slate-200 pt-3" onSubmit={(e) => { e.preventDefault(); if (overriding) override.mutate(); else save.mutate(); }}>
      <div className="max-w-sm"><label className="label" htmlFor={`rc-${a.id}`}>Certification type</label>
        <select id={`rc-${a.id}`} required className="field" value={cert} onChange={(e) => setCert(e.target.value)}><option value="">Choose…</option>{certs.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <fieldset><legend className="label">Result for each machine (leave "Not tested" if skipped)</legend>
        {equipment.data?.length === 0 && <p className="text-sm">No equipment is set up at this location.</p>}
        <ul className="space-y-1">{equipment.data?.map((e) => (
          <li key={e.config_id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-64 flex-1 text-sm">{equipLabel(e)}</span>
            <select aria-label={`Result for ${equipLabel(e)}`} className="field w-40" value={choice[e.config_id] ?? ""} onChange={(x) => setChoice((c) => ({ ...c, [e.config_id]: x.target.value as Choice }))}>
              <option value="">Not tested</option><option value="pass">Pass</option><option value="fail">Fail</option></select></li>))}</ul></fieldset>
      <div><label className="label" htmlFor={`rn-${a.id}`}>Notes (optional)</label><input id={`rn-${a.id}`} className="field" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      {overriding && (
        <div className="space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-3">
          <p className="text-sm font-semibold">Override: save without the required test. An Admin must approve it before any certification becomes active.</p>
          <div><label className="label" htmlFor={`ro-${a.id}`}>Why is this needed? (10 to 300 characters)</label><input id={`ro-${a.id}`} required minLength={10} maxLength={300} className="field" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <div className="max-w-xs"><label className="label" htmlFor={`rp-${a.id}`}>Your password</label><input id={`rp-${a.id}`} type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        </div>)}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={items.length === 0 || !cert || save.isPending || override.isPending}>{overriding ? "Save with override" : "Save results"}</button>
        {!overriding && save.error && opts.data?.override_enabled && <button type="button" className="btn btn-secondary" onClick={() => setOverriding(true)}>Request an override</button>}
        <button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button>
      </div>
      {(save.error || override.error) && <p role="alert" className="font-semibold text-red-800">{plainMessage(override.error ?? save.error)}</p>}
    </form>
  );
}

export function EvalsPage() {
  const [params, setParams] = useSearchParams();
  const [date, setDate] = useState(() => params.get("date") ?? today());
  const [open, setOpen] = useState<string | null>(() => params.get("appt"));
  const filterEmployeeId = params.get("employee");
  const list = useQuery({ queryKey: ["appts", date, date], queryFn: () => appointmentsApi.range(date, date) });
  const rows = (list.data ?? []).filter(
    (a) => ["accepted", "requested", "proposed"].includes(a.status) && (!filterEmployeeId || a.employee_id === filterEmployeeId)
  );
  const finished = (list.data ?? []).filter((a) => a.status === "completed");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="ev-d">Day</label><input id="ev-d" type="date" max={today()} className="field" value={date} onChange={(e) => { setDate(e.target.value); setOpen(null); }} /></div>
        <p className="pb-2 text-sm text-slate-700">Record results for evals that are on or before today.</p>
        {filterEmployeeId && (
          <button type="button" className="btn btn-secondary ml-auto" onClick={() => setParams({})}>
            Show all people
          </button>
        )}
      </div>
      {list.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(list.error)}</p>}
      {rows.length === 0 && !list.isLoading && <p className="text-slate-700">Nothing waiting for results on this day.</p>}
      <ul className="space-y-3">{rows.map((a) => (
        <li key={a.id} className="card">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-bold">{fmtTime(a.appt_time)}</span><span className="font-semibold">{a.first_name} {a.last_name} (<EidLink employeeId={a.employee_id} eid={a.bullhorn_id} />)</span><span>{a.building}</span>
            <span className={`badge ${STATUS[a.status]![1]}`}>{STATUS[a.status]![0]}</span>
            {a.cert_type && <span className="text-sm text-slate-700">{a.cert_type}</span>}
            <button className="btn btn-primary ml-auto" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? "Hide" : "Record results"}</button>
          </div>
          {(a.due_at_visit?.length ?? 0) > 0 && <p className="mt-1 text-sm font-semibold text-amber-900">Needed first: {a.due_at_visit!.join(", ")}</p>}
          {open === a.id && <RecordEval a={a} onDone={() => setOpen(null)} />}
        </li>))}</ul>
      {finished.length > 0 && <p className="text-sm text-slate-700">{finished.length} completed on this day.</p>}
    </div>
  );
}

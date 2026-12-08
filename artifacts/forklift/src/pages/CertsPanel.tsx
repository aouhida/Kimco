import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { setupApi } from "@/data/setup";
import { appointmentsApi } from "@/data/appointments";
import { evalsApi, equipLabel, type EvalRow } from "@/data/evals";

const CERT_BADGE: Record<string, string> = { Active: "badge-ok", Expiring: "badge-warn", Expired: "badge-bad", Void: "badge-bad", Superseded: "badge-off", "Pending approval": "badge-warn" };

function Correct({ e, employee, onDone }: { e: EvalRow; employee: string; onDone: () => void }) {
  const qc = useQueryClient();
  const evaluators = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators });
  const [passed, setPassed] = useState(e.passed); const [date, setDate] = useState(e.eval_date); const [evaluator, setEvaluator] = useState(e.evaluator_id); const [reason, setReason] = useState("");
  const go = useMutation({
    mutationFn: () => evalsApi.correct({ evalId: e.id, building: e.building_id, config: e.config_id, evaluator, date, passed, reason }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["evals", employee] }); void qc.invalidateQueries({ queryKey: ["certs", employee] }); void qc.invalidateQueries({ queryKey: ["people"] }); onDone(); },
  });
  return (
    <form className="mt-2 grid gap-3 rounded-lg border border-amber-400 bg-amber-50 p-3 sm:grid-cols-4" onSubmit={(ev) => { ev.preventDefault(); go.mutate(); }}>
      <div><label className="label" htmlFor={`c-r-${e.id}`}>Result</label><select id={`c-r-${e.id}`} className="field" value={passed ? "pass" : "fail"} onChange={(x) => setPassed(x.target.value === "pass")}><option value="pass">Pass</option><option value="fail">Fail</option></select></div>
      <div><label className="label" htmlFor={`c-d-${e.id}`}>Eval date</label><input id={`c-d-${e.id}`} type="date" required className="field" value={date} onChange={(x) => setDate(x.target.value)} /></div>
      <div><label className="label" htmlFor={`c-e-${e.id}`}>Certifier</label><select id={`c-e-${e.id}`} className="field" value={evaluator} onChange={(x) => setEvaluator(x.target.value)}>{evaluators.data?.map((v) => <option key={v.id} value={v.id}>{v.full_name}</option>)}</select></div>
      <div><label className="label" htmlFor={`c-w-${e.id}`}>Reason (5+ characters)</label><input id={`c-w-${e.id}`} required minLength={5} className="field" value={reason} onChange={(x) => setReason(x.target.value)} /></div>
      <div className="flex gap-2 sm:col-span-4"><button className="btn btn-primary" disabled={go.isPending}>Save correction</button><button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button></div>
      {go.error && <p role="alert" className="text-sm font-semibold text-red-800 sm:col-span-4">{plainMessage(go.error)}</p>}
    </form>
  );
}

export function CertsPanel({ employee }: { employee: string }) {
  const { can } = useAuth();
  const certs = useQuery({ queryKey: ["certs", employee], queryFn: () => evalsApi.certsFor(employee) });
  const evals = useQuery({ queryKey: ["evals", employee], queryFn: () => evalsApi.forPerson(employee) });
  const equipment = useQuery({ queryKey: ["equipment-all"], queryFn: evalsApi.equipment });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const evaluators = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators });
  const [history, setHistory] = useState(false);
  const [fixing, setFixing] = useState<string | null>(null);
  const eq = (id: string) => { const e = equipment.data?.find((x) => x.config_id === id); return e ? equipLabel(e) : "Equipment"; };
  const rows = (certs.data ?? []).filter((c) => history || ["Active", "Expiring", "Expired", "Pending approval"].includes(c.status));
  const err = certs.error ?? evals.error;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3"><h3 className="font-bold">Certifications</h3>
        <label className="ml-auto flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={history} onChange={(e) => setHistory(e.target.checked)} />Show replaced and void</label></div>
      {err && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(err)}</p>}
      {rows.length === 0 && !certs.isLoading && <p className="text-sm text-slate-700">No certifications to show.</p>}
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">{rows.map((c) => (
        <li key={c.certification_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
          <span className="font-semibold">{equipLabel(c)}</span><span>{c.cert_building}</span>
          <span className={`badge ${CERT_BADGE[c.status] ?? "badge-off"}`}>{c.status}</span>
          <span className="text-slate-700">{c.issued_on} → {c.expires_on}{c.status === "Active" || c.status === "Expiring" ? ` (${c.days_left} days)` : ""} · {c.evaluator}</span>
          {c.void_reason && <span className="text-slate-700">{c.void_reason}</span>}</li>))}</ul>

      <h3 className="font-bold">Eval history</h3>
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
        {evals.data?.length === 0 && <li className="p-3 text-sm text-slate-700">No evals yet.</li>}
        {evals.data?.map((e) => (
          <li key={e.id} className="p-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold">{e.eval_date}</span><span>{eq(e.config_id)}</span>
              <span>{locations.data?.find((l) => l.id === e.building_id)?.code}</span>
              <span className={`badge ${e.passed ? "badge-ok" : "badge-bad"}`}>{e.passed ? "Pass" : "Fail"}</span>
              <span className="text-slate-700">{evaluators.data?.find((v) => v.id === e.evaluator_id)?.full_name}</span>
              {e.replaced_by && <span className="badge badge-off">Corrected</span>}
              {e.corrects && <span className="badge badge-warn">Correction</span>}
              {can("eval_correct") >= 1 && !e.replaced_by && <button className="btn btn-secondary ml-auto" onClick={() => setFixing(fixing === e.id ? null : e.id)}>Correct</button>}
            </div>
            {e.correction_reason && <p className="text-slate-700">Reason: {e.correction_reason}</p>}
            {fixing === e.id && <Correct e={e} employee={employee} onDone={() => setFixing(null)} />}
          </li>))}
      </ul>
    </div>
  );
}

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { evalsApi, type OverrideRow } from "@/data/evals";

function Row({ o }: { o: OverrideRow }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const go = useMutation({ mutationFn: (approve: boolean) => evalsApi.reviewOverride(o.id, approve, note.trim() || undefined), onSuccess: () => void qc.invalidateQueries({ queryKey: ["overrides"] }) });
  const badge = o.status === "approved" ? "badge-ok" : o.status === "rejected" ? "badge-bad" : "badge-warn";
  return (
    <li className="card space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-bold">{o.first_name} {o.last_name} ({o.bullhorn_id})</span><span>{o.building} · {o.campus}</span><span className={`badge ${badge}`}>{o.status}</span><span className="text-sm text-slate-700">eval {o.eval_date}</span></div>
      <p className="text-sm"><b>Missing:</b> {o.missing.join(", ") || "—"} · <b>Machines:</b> {o.equipment ?? "—"}</p>
      <p className="text-sm"><b>Reason:</b> {o.reason} <span className="text-slate-700">(asked by {o.requested_by_name ?? "unknown"}, Certifier {o.evaluator ?? "—"})</span></p>
      {o.status !== "pending" && <p className="text-sm text-slate-700">Reviewed by {o.reviewed_by_name ?? "—"}{o.review_note ? `: ${o.review_note}` : ""}</p>}
      {o.status === "pending" && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1"><label className="label" htmlFor={`on-${o.id}`}>Note (required to reject)</label><input id={`on-${o.id}`} className="field" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button className="btn btn-primary" disabled={go.isPending} onClick={() => go.mutate(true)}>Approve</button>
          <button className="btn btn-danger" disabled={go.isPending} onClick={() => go.mutate(false)}>Reject</button>
        </div>)}
      {go.error && <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(go.error)}</p>}
    </li>);
}

export function OverridesPage() {
  const list = useQuery({ queryKey: ["overrides"], queryFn: evalsApi.overrides });
  const pending = (list.data ?? []).filter((o) => o.status === "pending");
  const closed = (list.data ?? []).filter((o) => o.status !== "pending");
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-slate-700">An override lets a Certifier save evals before a required test is on file. Passed machines stay "Pending approval" until you approve.</p>
      {list.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(list.error)}</p>}
      <h2 className="font-bold">Waiting for you ({pending.length})</h2>
      {pending.length === 0 && <p className="text-slate-600">Nothing waiting.</p>}
      <ul className="space-y-3">{pending.map((o) => <Row key={o.id} o={o} />)}</ul>
      {closed.length > 0 && <><h2 className="font-bold">Decided</h2><ul className="space-y-3">{closed.map((o) => <Row key={o.id} o={o} />)}</ul></>}
    </div>
  );
}

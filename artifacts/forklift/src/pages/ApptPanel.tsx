import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { appointmentsApi, type Appt } from "@/data/appointments";

export const STATUS: Record<string, [string, string]> = {
  requested: ["Requested", "badge-warn"], accepted: ["Accepted", "badge-ok"], declined: ["Declined", "badge-bad"], proposed: ["New time proposed", "badge-warn"],
  completed: ["Completed", "badge-ok"], canceled: ["Canceled", "badge-off"], no_show: ["No-show", "badge-bad"],
};
export const fmtTime = (t: string) => { const [h, m] = t.split(":").map(Number); return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h! >= 12 ? "PM" : "AM"}`; };
const Err = ({ e }: { e: unknown }) => (e ? <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{plainMessage(e)}</p> : null);

function Reasons({ list, label, onSubmit, busy, extra }: { list: string; label: string; onSubmit: (reason: string) => void; busy: boolean; extra?: React.ReactNode }) {
  const reasons = useQuery({ queryKey: ["reasons", list], queryFn: () => appointmentsApi.reasons(list) });
  const [id, setId] = useState(""); const [text, setText] = useState("");
  const r = reasons.data?.find((x) => x.id === id);
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); onSubmit(r ? (r.needs_text ? `${r.label}: ${text.trim()}` : r.label) : ""); }}>
      {extra}
      <div className="max-w-sm"><label className="label">Reason{list === "propose" ? " (optional)" : ""}
        <select required={list !== "propose"} className="field mt-1 font-normal" value={id} onChange={(e) => setId(e.target.value)}><option value="">Choose…</option>{reasons.data?.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label></div>
      {r?.needs_text && <div className="max-w-sm"><label className="label">Details<input required className="field mt-1 font-normal" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} /></label></div>}
      <button className="btn btn-primary" disabled={busy}>{label}</button>
    </form>
  );
}

export function ApptPanel({ a, onClose }: { a: Appt; onClose: () => void }) {
  const { role, can, profile } = useAuth();
  const qc = useQueryClient();
  const [mode, setMode] = useState<null | "decline" | "propose" | "cancel" | "reschedule">(null);
  const [rDate, setRDate] = useState(a.appt_date); const [rTime, setRTime] = useState(a.appt_time.slice(0, 5)); const [rDur, setRDur] = useState(a.duration_min); const [rEval, setREval] = useState(a.evaluator_id);
  const evals = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators, enabled: mode === "reschedule" });
  const [pDate, setPDate] = useState(a.appt_date); const [pTime, setPTime] = useState(a.appt_time.slice(0, 5));
  const [body, setBody] = useState("");
  const msgs = useQuery({ queryKey: ["appt-msgs", a.id], queryFn: () => appointmentsApi.messages(a.id) });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["appts"] }); void qc.invalidateQueries({ queryKey: ["appt-one"] }); void qc.invalidateQueries({ queryKey: ["notices"] }); setMode(null); };

  const isEval = role === "admin" || (!!profile?.id && a.evaluator_user_id === profile.id);
  const isStaff = role === "admin" || (role !== "evaluator" && can("schedule") >= 1);
  const open = !["completed", "canceled", "no_show"].includes(a.status);
  const grouped = !!a.group_id;
  const act = useMutation({
    mutationFn: async (v: { action: string; note?: string }) => {
      const d = v.action === "propose" ? pDate : undefined, t = v.action === "propose" ? pTime : undefined;
      if (grouped) await appointmentsApi.respondGroup(a.group_id!, v.action, v.note, d, t);
      else await appointmentsApi.respond(a.id, v.action, v.note, d, t);
    },
    onSuccess: refresh,
  });
  const cancel = useMutation({ mutationFn: (reason: string) => appointmentsApi.cancel(a.id, reason), onSuccess: refresh });
  const move = useMutation({ mutationFn: async () => { if (grouped) await appointmentsApi.rescheduleGroup({ group: a.group_id!, evaluator: rEval, date: rDate, time: rTime, duration: rDur }); else await appointmentsApi.reschedule({ id: a.id, employee: a.employee_id, building: a.building_id, evaluator: rEval, date: rDate, time: rTime, duration: rDur, notes: a.notes ?? "", certType: null }); }, onSuccess: refresh });
  const post = useMutation({ mutationFn: () => appointmentsApi.post(a.id, body.trim()), onSuccess: () => { setBody(""); void msgs.refetch(); } });
  const [s, c] = STATUS[a.status] ?? [a.status, "badge-off"];

  return (
    <section className="card space-y-3" aria-label="Appointment details">
      <div className="flex items-start justify-between gap-3">
        <div><h3 className="text-lg font-bold">{a.first_name} {a.last_name} <span className="font-normal text-slate-600">({a.bullhorn_id})</span></h3>
          <p>{a.appt_date} · {fmtTime(a.appt_time)} · {a.duration_min} min · {a.building} ({a.campus})</p>
          <p className="text-sm text-slate-700">Certifier: {a.evaluator}{a.cert_type ? ` · ${a.cert_type}` : ""}{a.requested_by_name ? ` · requested by ${a.requested_by_name}` : ""}</p></div>
        <button className="btn btn-secondary" onClick={onClose}>Close</button>
      </div>
      <p><span className={`badge ${c}`}>{s}</span>{grouped && <span className="badge badge-off ml-1">Group eval</span>}
        {a.status === "proposed" && a.proposed_date && a.proposed_time && <span className="ml-2 font-semibold">Proposed: {a.proposed_date} {fmtTime(a.proposed_time)}</span>}</p>
      {a.status_note && <p className="text-sm">Note: {a.status_note}</p>}
      {a.notes && <p className="text-sm">Appointment note: {a.notes}</p>}
      {open && (a.due_at_visit?.length ?? 0) > 0 && <p className="rounded bg-amber-50 p-2 text-sm font-semibold text-amber-900">Needed by the eval date: {a.due_at_visit!.join(", ")}</p>}

      {open && (
        <div className="flex flex-wrap gap-2">
          {a.status === "requested" && isEval && <button className="btn btn-primary" disabled={act.isPending} onClick={() => act.mutate({ action: "accept" })}>Accept{grouped ? " all" : ""}</button>}
          {a.status === "proposed" && isStaff && <button className="btn btn-primary" disabled={act.isPending} onClick={() => act.mutate({ action: "accept" })}>Accept proposed time</button>}
          {isEval && ["requested", "accepted", "proposed"].includes(a.status) && <>
            <button className="btn btn-secondary" onClick={() => setMode("decline")}>Decline</button>
            <button className="btn btn-secondary" onClick={() => setMode("propose")}>Propose new time</button></>}
          {isStaff && <button className="btn btn-secondary" onClick={() => setMode("reschedule")}>Reschedule{grouped ? " group" : ""}</button>}
          {isStaff && !grouped && <button className="btn btn-secondary" onClick={() => setMode("cancel")}>Cancel eval</button>}
        </div>)}
      {mode === "decline" && <Reasons list="decline" label="Decline" busy={act.isPending} onSubmit={(r) => act.mutate({ action: "decline", note: r })} />}
      {mode === "propose" && <Reasons list="propose" label="Propose this time" busy={act.isPending} onSubmit={(r) => act.mutate({ action: "propose", note: r || undefined })}
        extra={<div className="flex gap-2"><div><label className="label" htmlFor="pp-d">New date</label><input id="pp-d" type="date" required className="field" value={pDate} onChange={(e) => setPDate(e.target.value)} /></div>
          <div><label className="label" htmlFor="pp-t">New time</label><input id="pp-t" type="time" required className="field" value={pTime} onChange={(e) => setPTime(e.target.value)} /></div></div>} />}
      {mode === "cancel" && <Reasons list="cancel" label="Cancel this eval" busy={cancel.isPending} onSubmit={(r) => cancel.mutate(r)} />}
      {mode === "reschedule" && <form className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3" onSubmit={(e) => { e.preventDefault(); move.mutate(); }}>
        <div><label className="label" htmlFor="rs-d">Date</label><input id="rs-d" type="date" required className="field" value={rDate} onChange={(e) => setRDate(e.target.value)} /></div>
        <div><label className="label" htmlFor="rs-tm">Time</label><input id="rs-tm" type="time" required className="field" value={rTime} onChange={(e) => setRTime(e.target.value)} /></div>
        <div><label className="label" htmlFor="rs-du">Minutes</label><input id="rs-du" type="number" min={15} max={480} step={15} className="field w-24" value={rDur} onChange={(e) => setRDur(Number(e.target.value))} /></div>
        <div><label className="label" htmlFor="rs-ev">Certifier</label><select id="rs-ev" className="field" value={rEval} onChange={(e) => setREval(e.target.value)}>{evals.data?.map((v) => <option key={v.id} value={v.id}>{v.full_name}</option>)}</select></div>
        <button className="btn btn-primary" disabled={move.isPending}>Save new time</button>
      </form>}
      <Err e={act.error ?? cancel.error ?? move.error} />

      <div className="border-t border-slate-200 pt-3">
        <h4 className="font-bold">Messages</h4>
        {msgs.data?.length === 0 && <p className="text-sm text-slate-600">No messages yet.</p>}
        <ul className="space-y-1">{msgs.data?.map((m) => <li key={m.id} className="text-sm"><span className="font-semibold">{m.user_name ?? "Someone"}</span> <span className="text-slate-600">{new Date(m.created_at).toLocaleString()}</span><br />{m.body}</li>)}</ul>
        {can("messages") >= 1 || role === "admin" ? (
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) post.mutate(); }}>
            <label className="sr-only" htmlFor="m-body">Message</label><input id="m-body" className="field" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
            <button className="btn btn-primary" disabled={post.isPending}>Send</button></form>) : null}
        <Err e={post.error} />
      </div>
    </section>
  );
}

export function useAppt(id: string | null) {
  return useQuery({ queryKey: ["appt-one", id], queryFn: async () => (await appointmentsApi.one(id!))[0] ?? null, enabled: !!id });
}

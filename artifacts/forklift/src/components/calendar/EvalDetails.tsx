import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IconClipboardList } from "@tabler/icons-react";
import { useAuth } from "@/auth/AuthProvider";
import {
  OPEN_STATUSES, STATUS_META, fmtTime12, parseIsoDate, runEvalState,
  type CalAppt,
} from "@/calendar/calendarLogic";
import { appointmentsApi } from "@/data/appointments";
import { evalsApi, equipLabel } from "@/data/evals";
import { setupApi } from "@/data/setup";
import { InstructorRosterModal } from "./InstructorRosterModal";

interface Props {
  appt: CalAppt;
  conflicts?: string[];
  onClose: () => void;
  onSelectAppt?: (id: string) => void;
  onEditAppt?: (appt: CalAppt) => void;
  onRosterOpenChange?: (open: boolean) => void;
}

const rawErr = (e: unknown): string => {
  if (!e) return "";
  if (typeof e === "object" && "message" in e && typeof (e as { message?: unknown }).message === "string") {
    return (e as { message: string }).message;
  }
  return String(e);
};

function ReasonPicker({
  list, required, value, details, onChange, onDetails,
}: { list: string; required: boolean; value: string; details: string; onChange: (id: string) => void; onDetails: (t: string) => void }) {
  const q = useQuery({ queryKey: ["reasons", list], queryFn: () => appointmentsApi.reasons(list) });
  const chosen = q.data?.find((x) => x.id === value);
  return (
    <div className="space-y-2">
      <div>
        <label className="label">Reason{required ? "" : " (optional)"}</label>
        <select required={required} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {q.data?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </div>
      {chosen?.needs_text && (
        <div>
          <label className="label">Details</label>
          <input required className="field" maxLength={200} value={details} onChange={(e) => onDetails(e.target.value)} />
        </div>
      )}
    </div>
  );
}

export function EvalDetails({ appt, conflicts = [], onClose, onSelectAppt, onEditAppt, onRosterOpenChange }: Props) {
  const { role, can, profile } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();

  const [mode, setMode] = useState<null | "propose" | "decline" | "cancel" | "reschedule-group">(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [reasonId, setReasonId] = useState("");
  const [reasonText, setReasonText] = useState("");
  const [pDate, setPDate] = useState(appt.appt_date);
  const [pTime, setPTime] = useState(appt.appt_time.slice(0, 5));
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [acceptRest, setAcceptRest] = useState(false);
  const [cancelArmed, setCancelArmed] = useState(false);
  const [gDate, setGDate] = useState(appt.appt_date);
  const [gTime, setGTime] = useState(appt.appt_time.slice(0, 5));
  const [gDur, setGDur] = useState(appt.duration_min);
  const [gEval, setGEval] = useState(appt.evaluator_id);
  const [msgBody, setMsgBody] = useState("");

  useEffect(() => {
    setMode(null); setReasonId(""); setReasonText(""); setCancelArmed(false);
    setPDate(appt.appt_date); setPTime(appt.appt_time.slice(0, 5));
    setGDate(appt.appt_date); setGTime(appt.appt_time.slice(0, 5)); setGDur(appt.duration_min); setGEval(appt.evaluator_id);
  }, [appt.id, appt.appt_date, appt.appt_time, appt.duration_min, appt.evaluator_id]);

  useEffect(() => {
    onRosterOpenChange?.(rosterOpen);
    return () => {
      if (rosterOpen) onRosterOpenChange?.(false);
    };
  }, [rosterOpen, onRosterOpenChange]);

  const groupMembers = useQuery({
    queryKey: ["appt-group", appt.group_id],
    queryFn: () => appointmentsApi.byGroup(appt.group_id!),
    enabled: !!appt.group_id,
  });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locations = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const equipAll = useQuery({ queryKey: ["equipment-all"], queryFn: evalsApi.equipment });
  const evaluators = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators, enabled: mode === "reschedule-group" });
  const msgs = useQuery({ queryKey: ["appt-msgs", appt.id], queryFn: () => appointmentsApi.messages(appt.id) });
  const declineReasons = useQuery({ queryKey: ["reasons", "decline"], queryFn: () => appointmentsApi.reasons("decline"), enabled: mode === "decline" });
  const proposeReasons = useQuery({ queryKey: ["reasons", "propose"], queryFn: () => appointmentsApi.reasons("propose"), enabled: mode === "propose" });
  const cancelReasons = useQuery({ queryKey: ["reasons", "cancel"], queryFn: () => appointmentsApi.reasons("cancel"), enabled: mode === "cancel" });

  const members = appt.group_id ? (groupMembers.data ?? [appt]) : [appt];
  const openMembers = members.filter((m) => OPEN_STATUSES.has(m.status));
  const isGroup = !!appt.group_id && members.length > 1;

  useEffect(() => {
    setPickedIds(openMembers.map((m) => m.id));
  }, [appt.id, openMembers.length]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["cal-appts"] });
    void qc.invalidateQueries({ queryKey: ["cal-needs-answer"] });
    void qc.invalidateQueries({ queryKey: ["appt-group", appt.group_id] });
    void qc.invalidateQueries({ queryKey: ["appt-one", appt.id] });
    void qc.invalidateQueries({ queryKey: ["notices"] });
    setMode(null); setReasonId(""); setReasonText(""); setCancelArmed(false);
  };

  const formatReason = (list: { id: string; label: string; needs_text: boolean }[] | undefined) => {
    const r = list?.find((x) => x.id === reasonId);
    if (!r) return undefined;
    return r.needs_text ? `${r.label}: ${reasonText.trim()}` : r.label;
  };

  const acceptMut = useMutation({
    mutationFn: async () => {
      if (isGroup) await appointmentsApi.respondGroup(appt.group_id!, "accept");
      else await appointmentsApi.respond(appt.id, "accept");
    },
    onSuccess: refresh,
  });

  const actionMut = useMutation({
    mutationFn: async (action: "propose" | "decline") => {
      const note = formatReason(action === "decline" ? declineReasons.data : proposeReasons.data);
      const d = action === "propose" ? pDate : undefined;
      const t = action === "propose" ? pTime : undefined;
      if (isGroup) {
        if (pickedIds.length < openMembers.length) {
          await appointmentsApi.respondGroupSome(appt.group_id!, pickedIds, action, note, d, t, acceptRest);
        } else {
          await appointmentsApi.respondGroup(appt.group_id!, action, note, d, t);
        }
      } else {
        await appointmentsApi.respond(appt.id, action, note, d, t);
      }
    },
    onSuccess: refresh,
  });

  const cancelMut = useMutation({
    mutationFn: async () => {
      const note = formatReason(cancelReasons.data) ?? "";
      await appointmentsApi.cancel(appt.id, note);
    },
    onSuccess: refresh,
  });

  const moveGroupMut = useMutation({
    mutationFn: () => appointmentsApi.rescheduleGroup({ group: appt.group_id!, evaluator: gEval, date: gDate, time: gTime, duration: gDur }),
    onSuccess: refresh,
  });

  const postMut = useMutation({
    mutationFn: () => appointmentsApi.post(appt.id, msgBody.trim()),
    onSuccess: () => { setMsgBody(""); void msgs.refetch(); void qc.invalidateQueries({ queryKey: ["cal-appts"] }); },
  });

  const isAssignedCertifier = !!profile?.id && appt.evaluator_user_id === profile.id;
  const isCertifierOrAdmin = role === "admin" || isAssignedCertifier;
  const isScheduler = role === "admin" || (role !== "client" && can("schedule") >= 1);
  const isOpen = OPEN_STATUSES.has(appt.status);
  const groupTz = groups.data?.find((g) => g.id === appt.campus_id)?.timezone ?? groups.data?.find((g) => g.name === appt.campus)?.timezone;
  const runState = isOpen && isCertifierOrAdmin && can("evals") >= 1 ? runEvalState(appt.appt_date, appt.appt_time, groupTz) : "hidden";

  const meta = STATUS_META[appt.status] ?? { label: appt.status, bg: "bg-slate-100", border: "border-slate-400", text: "text-slate-900" };
  const dateLabel = parseIsoDate(appt.appt_date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const equipNames = (appt.config_ids ?? []).map((id) => {
    const e = equipAll.data?.find((x) => x.config_id === id);
    return e ? equipLabel(e) : id;
  });

  const err = acceptMut.error ?? actionMut.error ?? cancelMut.error ?? moveGroupMut.error ?? postMut.error;

  return (
    <section className="card space-y-4" aria-label="Eval details">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-slate-900">{appt.first_name} {appt.last_name}</h3>
          <p className="text-sm text-slate-700">
            EID <Link className="font-semibold text-navy-800 underline" to={`/employees/${appt.employee_id}`}>{appt.bullhorn_id}</Link>
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-bold ${meta.bg} ${meta.border} ${meta.text}`}>{meta.label}</span>
          {isGroup && <span className="badge badge-off">Group of {members.length}</span>}
        </div>
        <button
          type="button"
          className="btn btn-secondary min-h-9 h-9 px-3 text-xs"
          onClick={() => setRosterOpen(true)}
        >
          <IconClipboardList size={16} aria-hidden="true" />
          Roster sheet
        </button>
      </div>

      {conflicts.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-400 bg-red-50 p-2.5 text-xs font-semibold text-red-900 space-y-1">
          {conflicts.map((c, i) => <p key={i}>⚠ {c}</p>)}
        </div>
      )}

      <dl className="space-y-1.5 text-sm">
        <div><dt className="inline font-semibold">When: </dt><dd className="inline">{dateLabel} · {fmtTime12(appt.appt_time)} ({appt.duration_min} min)</dd></div>
        {appt.status === "proposed" && appt.proposed_date && appt.proposed_time && (
          <div className="font-semibold text-orange-900">Proposed: {appt.proposed_date} at {fmtTime12(appt.proposed_time)}</div>
        )}
        <div><dt className="inline font-semibold">Location: </dt><dd className="inline">{appt.building} · {appt.campus}</dd></div>
        <div><dt className="inline font-semibold">Certification type: </dt><dd className="inline">{appt.cert_type ?? "—"}</dd></div>
        <div><dt className="inline font-semibold">Certifier: </dt><dd className="inline">{appt.evaluator}</dd></div>
        {equipNames.length > 0 && (
          <div><dt className="font-semibold">Equipment:</dt><dd><ul className="list-disc pl-5 text-xs">{equipNames.map((n, i) => <li key={i}>{n}</li>)}</ul></dd></div>
        )}
        {(appt.due_at_visit?.length ?? 0) > 0 && isOpen && (
          <div className="rounded bg-amber-50 p-2 text-xs font-semibold text-amber-900">Due at visit: {appt.due_at_visit!.join(", ")}</div>
        )}
        {appt.notes && <div><dt className="inline font-semibold">Notes: </dt><dd className="inline">{appt.notes}</dd></div>}
        {appt.status_note && <div><dt className="inline font-semibold">Status note: </dt><dd className="inline">{appt.status_note}</dd></div>}
        <div className="text-xs text-slate-600">
          Requested by {appt.requested_by_name ?? "—"}{appt.created_at ? ` on ${new Date(appt.created_at).toLocaleString()}` : ""}
        </div>
      </dl>

      {isGroup && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">Group eval ({members.length})</h4>
          <ul className="space-y-1 text-xs">
            {members.map((m) => {
              const sm = STATUS_META[m.status];
              return (
                <li key={m.id} className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => onSelectAppt?.(m.id)}
                    className={`text-left hover:underline ${m.id === appt.id ? "font-bold text-navy-900" : "text-slate-800"}`}>
                    {m.first_name} {m.last_name} {m.cert_type ? `· ${m.cert_type}` : ""}
                  </button>
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${sm?.bg ?? ""} ${sm?.text ?? ""}`}>{sm?.label ?? m.status}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Action buttons per A10 table */}
      {(isOpen || appt.status === "declined") && (
        <div className="flex flex-wrap gap-2">
          {appt.status === "requested" && isCertifierOrAdmin && (
            <button type="button" className="btn btn-primary" disabled={acceptMut.isPending} onClick={() => acceptMut.mutate()}>
              {isGroup ? `Accept (all ${openMembers.length})` : "Accept"}
            </button>
          )}
          {appt.status === "proposed" && isScheduler && (
            <button type="button" className="btn btn-primary" disabled={acceptMut.isPending} onClick={() => acceptMut.mutate()}>
              Accept new time
            </button>
          )}
          {isOpen && isCertifierOrAdmin && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setMode(mode === "propose" ? null : "propose")}>Propose new time</button>
              <button type="button" className="btn btn-secondary" onClick={() => setMode(mode === "decline" ? null : "decline")}>Decline</button>
            </>
          )}
          {runState === "open" && (
            <button type="button" className="btn btn-primary" onClick={() => nav(`/evals?date=${appt.appt_date}&appt=${appt.id}`)}>Run eval</button>
          )}
          {runState === "locked" && (
            <button type="button" className="btn btn-secondary" disabled>Run eval opens at {fmtTime12(appt.appt_time)}</button>
          )}
          {isScheduler && (isOpen || appt.status === "declined") && onEditAppt && (
            <button type="button" className="btn btn-secondary" onClick={() => onEditAppt(appt)}>Change{isGroup ? " (this person)" : ""}</button>
          )}
          {isScheduler && isOpen && isGroup && (
            <button type="button" className="btn btn-secondary" onClick={() => setMode(mode === "reschedule-group" ? null : "reschedule-group")}>Change whole group</button>
          )}
          {isScheduler && isOpen && (
            <button type="button" className="btn btn-danger" onClick={() => { setMode(mode === "cancel" ? null : "cancel"); setCancelArmed(false); }}>Cancel appointment</button>
          )}
        </div>
      )}

      {(mode === "propose" || mode === "decline") && (
        <form className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3" onSubmit={(e) => { e.preventDefault(); actionMut.mutate(mode); }}>
          {isGroup && openMembers.length > 1 && (
            <fieldset className="space-y-1">
              <legend className="label">Apply to which people?</legend>
              {openMembers.map((m) => (
                <label key={m.id} className="flex min-h-9 items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4" checked={pickedIds.includes(m.id)}
                    onChange={(e) => setPickedIds((prev) => e.target.checked ? [...prev, m.id] : prev.filter((x) => x !== m.id))} />
                  {m.first_name} {m.last_name}
                </label>
              ))}
              {pickedIds.length < openMembers.length && pickedIds.length > 0 && (
                <label className="mt-1 flex min-h-9 items-center gap-2 text-sm font-semibold text-emerald-900">
                  <input type="checkbox" className="h-4 w-4" checked={acceptRest} onChange={(e) => setAcceptRest(e.target.checked)} />
                  Accept the other {openMembers.length - pickedIds.length} in the same step
                </label>
              )}
            </fieldset>
          )}
          {mode === "propose" && (
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label" htmlFor="ed-pd">New date</label><input id="ed-pd" type="date" required className="field" value={pDate} onChange={(e) => setPDate(e.target.value)} /></div>
              <div><label className="label" htmlFor="ed-pt">New time</label><input id="ed-pt" type="time" required className="field" value={pTime} onChange={(e) => setPTime(e.target.value)} /></div>
            </div>
          )}
          <ReasonPicker list={mode} required={mode === "decline"} value={reasonId} details={reasonText} onChange={setReasonId} onDetails={setReasonText} />
          <button className="btn btn-primary" disabled={actionMut.isPending || (isGroup && pickedIds.length === 0)}>
            {mode === "propose" ? "Propose this time" : "Confirm decline"}
          </button>
        </form>
      )}

      {mode === "cancel" && (
        <form className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3" onSubmit={(e) => {
          e.preventDefault();
          if (!cancelArmed) { setCancelArmed(true); return; }
          cancelMut.mutate();
        }}>
          <ReasonPicker list="cancel" required value={reasonId} details={reasonText} onChange={(v) => { setReasonId(v); setCancelArmed(false); }} onDetails={setReasonText} />
          <button className="btn btn-danger" disabled={cancelMut.isPending}>
            {cancelArmed ? "Click again to confirm cancel" : "Cancel appointment"}
          </button>
        </form>
      )}

      {mode === "reschedule-group" && (
        <form className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3" onSubmit={(e) => { e.preventDefault(); moveGroupMut.mutate(); }}>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label" htmlFor="rg-d">Date</label><input id="rg-d" type="date" required className="field" value={gDate} onChange={(e) => setGDate(e.target.value)} /></div>
            <div><label className="label" htmlFor="rg-t">Time</label><input id="rg-t" type="time" required className="field" value={gTime} onChange={(e) => setGTime(e.target.value)} /></div>
            <div><label className="label" htmlFor="rg-du">Length (min)</label><input id="rg-du" type="number" min={30} max={240} step={15} className="field" value={gDur} onChange={(e) => setGDur(Number(e.target.value))} /></div>
            <div><label className="label" htmlFor="rg-ev">Certifier</label><select id="rg-ev" className="field" value={gEval} onChange={(e) => setGEval(e.target.value)}>{evaluators.data?.map((v) => <option key={v.id} value={v.id}>{v.full_name}</option>)}</select></div>
          </div>
          <button className="btn btn-primary" disabled={moveGroupMut.isPending}>Move whole group</button>
        </form>
      )}

      {err && <p role="alert" className="text-sm font-semibold text-red-800">{rawErr(err)}</p>}

      <div className="border-t border-slate-200 pt-3 space-y-2">
        <h4 className="text-sm font-bold">Messages ({msgs.data?.length ?? appt.message_count})</h4>
        {msgs.data?.length === 0 && <p className="text-xs text-slate-500">No messages yet.</p>}
        <ul className="space-y-1.5 text-xs">
          {msgs.data?.map((m) => (
            <li key={m.id} className="rounded bg-slate-50 p-2">
              <div className="font-semibold">{m.user_name ?? "Someone"} <span className="font-normal text-slate-500">{new Date(m.created_at).toLocaleString()}</span></div>
              <p className="mt-0.5 text-slate-800">{m.body}</p>
            </li>
          ))}
        </ul>
        {(can("messages") >= 1 || role === "admin") && (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (msgBody.trim()) postMut.mutate(); }}>
            <label className="sr-only" htmlFor="ed-msg">Message</label>
            <input id="ed-msg" className="field" maxLength={500} placeholder="Write a message (500 chars max)…" value={msgBody} onChange={(e) => setMsgBody(e.target.value)} />
            <button className="btn btn-primary" disabled={postMut.isPending || !msgBody.trim()}>Send</button>
          </form>
        )}
      </div>
      <InstructorRosterModal
        open={rosterOpen}
        primaryAppt={appt}
        members={members}
        equipment={equipAll.data ?? []}
        location={locations.data?.find((l) => l.id === appt.building_id)}
        onClose={() => setRosterOpen(false)}
      />
    </section>
  );
}

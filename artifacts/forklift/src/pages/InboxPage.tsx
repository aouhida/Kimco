import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { plainMessage } from "@/lib/errors";
import { appointmentsApi } from "@/data/appointments";

export function InboxPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const notices = useQuery({ queryKey: ["notices"], queryFn: appointmentsApi.notices });
  const mark = useMutation({ mutationFn: (ids: string[]) => appointmentsApi.markRead(ids), onSuccess: () => void qc.invalidateQueries({ queryKey: ["notices"] }) });
  const unread = (notices.data ?? []).filter((n) => !n.read_at);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><p className="text-slate-700">{unread.length} unread</p>
        {unread.length > 0 && <button className="btn btn-secondary" onClick={() => mark.mutate(unread.map((n) => n.id))}>Mark all read</button>}</div>
      {(notices.error || mark.error) && <p role="alert" className="font-semibold text-red-800">{plainMessage(notices.error ?? mark.error)}</p>}
      {notices.data?.length === 0 && <p className="text-slate-600">No notices yet.</p>}
      <ul className="space-y-2">{notices.data?.map((n) => (
        <li key={n.id} className={`card flex flex-wrap items-center justify-between gap-2 ${n.read_at ? "" : "border-navy-700 border-2"}`}>
          <div><p className="font-semibold">{n.title}</p>{n.body && <p className="text-sm">{n.body}</p>}
            <p className="text-xs text-slate-600">{new Date(n.created_at).toLocaleString()}{n.actor_name ? ` · ${n.actor_name}` : ""}</p></div>
          <div className="flex gap-2">
            {n.appointment_id && <button className="btn btn-secondary" onClick={() => { if (!n.read_at) mark.mutate([n.id]); nav(`/calendar?appt=${n.appointment_id}`); }}>Open</button>}
            {!n.read_at && <button className="btn btn-secondary" onClick={() => mark.mutate([n.id])}>Mark read</button>}
          </div></li>))}</ul>
    </div>
  );
}

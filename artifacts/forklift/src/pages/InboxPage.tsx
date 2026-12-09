import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { appointmentsApi, type Appt } from "@/data/appointments";
import { EvalDetails } from "@/components/calendar/EvalDetails";
import { ScheduleEvalDialog } from "@/components/calendar/ScheduleEvalDialog";

export function InboxPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editAppt, setEditAppt] = useState<Appt | null>(null);
  const notices = useQuery({ queryKey: ["notices"], queryFn: appointmentsApi.notices });
  const selectedQ = useQuery({
    queryKey: ["appt-one", selectedId],
    queryFn: async () => (await appointmentsApi.one(selectedId!))[0] ?? null,
    enabled: !!selectedId,
  });
  const mark = useMutation({ mutationFn: (ids: string[]) => appointmentsApi.markRead(ids), onSuccess: () => void qc.invalidateQueries({ queryKey: ["notices"] }) });
  const unread = (notices.data ?? []).filter((n) => !n.read_at);

  return (
    <div className={`grid gap-4 ${selectedQ.data ? "lg:grid-cols-[minmax(0,1fr)_360px]" : "grid-cols-1"}`}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <p className="text-slate-700">{unread.length} unread</p>
          {unread.length > 0 && <button type="button" className="btn btn-secondary" onClick={() => mark.mutate(unread.map((n) => n.id))}>Mark all read</button>}
        </div>
        {(notices.error || mark.error) && <p role="alert" className="font-semibold text-red-800">{plainMessage(notices.error ?? mark.error)}</p>}
        {notices.data?.length === 0 && <p className="text-slate-600">No notices yet.</p>}
        <ul className="space-y-2">{notices.data?.map((n) => (
          <li key={n.id} className={`card flex flex-wrap items-center justify-between gap-2 ${n.read_at ? "" : "border-2 border-navy-700"}`}>
            <div>
              <p className="font-semibold">{n.title}</p>
              {n.body && <p className="text-sm">{n.body}</p>}
              <p className="text-xs text-slate-600">{new Date(n.created_at).toLocaleString()}{n.actor_name ? ` · ${n.actor_name}` : ""}</p>
            </div>
            <div className="flex gap-2">
              {n.appointment_id && (
                <button type="button" className="btn btn-secondary" onClick={() => { if (!n.read_at) mark.mutate([n.id]); setSelectedId(n.appointment_id); }}>
                  Open
                </button>
              )}
              {!n.read_at && <button type="button" className="btn btn-secondary" onClick={() => mark.mutate([n.id])}>Mark read</button>}
            </div>
          </li>))}</ul>
      </div>

      {selectedQ.data && (
        <div>
          <EvalDetails
            appt={selectedQ.data}
            onClose={() => setSelectedId(null)}
            onSelectAppt={(id) => setSelectedId(id)}
            onEditAppt={(a) => setEditAppt(a)}
          />
        </div>
      )}

      <ScheduleEvalDialog open={!!editAppt} editAppt={editAppt} onClose={() => setEditAppt(null)} />
    </div>
  );
}

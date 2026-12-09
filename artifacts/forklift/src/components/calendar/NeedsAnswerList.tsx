import { STATUS_META, fmtTime12, type CalendarItem } from "@/calendar/calendarLogic";

interface Props {
  items: CalendarItem[];
  onPick: (date: string, apptId: string) => void;
}

export function NeedsAnswerList({ items, onPick }: Props) {
  const shown = items.slice(0, 12);
  const extra = items.length - shown.length;
  return (
    <section className="card space-y-2 p-3" aria-label="Needs your answer">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold">Needs your answer</h3>
        <span className={`badge ${items.length > 0 ? "badge-warn" : "badge-ok"}`}>{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-slate-600">You are all caught up.</p>
      ) : (
        <ul className="space-y-1.5">
          {shown.map((it) => {
            const a = it.primary;
            const meta = STATUS_META[a.status];
            return (
              <li key={it.key}>
                <button type="button" onClick={() => onPick(a.appt_date, a.id)}
                  className="w-full rounded-lg border border-slate-200 p-2 text-left text-xs hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-navy-700">
                  <div className="flex items-center justify-between gap-1 font-semibold">
                    <span>{a.appt_date} · {fmtTime12(a.appt_time)}</span>
                    <span className={`rounded px-1 ${meta?.bg ?? ""} ${meta?.text ?? ""}`}>{meta?.label ?? a.status}</span>
                  </div>
                  <div className="font-bold text-slate-900">{it.isGroup ? `Group of ${it.members.length}` : `${a.first_name} ${a.last_name}`}</div>
                  <div className="text-slate-600">{a.building}{a.status === "requested" && a.requested_by_name ? ` · from ${a.requested_by_name}` : ""}</div>
                </button>
              </li>
            );
          })}
          {extra > 0 && <li className="text-xs font-semibold text-slate-600">+{extra} more</li>}
        </ul>
      )}
    </section>
  );
}

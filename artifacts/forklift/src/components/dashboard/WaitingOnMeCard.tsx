import { Link } from "react-router-dom";
import { plainMessage } from "@/lib/errors";
import type { DashAppt, WaitingItem } from "@/dashboard/dashboardMath";
import { AppointmentLine } from "./AppointmentLine";

interface Props {
  items: WaitingItem[];
  todayIso: string;
  showGroup: boolean;
  isLoading: boolean;
  error: unknown;
  onOpenAppt: (a: DashAppt) => void;
}

export function WaitingOnMeCard({ items, todayIso, showGroup, isLoading, error, onOpenAppt }: Props) {
  const shown = items.slice(0, 25);
  const extra = items.length - shown.length;
  return (
    <section className="card space-y-3" aria-label="Waiting on me">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-slate-900">Waiting on me</h2>
        <span className={`badge ${items.length > 0 ? "badge-warn" : "badge-ok"}`}>{items.length}</span>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-24 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-600">Nothing waiting on you. Nice.</p>
      ) : (
        <div className="space-y-1.5">
          {shown.map((w) => <AppointmentLine key={w.appt.id} appt={w.appt} todayIso={todayIso} showGroup={showGroup} hint={w.hint} onOpen={onOpenAppt} />)}
          {extra > 0 && <p className="text-xs font-semibold text-slate-600">+{extra} more. <Link className="text-navy-800 underline" to="/inbox">See the Inbox.</Link></p>}
        </div>
      )}
    </section>
  );
}

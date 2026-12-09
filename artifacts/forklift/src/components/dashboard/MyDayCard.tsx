import { plainMessage } from "@/lib/errors";
import type { DashAppt } from "@/dashboard/dashboardMath";
import { AppointmentLine } from "./AppointmentLine";

interface Props {
  appts: DashAppt[];
  todayIso: string;
  showGroup: boolean;
  isLoading: boolean;
  error: unknown;
  onOpenAppt: (a: DashAppt) => void;
}

export function MyDayCard({ appts, todayIso, showGroup, isLoading, error, onOpenAppt }: Props) {
  return (
    <section className="card space-y-3" aria-label="My day">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-slate-900">My day</h2>
        <span className="badge badge-off">{appts.length}</span>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-24 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : appts.length === 0 ? (
        <p className="text-sm text-slate-600">No evals on your calendar today.</p>
      ) : (
        <div className="space-y-1.5">
          {appts.map((a) => <AppointmentLine key={a.id} appt={a} todayIso={todayIso} showGroup={showGroup} onOpen={onOpenAppt} />)}
        </div>
      )}
    </section>
  );
}

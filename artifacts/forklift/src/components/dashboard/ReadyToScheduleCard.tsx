import { Link } from "react-router-dom";
import { plainMessage } from "@/lib/errors";
import type { DashPerson } from "@/dashboard/dashboardMath";
import { DaysLeftTag } from "./DaysLeftTag";

interface Props {
  people: DashPerson[];
  windowDays: number;
  onWindowChange: (d: number) => void;
  showGroup: boolean;
  isLoading: boolean;
  error: unknown;
}

export function ReadyToScheduleCard({ people, windowDays, onWindowChange, showGroup, isLoading, error }: Props) {
  const shown = people.slice(0, 25);
  const extra = people.length - shown.length;
  return (
    <section className="card space-y-3" aria-label="Ready to schedule">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900">Ready to schedule</h2>
        <span className={`badge ${people.length > 0 ? "badge-warn" : "badge-ok"}`}>{people.length}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <label htmlFor="rts-win" className="sr-only">Due window</label>
        <select id="rts-win" className="field w-auto py-1 text-xs" value={windowDays} onChange={(e) => onWindowChange(Number(e.target.value))}>
          <option value={30}>Due in 30 days</option>
          <option value={60}>Due in 60 days</option>
          <option value={90}>Due in 90 days</option>
        </select>
        <span>No eval booked yet</span>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-24 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : people.length === 0 ? (
        <p className="text-sm text-slate-600">Everyone due in this window has an eval booked.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-xs">
          {shown.map((p) => (
            <li key={p.employee_id}>
              <Link to={`/employees?eid=${p.bullhorn_id}`} className="flex items-center justify-between gap-2 py-2 hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-navy-800">{p.first_name} {p.last_name}</div>
                  <div className="text-slate-600">{p.building ?? "—"}{showGroup && p.campus ? ` (${p.campus})` : ""} · {p.expires_on}</div>
                </div>
                <DaysLeftTag daysLeft={p.days_left} />
              </Link>
            </li>
          ))}
          {extra > 0 && <li className="pt-2 font-semibold text-slate-600">+{extra} more. <Link className="text-navy-800 underline" to="/reports?tab=due">See Reports &gt; Recert due.</Link></li>}
        </ul>
      )}
    </section>
  );
}

import { Link, useNavigate } from "react-router-dom";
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

export const WINDOW_LABELS: Record<number, string> = {
  30: "Next 30 days",
  60: "Next 60 days",
  90: "Next 90 days",
  180: "Next 6 months",
  365: "Next 12 months",
};

export function RecertComingUpCard({ people, windowDays, onWindowChange, showGroup, isLoading, error }: Props) {
  const nav = useNavigate();
  return (
    <section className="card space-y-3" aria-label="Recert coming up">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-bold text-slate-900">Recert coming up</h2>
          <span className="text-sm text-slate-600">{people.length} {people.length === 1 ? "person" : "people"}</span>
        </div>
        <div className="no-print flex items-center gap-2">
          <label htmlFor="rcu-win" className="sr-only">Recert window</label>
          <select id="rcu-win" className="field w-auto text-sm" value={windowDays} onChange={(e) => onWindowChange(Number(e.target.value))}>
            {Object.entries(WINDOW_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
          </select>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-32 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : people.length === 0 ? (
        <p className="text-sm text-slate-600">Nobody is due in this window.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">EID</th>
                <th className="py-2 pr-3">Home</th>
                <th className="py-2 pr-3">Cert locations</th>
                <th className="py-2 pr-3">Card expires</th>
                <th className="py-2">Days left</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {people.map((p) => (
                <tr key={p.employee_id} onClick={() => nav(`/employees?eid=${p.bullhorn_id}`)}
                  className="cursor-pointer hover:bg-slate-50">
                  <td className="py-2 pr-3 font-medium">{p.last_name}, {p.first_name}</td>
                  <td className="py-2 pr-3" onClick={(e) => e.stopPropagation()}>
                    <Link className="font-semibold text-navy-800 underline" to={`/employees?eid=${p.bullhorn_id}`}>{p.bullhorn_id}</Link>
                  </td>
                  <td className="py-2 pr-3">{p.building ?? "—"}{showGroup && p.campus ? ` (${p.campus})` : ""}</td>
                  <td className="py-2 pr-3">{p.bldg_list || "—"}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{p.expires_on ?? "—"}</td>
                  <td className="py-2"><DaysLeftTag daysLeft={p.days_left} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import { plainMessage } from "@/lib/errors";
import type { CalView } from "@/calendar/calendarLogic";
import type { ScheduleSummaryRow } from "@/dashboard/dashboardMath";

interface Props {
  view: CalView;
  rangeLabel: string;
  rows: ScheduleSummaryRow[];
  totals: { requested: number; accepted: number; proposed: number; completed: number; canceledNoShow: number; total: number };
  recertDueCount: number | null; // null when user lacks report_due
  isLoading: boolean;
  error: unknown;
  onView: (v: CalView) => void;
  onShift: (delta: -1 | 1) => void;
  onToday: () => void;
  onOpenEvaluator: (evaluatorId: string) => void;
}

const numCell = (n: number) => <span className={n === 0 ? "text-slate-400" : "font-semibold"}>{n}</span>;

export function EvalScheduleCard({
  view, rangeLabel, rows, totals, recertDueCount, isLoading, error, onView, onShift, onToday, onOpenEvaluator,
}: Props) {
  return (
    <section className="no-print card space-y-3" aria-label="Eval schedule">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold text-slate-900">Eval schedule</h2>
        <span className="badge badge-off">{totals.total}</span>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label="Schedule range view">
          {(["day", "week", "month"] as CalView[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)}
              className={`min-h-9 rounded px-2.5 text-xs font-semibold capitalize ${view === v ? "bg-navy-900 text-white" : "text-slate-800 hover:bg-slate-100"}`}>{v}</button>
          ))}
        </div>
        <div className="inline-flex items-center gap-1">
          <button type="button" className="btn btn-secondary min-h-9 px-2.5 text-xs" onClick={() => onShift(-1)} aria-label="Previous">‹</button>
          <button type="button" className="btn btn-secondary min-h-9 px-2.5 text-xs" onClick={onToday}>Today</button>
          <button type="button" className="btn btn-secondary min-h-9 px-2.5 text-xs" onClick={() => onShift(1)} aria-label="Next">›</button>
        </div>
        <span className="text-sm font-semibold text-slate-800">{rangeLabel}</span>
        {recertDueCount !== null && (
          <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-semibold ${recertDueCount === 0 ? "bg-slate-100 text-slate-500" : "bg-amber-100 text-amber-900"}`}>
            {recertDueCount} recert due in this range
          </span>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-24 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-600">No evals in this range.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-2 pr-3">Evaluator</th>
                  <th className="py-2 px-2 text-right">Requested</th>
                  <th className="py-2 px-2 text-right">Accepted</th>
                  <th className="py-2 px-2 text-right">New time proposed</th>
                  <th className="py-2 px-2 text-right">Completed</th>
                  <th className="py-2 px-2 text-right">Canceled / no-show</th>
                  <th className="py-2 pl-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.evaluatorId} className="hover:bg-slate-50">
                    <td className="py-2 pr-3">
                      <button type="button" className="font-semibold text-navy-800 hover:underline" onClick={() => onOpenEvaluator(r.evaluatorId)}>
                        {r.evaluatorName}{r.isMe ? " (me)" : ""}
                      </button>
                    </td>
                    <td className="py-2 px-2 text-right">{numCell(r.requested)}</td>
                    <td className="py-2 px-2 text-right">{numCell(r.accepted)}</td>
                    <td className="py-2 px-2 text-right">{numCell(r.proposed)}</td>
                    <td className="py-2 px-2 text-right">{numCell(r.completed)}</td>
                    <td className="py-2 px-2 text-right">{numCell(r.canceledNoShow)}</td>
                    <td className="py-2 pl-2 text-right font-bold">{r.total}</td>
                  </tr>
                ))}
                {rows.length > 1 && (
                  <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold">
                    <td className="py-2 pr-3">All evaluators</td>
                    <td className="py-2 px-2 text-right">{totals.requested}</td>
                    <td className="py-2 px-2 text-right">{totals.accepted}</td>
                    <td className="py-2 px-2 text-right">{totals.proposed}</td>
                    <td className="py-2 px-2 text-right">{totals.completed}</td>
                    <td className="py-2 px-2 text-right">{totals.canceledNoShow}</td>
                    <td className="py-2 pl-2 text-right">{totals.total}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-600">Click an evaluator to open the calendar for them.</p>
        </>
      )}
    </section>
  );
}

import { plainMessage } from "@/lib/errors";
import type { EvalResultRow } from "@/dashboard/dashboardMath";

interface Props {
  rows: EvalResultRow[];
  totalEvals: number;
  isLoading: boolean;
  error: unknown;
}

export function EvaluatorResultsCard({ rows, totalEvals, isLoading, error }: Props) {
  return (
    <section className="card space-y-3" aria-label="Evaluator results (last 30 days)">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-slate-900">Evaluator results (30d)</h2>
        <span className="badge badge-off">{totalEvals}</span>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-24 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-600">No evals recorded in the last 30 days.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th className="py-1.5 pr-2">Certifier</th>
                <th className="py-1.5 px-1.5 text-right">Evals</th>
                <th className="py-1.5 px-1.5 text-right">Passed</th>
                <th className="py-1.5 px-1.5 text-right">Failed</th>
                <th className="py-1.5 pl-1.5 text-right">Pass %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.evaluatorId}>
                  <td className="py-1.5 pr-2 font-medium">{r.evaluatorName}</td>
                  <td className="py-1.5 px-1.5 text-right font-semibold">{r.total}</td>
                  <td className="py-1.5 px-1.5 text-right font-semibold text-emerald-800">{r.passed}</td>
                  <td className="py-1.5 px-1.5 text-right font-semibold text-red-800">{r.failed}</td>
                  <td className="py-1.5 pl-1.5 text-right">{r.passRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

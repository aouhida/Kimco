import { Link } from "react-router-dom";
import { plainMessage } from "@/lib/errors";

interface Props {
  total: number;
  passed: number;
  failed: number;
  badgesPrinted: number;
  canActivityReport: boolean;
  isLoading: boolean;
  error: unknown;
}

export function Last30DaysCard({ total, passed, failed, badgesPrinted, canActivityReport, isLoading, error }: Props) {
  return (
    <section className="card space-y-3" aria-label="Last 30 days">
      <h2 className="font-bold text-slate-900">Last 30 days</h2>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">{plainMessage(error)}</p>
      ) : isLoading ? (
        <div className="h-28 animate-pulse rounded bg-slate-100" aria-busy="true" />
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">Evals recorded</dt>
            <dd className="text-2xl font-bold text-slate-900">{total}</dd>
          </div>
          <div className="rounded-lg bg-emerald-50 p-3">
            <dt className="text-xs text-emerald-900">Passed</dt>
            <dd className="text-2xl font-bold text-emerald-900">{passed}</dd>
          </div>
          <div className="rounded-lg bg-red-50 p-3">
            <dt className="text-xs text-red-900">Failed</dt>
            <dd className="text-2xl font-bold text-red-900">{failed}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">Badges printed</dt>
            <dd className="text-2xl font-bold text-slate-900">{badgesPrinted}</dd>
          </div>
        </dl>
      )}
      {canActivityReport && (
        <p className="no-print text-sm">
          <Link className="font-semibold text-navy-800 underline" to="/reports?tab=activity">See eval activity report</Link>
        </p>
      )}
    </section>
  );
}

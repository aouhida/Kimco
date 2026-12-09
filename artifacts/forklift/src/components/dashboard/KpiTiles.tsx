import { useAuth } from "@/auth/AuthProvider";
import type { AccountBreakdownRow } from "@/dashboard/dashboardMath";
import { KpiTile } from "./KpiTile";

interface Props {
  kpis: { active: number; current: number; due: number; nocert: number; expired: number; test: number; photo: number; print: number };
  alertDays: number;
  reportQuerySuffix: string;
  accountBreakdown: AccountBreakdownRow[];
  onPickAccount: (accountId: string) => void;
}

export function KpiTiles({ kpis, alertDays, reportQuerySuffix, accountBreakdown, onPickAccount }: Props) {
  const { can } = useAuth();
  const canDue = can("report_due") >= 1;
  const canGaps = can("report_gaps") >= 1;
  const pctStr = (n: number) => (kpis.active > 0 ? `${n} of ${kpis.active} active employees (${Math.round((n / kpis.active) * 100)}%).` : "0 active employees.");
  const q = reportQuerySuffix ? `&${reportQuerySuffix}` : "";

  const defs = [
    { key: "dash_kpi_active", label: "Active employees", count: kpis.active, tone: "neutral" as const, explanation: "Everyone active on the roster.", to: undefined },
    { key: "dash_kpi_current", label: "Current", count: kpis.current, tone: "green" as const, explanation: `Hold a valid card not due within ${alertDays} days. ${pctStr(kpis.current)}`, to: undefined },
    { key: "dash_kpi_due", label: `Recert due (${alertDays} days)`, count: kpis.due, tone: "amber" as const, explanation: `Card expires within ${alertDays} days. ${pctStr(kpis.due)}`, to: canDue ? `/reports?tab=due${q}` : undefined },
    { key: "dash_kpi_nocert", label: "No active certs", count: kpis.nocert, tone: "red" as const, explanation: `Not certified on any equipment. ${pctStr(kpis.nocert)}`, to: canGaps ? `/reports?tab=gaps&filter=nocert${q}` : undefined },
    { key: "dash_kpi_expired", label: "Expired equipment", count: kpis.expired, tone: "red" as const, explanation: `Have at least one expired piece of equipment. ${pctStr(kpis.expired)}`, to: canDue ? `/reports?tab=due&filter=expired${q}` : undefined },
    { key: "dash_kpi_test", label: "Missing required test", count: kpis.test, tone: "amber" as const, explanation: `No passed required test on file. ${pctStr(kpis.test)}`, to: canGaps ? `/reports?tab=gaps&filter=test${q}` : undefined },
    { key: "dash_kpi_photo", label: "Missing photo", count: kpis.photo, tone: "amber" as const, explanation: `No badge photo on file. ${pctStr(kpis.photo)}`, to: canGaps ? `/reports?tab=gaps&filter=photo${q}` : undefined },
    { key: "dash_kpi_print", label: "Badge never printed", count: kpis.print, tone: "neutral" as const, explanation: `Certified but have never had a badge printed. ${pctStr(kpis.print)}`, to: canGaps ? `/reports?tab=gaps&filter=print${q}` : undefined },
  ].filter((d) => can(d.key) >= 1);

  if (defs.length === 0) return null;

  return (
    <section aria-label="Summary tiles" className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {defs.map((d) => (
          <KpiTile key={d.key} label={d.label} count={d.count} activeTotal={kpis.active} tone={d.tone} explanation={d.explanation} to={d.to} />
        ))}
      </div>

      {accountBreakdown.length > 1 && (
        <div className="card overflow-x-auto p-3">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">By account</h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th className="py-1.5 pr-3">Account</th>
                <th className="py-1.5 px-2 text-right">Active</th>
                <th className="py-1.5 px-2 text-right">Current</th>
                <th className="py-1.5 px-2 text-right">Recert due</th>
                <th className="py-1.5 pl-2 text-right">No active certs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accountBreakdown.map((r) => (
                <tr key={r.accountId}>
                  <td className="py-1.5 pr-3">
                    <button type="button" className="font-semibold text-navy-800 hover:underline" onClick={() => onPickAccount(r.accountId)}>{r.accountName}</button>
                  </td>
                  <td className="py-1.5 px-2 text-right font-semibold">{r.active}</td>
                  <td className="py-1.5 px-2 text-right text-emerald-800">{r.current}</td>
                  <td className="py-1.5 px-2 text-right text-amber-800">{r.due}</td>
                  <td className="py-1.5 pl-2 text-right text-red-800">{r.nocert}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

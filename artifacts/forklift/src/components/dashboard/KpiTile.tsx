import { useState } from "react";
import { Link } from "react-router-dom";

export interface KpiTileProps {
  label: string;
  count: number;
  activeTotal: number;
  tone: "neutral" | "green" | "amber" | "red";
  explanation: string;
  to?: string;
}

const TONE = {
  neutral: { border: "border-slate-400", bar: "bg-slate-600", num: "text-slate-900" },
  green: { border: "border-emerald-600", bar: "bg-emerald-600", num: "text-emerald-900" },
  amber: { border: "border-amber-500", bar: "bg-amber-500", num: "text-amber-900" },
  red: { border: "border-red-600", bar: "bg-red-600", num: "text-red-900" },
};

export function KpiTile({ label, count, activeTotal, tone, explanation, to }: KpiTileProps) {
  const [infoOpen, setInfoOpen] = useState(false);
  const pct = activeTotal > 0 ? Math.min(100, Math.round((count / activeTotal) * 100)) : 0;
  const t = TONE[tone];

  const inner = (
    <div className="space-y-2">
      <div className={`text-3xl font-bold leading-none ${t.num}`}>{count}</div>
      <div className="text-sm font-semibold text-slate-900">{label}</div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
        <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );

  return (
    <div className={`card relative border-l-4 p-4 ${t.border}`} title={explanation}
      onMouseEnter={() => setInfoOpen(true)} onMouseLeave={() => setInfoOpen(false)}>
      <button type="button" aria-label={`About ${label}`} aria-expanded={infoOpen}
        onClick={(e) => { e.stopPropagation(); setInfoOpen((o) => !o); }}
        onFocus={() => setInfoOpen(true)} onBlur={() => setInfoOpen(false)}
        className="no-print absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-slate-500 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-navy-700">
        i
      </button>

      {to ? (
        <Link to={to} aria-label={`${label}: ${count}. Open report.`}
          className="block pr-6 focus:outline-none focus:underline">
          {inner}
        </Link>
      ) : (
        <div className="pr-6">{inner}</div>
      )}

      {infoOpen && (
        <div role="tooltip" className="no-print mt-2 rounded bg-slate-900 px-2.5 py-1.5 text-xs text-white">
          {explanation}
        </div>
      )}
    </div>
  );
}

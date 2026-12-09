import { STATUS_META, certifierColor } from "@/calendar/calendarLogic";
import type { CertType, Evaluator } from "@/data/appointments";

interface Props {
  certTypes: CertType[];
  evaluatorsInView: Evaluator[];
  allEvaluatorIds: string[];
  conflictCount: number;
}

const CERT_COLOR: Record<string, string> = {
  green: "bg-emerald-100 text-emerald-900 border-emerald-300",
  blue: "bg-sky-100 text-sky-900 border-sky-300",
  amber: "bg-amber-100 text-amber-900 border-amber-300",
  purple: "bg-purple-100 text-purple-900 border-purple-300",
  red: "bg-red-100 text-red-900 border-red-300",
};

export function certBadgeClass(color?: string | null) {
  return CERT_COLOR[(color ?? "").toLowerCase()] ?? "bg-slate-100 text-slate-800 border-slate-300";
}

export function certIconGlyph(icon?: string | null) {
  switch ((icon ?? "").toLowerCase()) {
    case "star": return "★";
    case "refresh": case "repeat": return "↻";
    case "plus": return "+";
    case "shield": return "◈";
    default: return "•";
  }
}

export function CalendarLegend({ certTypes, evaluatorsInView, allEvaluatorIds, conflictCount }: Props) {
  return (
    <div className="no-print space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">Status:</span>
          {Object.entries(STATUS_META).filter(([, m]) => m.inLegend).map(([k, m]) => (
            <span key={k} className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-medium ${m.bg} ${m.border} ${m.text}`}>
              {m.label}
            </span>
          ))}
        </div>

        {certTypes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-900">Type:</span>
            {certTypes.map((ct) => (
              <span key={ct.id} className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-medium ${certBadgeClass(ct.color)}`}>
                <span aria-hidden="true">{certIconGlyph(ct.icon)}</span>{ct.name}
              </span>
            ))}
          </div>
        )}

        {evaluatorsInView.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">Certifiers:</span>
            {evaluatorsInView.map((ev) => (
              <span key={ev.id} className="inline-flex items-center gap-1 font-medium">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: certifierColor(ev.id, allEvaluatorIds) }} aria-hidden="true" />
                {ev.full_name}
              </span>
            ))}
          </div>
        )}
      </div>

      {conflictCount > 0 && (
        <div role="alert" className="rounded-lg border border-red-400 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
          ⚠ {conflictCount} eval{conflictCount === 1 ? "" : "s"} double-booked in this range
        </div>
      )}
    </div>
  );
}

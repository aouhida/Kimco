import { STATUS_META, certifierColor, fmtTime12, type CalendarItem } from "@/calendar/calendarLogic";
import { certBadgeClass, certIconGlyph } from "./CalendarLegend";

interface Props {
  item: CalendarItem;
  variant: "full" | "compact" | "list";
  selected: boolean;
  isMine: boolean;
  conflicts: string[];
  allEvaluatorIds: string[];
  onSelect: (apptId: string) => void;
  style?: React.CSSProperties;
}

export function EvalBlock({ item, variant, selected, isMine, conflicts, allEvaluatorIds, onSelect, style }: Props) {
  const a = item.primary;
  const meta = STATUS_META[a.status] ?? { label: a.status, bg: "bg-slate-100", border: "border-slate-400", text: "text-slate-900" };
  const dot = certifierColor(a.evaluator_id, allEvaluatorIds);
  const hasConflict = conflicts.length > 0;
  const nameLine = item.isGroup ? `Group of ${item.members.length}` : `${a.first_name} ${a.last_name}`;
  const tooltip = [
    `${fmtTime12(a.appt_time)} (${a.duration_min} min) — ${meta.label}`,
    item.isGroup ? `Group of ${item.members.length}: ${item.members.map((m) => `${m.first_name} ${m.last_name}`).join(", ")}` : `${a.first_name} ${a.last_name} (${a.bullhorn_id})`,
    `Location: ${a.building} (${a.campus})`,
    `Certifier: ${a.evaluator}`,
    a.cert_type ? `Type: ${a.cert_type}` : "",
    ...conflicts.map((c) => `Warning: ${c}`),
  ].filter(Boolean).join("\n");

  const borderCls = hasConflict
    ? "border-2 border-dashed border-red-600"
    : selected
      ? "border-2 border-navy-900 ring-2 ring-navy-700"
      : isMine
        ? "border-2 border-navy-700"
        : `border ${meta.border}`;

  if (variant === "compact") {
    return (
      <button type="button" title={tooltip} onClick={() => onSelect(a.id)}
        className={`flex w-full items-center gap-1 rounded px-1.5 py-1 text-left text-xs leading-tight transition hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-navy-700 ${meta.bg} ${meta.text} ${borderCls}`}>
        {hasConflict && <span aria-label="Double-booked warning" className="text-red-700">⚠</span>}
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dot }} aria-hidden="true" />
        <span className="font-semibold whitespace-nowrap">{fmtTime12(a.appt_time).replace(":00", "")}</span>
        <span className="truncate">{item.isGroup ? `Group (${item.members.length})` : `${a.first_name} ${a.last_name}`}</span>
        <span className="sr-only"> — {meta.label}</span>
      </button>
    );
  }

  return (
    <button type="button" title={tooltip} style={style} onClick={() => onSelect(a.id)}
      className={`flex flex-col items-start overflow-hidden rounded-md p-1.5 text-left text-xs leading-snug transition hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-navy-700 ${meta.bg} ${meta.text} ${borderCls} ${variant === "list" ? "w-full min-h-14 p-3 text-sm" : "absolute"}`}>
      <div className="flex w-full items-center gap-1 font-semibold">
        {hasConflict && <span aria-label="Double-booked warning" className="text-red-700">⚠</span>}
        <span>{fmtTime12(a.appt_time)} · {a.duration_min}m</span>
        <span className="ml-auto rounded bg-white/70 px-1 text-[10px] font-semibold">{meta.label}</span>
      </div>
      <div className="w-full truncate font-bold">{nameLine}</div>
      {item.isGroup ? (
        <ul className="w-full space-y-0.5">
          {item.members.map((m) => (
            <li key={m.id} className="flex items-center gap-1 truncate">
              <span className="truncate">{m.first_name} {m.last_name}</span>
              {m.cert_type && <span className={`shrink-0 rounded border px-1 text-[10px] ${certBadgeClass(m.cert_color)}`}>{certIconGlyph(m.cert_icon)} {m.cert_type}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex w-full flex-wrap items-center gap-1">
          <span className="font-medium">{a.building}</span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: dot }} aria-hidden="true" />
            {a.evaluator}
          </span>
          {a.cert_type && <span className={`rounded border px-1 text-[10px] ${certBadgeClass(a.cert_color)}`}>{certIconGlyph(a.cert_icon)} {a.cert_type}</span>}
        </div>
      )}
      {item.isGroup && (
        <div className="mt-0.5 flex items-center gap-1 text-[11px]">
          <span>{a.building}</span>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: dot }} aria-hidden="true" />
          <span>{a.evaluator}</span>
        </div>
      )}
    </button>
  );
}

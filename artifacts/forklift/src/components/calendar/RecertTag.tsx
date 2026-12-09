import type { RecertDaySummary } from "@/calendar/calendarLogic";

export function RecertTag({ info }: { info: RecertDaySummary | undefined }) {
  if (!info || info.total === 0) return null;
  const shown = info.names.slice(0, 15).map((n) => `${n.name}${n.scheduled ? " (eval scheduled)" : ""}`);
  if (info.names.length > 15) shown.push(`+${info.names.length - 15} more`);
  const tip = `Recert due (${info.total}):\n${shown.join("\n")}`;
  return (
    <span title={tip} className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${info.allScheduled ? "bg-slate-100 text-slate-500 line-through" : "bg-amber-100 text-amber-900"}`}>
      {info.total} due
    </span>
  );
}

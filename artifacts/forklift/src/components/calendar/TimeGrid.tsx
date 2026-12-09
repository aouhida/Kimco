import {
  computeGridHours, layoutLanes, nowMinutesInTz, parseIsoDate,
  type CalView, type CalendarItem, type RecertDaySummary,
} from "@/calendar/calendarLogic";
import { EvalBlock } from "./EvalBlock";
import { RecertTag } from "./RecertTag";

interface Props {
  view: Extract<CalView, "day" | "week">;
  days: string[];
  items: CalendarItem[];
  todayIso: string;
  selectedApptId: string | null;
  myEvaluatorIds: Set<string>;
  conflictsByAppt: Map<string, string[]>;
  allEvaluatorIds: string[];
  recertByDay: Map<string, RecertDaySummary>;
  displayTz?: string;
  onSelect: (apptId: string) => void;
}

const HOUR_PX = 64;

function formatHour(h: number) {
  if (h === 0 || h === 24) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function dayHeader(iso: string) {
  const d = parseIsoDate(iso);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export function TimeGrid({
  view, days, items, todayIso, selectedApptId, myEvaluatorIds, conflictsByAppt, allEvaluatorIds, recertByDay, displayTz, onSelect,
}: Props) {
  const { startHour, endHour } = computeGridHours(items);
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const totalHeight = hours.length * HOUR_PX;
  const nowMin = nowMinutesInTz(displayTz);
  const nowTop = ((nowMin - startHour * 60) / 60) * HOUR_PX;
  const showNowLine = nowMin >= startHour * 60 && nowMin <= endHour * 60;

  // CAL-34: Day view has one column per group that has evals that day; 1 column when 0 or 1 group.
  const columns: { key: string; day: string; title: string; colItems: CalendarItem[] }[] = [];
  if (view === "day") {
    const day = days[0]!;
    const dayItems = items.filter((it) => it.primary.appt_date === day);
    const groupNames = [...new Set(dayItems.map((it) => it.primary.campus))].sort();
    if (groupNames.length > 1) {
      for (const g of groupNames) {
        columns.push({ key: `${day}-${g}`, day, title: `${dayHeader(day)} · ${g}`, colItems: dayItems.filter((it) => it.primary.campus === g) });
      }
    } else {
      columns.push({ key: day, day, title: dayHeader(day), colItems: dayItems });
    }
  } else {
    for (const day of days) {
      columns.push({ key: day, day, title: dayHeader(day), colItems: items.filter((it) => it.primary.appt_date === day) });
    }
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <div className="min-w-[640px]">
        <div className="grid border-b border-slate-200 bg-slate-50" style={{ gridTemplateColumns: `64px repeat(${columns.length}, minmax(0, 1fr))` }}>
          <div className="p-2 text-xs font-semibold text-slate-500">Time</div>
          {columns.map((col) => {
            const isToday = col.day === todayIso;
            const evalCount = col.colItems.reduce((sum, it) => sum + it.members.length, 0);
            return (
              <div key={col.key} className={`border-l border-slate-200 p-2 ${isToday ? "bg-sky-50 text-navy-900" : ""}`}>
                <div className="text-xs font-bold">{col.title}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                  <span>{evalCount} eval{evalCount === 1 ? "" : "s"}</span>
                  <RecertTag info={recertByDay.get(col.day)} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid" style={{ gridTemplateColumns: `64px repeat(${columns.length}, minmax(0, 1fr))` }}>
          <div className="relative" style={{ height: totalHeight }}>
            {hours.map((h, idx) => (
              <div key={h} style={{ top: idx * HOUR_PX, height: HOUR_PX }} className="absolute inset-x-0 border-t border-slate-100 pr-2 pt-1 text-right text-[11px] font-medium text-slate-500">
                {formatHour(h)}
              </div>
            ))}
          </div>

          {columns.map((col) => {
            const isToday = col.day === todayIso;
            const lanes = layoutLanes(col.colItems);
            return (
              <div key={col.key} className={`relative border-l border-slate-200 ${isToday ? "bg-sky-50/40" : ""}`} style={{ height: totalHeight }}>
                {hours.map((h, idx) => (
                  <div key={h} style={{ top: idx * HOUR_PX, height: HOUR_PX }} className="pointer-events-none absolute inset-x-0 border-t border-slate-100" />
                ))}
                {isToday && showNowLine && (
                  <div style={{ top: nowTop }} className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-red-600" aria-label="Current time">
                    <span className="absolute -left-1 -top-1.5 h-2.5 w-2.5 rounded-full bg-red-600" />
                  </div>
                )}
                {col.colItems.map((it) => {
                  const pos = lanes.get(it.key) ?? { lane: 0, lanes: 1 };
                  const top = ((it.startMin - startHour * 60) / 60) * HOUR_PX;
                  const height = (Math.max(30, it.durationMin) / 60) * HOUR_PX;
                  const widthPct = 100 / pos.lanes;
                  const leftPct = pos.lane * widthPct;
                  const conflicts = it.members.flatMap((m) => conflictsByAppt.get(m.id) ?? []);
                  const selected = it.members.some((m) => m.id === selectedApptId);
                  const isMine = it.members.some((m) => myEvaluatorIds.has(m.evaluator_id));
                  return (
                    <EvalBlock key={it.key} item={it} variant="full" selected={selected} isMine={isMine}
                      conflicts={[...new Set(conflicts)]} allEvaluatorIds={allEvaluatorIds} onSelect={onSelect}
                      style={{ top, height: Math.max(32, height - 2), left: `calc(${leftPct}% + 2px)`, width: `calc(${widthPct}% - 4px)`, zIndex: selected ? 15 : 10 }} />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

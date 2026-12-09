import { parseIsoDate, type CalendarItem, type RecertDaySummary } from "@/calendar/calendarLogic";
import { EvalBlock } from "./EvalBlock";
import { RecertTag } from "./RecertTag";

interface Props {
  days: string[];
  anchorDate: string;
  todayIso: string;
  items: CalendarItem[];
  selectedApptId: string | null;
  myEvaluatorIds: Set<string>;
  conflictsByAppt: Map<string, string[]>;
  allEvaluatorIds: string[];
  recertByDay: Map<string, RecertDaySummary>;
  onSelect: (apptId: string) => void;
  onOpenDay: (iso: string) => void;
}

const HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MonthGrid({
  days, anchorDate, todayIso, items, selectedApptId, myEvaluatorIds, conflictsByAppt, allEvaluatorIds, recertByDay, onSelect, onOpenDay,
}: Props) {
  const anchorMonth = parseIsoDate(anchorDate).getUTCMonth();

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <div className="grid min-w-[640px] grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-bold text-slate-700">
        {HEADERS.map((h) => <div key={h} className="p-2">{h}</div>)}
      </div>
      <div className="grid min-w-[640px] grid-cols-7 divide-x divide-y divide-slate-200">
        {days.map((day) => {
          const dt = parseIsoDate(day);
          const inMonth = dt.getUTCMonth() === anchorMonth;
          const isToday = day === todayIso;
          const dayItems = items.filter((it) => it.primary.appt_date === day);
          const shown = dayItems.slice(0, 3);
          const extra = dayItems.length - shown.length;
          const totalEvals = dayItems.reduce((s, i) => s + i.members.length, 0);
          return (
            <div key={day} className={`min-h-32 p-1.5 ${inMonth ? "bg-white" : "bg-slate-50 text-slate-400"} ${isToday ? "ring-2 ring-inset ring-navy-800" : ""}`}>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                <button type="button" onClick={() => onOpenDay(day)}
                  className={`min-h-7 min-w-7 rounded px-1.5 text-xs font-bold hover:bg-slate-200 focus:outline-none focus:ring-2 focus:ring-navy-700 ${isToday ? "bg-navy-900 text-white hover:bg-navy-800" : ""}`}>
                  {dt.getUTCDate()}
                </button>
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  {totalEvals > 0 && <span>{totalEvals}</span>}
                  <RecertTag info={recertByDay.get(day)} />
                </div>
              </div>
              <div className="space-y-1">
                {shown.map((it) => {
                  const conflicts = [...new Set(it.members.flatMap((m) => conflictsByAppt.get(m.id) ?? []))];
                  const selected = it.members.some((m) => m.id === selectedApptId);
                  const isMine = it.members.some((m) => myEvaluatorIds.has(m.evaluator_id));
                  return <EvalBlock key={it.key} item={it} variant="compact" selected={selected} isMine={isMine}
                    conflicts={conflicts} allEvaluatorIds={allEvaluatorIds} onSelect={onSelect} />;
                })}
                {extra > 0 && (
                  <button type="button" onClick={() => onOpenDay(day)}
                    className="w-full rounded px-1 py-0.5 text-left text-xs font-semibold text-navy-800 hover:underline focus:outline-none focus:ring-2 focus:ring-navy-700">
                    +{extra} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

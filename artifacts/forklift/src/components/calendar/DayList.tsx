import { parseIsoDate, type CalendarItem, type RecertDaySummary } from "@/calendar/calendarLogic";
import { EvalBlock } from "./EvalBlock";
import { RecertTag } from "./RecertTag";

interface Props {
  days: string[];
  items: CalendarItem[];
  todayIso: string;
  selectedApptId: string | null;
  myEvaluatorIds: Set<string>;
  conflictsByAppt: Map<string, string[]>;
  allEvaluatorIds: string[];
  recertByDay: Map<string, RecertDaySummary>;
  onSelect: (apptId: string) => void;
}

export function DayList({ days, items, todayIso, selectedApptId, myEvaluatorIds, conflictsByAppt, allEvaluatorIds, recertByDay, onSelect }: Props) {
  return (
    <div className="space-y-3">
      {days.map((day) => {
        const dayItems = items.filter((it) => it.primary.appt_date === day);
        const label = parseIsoDate(day).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
        const isToday = day === todayIso;
        return (
          <section key={day} className={`card space-y-2 p-3 ${isToday ? "border-navy-700 bg-sky-50/40" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900">{label}{isToday ? " (Today)" : ""}</h3>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span>{dayItems.reduce((s, i) => s + i.members.length, 0)} evals</span>
                <RecertTag info={recertByDay.get(day)} />
              </div>
            </div>
            {dayItems.length === 0 ? (
              <p className="text-sm text-slate-500">No evals scheduled.</p>
            ) : (
              <div className="space-y-2">
                {dayItems.map((it) => {
                  const conflicts = [...new Set(it.members.flatMap((m) => conflictsByAppt.get(m.id) ?? []))];
                  const selected = it.members.some((m) => m.id === selectedApptId);
                  const isMine = it.members.some((m) => myEvaluatorIds.has(m.evaluator_id));
                  return <EvalBlock key={it.key} item={it} variant="list" selected={selected} isMine={isMine}
                    conflicts={conflicts} allEvaluatorIds={allEvaluatorIds} onSelect={onSelect} />;
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

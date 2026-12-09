import { useEffect, useState } from "react";
import { getMiniMonthCells, parseIsoDate } from "@/calendar/calendarLogic";

interface Props {
  anchorDate: string;
  todayIso: string;
  shadedDays: Set<string>;
  onSelectDate: (iso: string) => void;
}

const HEADERS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function MiniMonth({ anchorDate, todayIso, shadedDays, onSelectDate }: Props) {
  const init = parseIsoDate(anchorDate);
  const [ym, setYm] = useState({ y: init.getUTCFullYear(), m: init.getUTCMonth() });

  useEffect(() => {
    const d = parseIsoDate(anchorDate);
    setYm({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  }, [anchorDate]);

  const cells = getMiniMonthCells(ym.y, ym.m);
  const label = new Date(Date.UTC(ym.y, ym.m, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const step = (delta: -1 | 1) => {
    const d = new Date(Date.UTC(ym.y, ym.m + delta, 1));
    setYm({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  };

  return (
    <section className="card space-y-2 p-3" aria-label="Mini month">
      <div className="flex items-center justify-between">
        <button type="button" className="min-h-9 min-w-9 rounded hover:bg-slate-100" aria-label="Previous month" onClick={() => step(-1)}>‹</button>
        <span className="text-sm font-bold">{label}</span>
        <button type="button" className="min-h-9 min-w-9 rounded hover:bg-slate-100" aria-label="Next month" onClick={() => step(1)}>›</button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
        {HEADERS.map((h) => <div key={h} className="py-1 font-semibold text-slate-500">{h}</div>)}
        {cells.map((c) => {
          const isToday = c.date === todayIso;
          const isShaded = shadedDays.has(c.date);
          const dayNum = Number(c.date.slice(-2));
          return (
            <button key={c.date} type="button" onClick={() => onSelectDate(c.date)}
              aria-label={c.date} aria-current={isToday ? "date" : undefined}
              className={`min-h-8 rounded text-xs font-medium focus:outline-none focus:ring-2 focus:ring-navy-700 ${
                isToday ? "bg-navy-900 font-bold text-white" : isShaded ? "bg-sky-100 font-semibold text-navy-900" : c.inMonth ? "text-slate-900 hover:bg-slate-100" : "text-slate-400 hover:bg-slate-50"
              }`}>
              {dayNum}
            </button>
          );
        })}
      </div>
    </section>
  );
}

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { plainMessage } from "@/lib/errors";
import { appointmentsApi, type Appt } from "@/data/appointments";
import { ApptPanel, STATUS, fmtTime, useAppt } from "./ApptPanel";

type View = "day" | "week" | "month";
const iso = (d: Date) => d.toLocaleDateString("en-CA");
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const parse = (s: string) => new Date(`${s}T12:00:00`);

function range(view: View, anchor: Date): [Date, Date] {
  if (view === "day") return [anchor, anchor];
  if (view === "week") { const s = addDays(anchor, -anchor.getDay()); return [s, addDays(s, 6)]; }
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12), last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12);
  return [addDays(first, -first.getDay()), addDays(last, 6 - last.getDay())];
}

export function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const apptId = params.get("appt");
  const [from, to] = range(view, anchor);
  const list = useQuery({ queryKey: ["appts", iso(from), iso(to)], queryFn: () => appointmentsApi.range(iso(from), iso(to)) });
  const deep = useAppt(apptId);
  const selected: Appt | null = list.data?.find((a) => a.id === apptId) ?? deep.data ?? null;
  const byDay = useMemo(() => { const m = new Map<string, Appt[]>(); list.data?.forEach((a) => m.set(a.appt_date, [...(m.get(a.appt_date) ?? []), a])); return m; }, [list.data]);
  const step = (n: number) => setAnchor((d) => view === "month" ? new Date(d.getFullYear(), d.getMonth() + n, 1, 12) : addDays(d, n * (view === "week" ? 7 : 1)));
  const open = (a: Appt) => setParams({ appt: a.id });

  const days: Date[] = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const title = view === "month" ? anchor.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : view === "day" ? anchor.toLocaleDateString(undefined, { dateStyle: "full" }) : `${from.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${to.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;

  const Item = ({ a }: { a: Appt }) => (
    <button type="button" onClick={() => open(a)} className="flex min-h-11 w-full flex-wrap items-center gap-x-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:bg-slate-50">
      <span className="font-semibold">{fmtTime(a.appt_time)}</span><span>{a.first_name} {a.last_name}</span><span className="text-slate-600">{a.building}</span>
      <span className={`badge ${STATUS[a.status]?.[1] ?? "badge-off"}`}>{STATUS[a.status]?.[0] ?? a.status}</span>
    </button>);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-secondary" onClick={() => step(-1)} aria-label="Previous">‹</button>
        <button className="btn btn-secondary" onClick={() => setAnchor(new Date())}>Today</button>
        <button className="btn btn-secondary" onClick={() => step(1)} aria-label="Next">›</button>
        <h2 className="mx-2 text-lg font-bold">{title}</h2>
        <div className="ml-auto flex gap-1" role="group" aria-label="View">{(["day", "week", "month"] as View[]).map((v) => <button key={v} className={`btn ${view === v ? "btn-primary" : "btn-secondary"}`} aria-pressed={view === v} onClick={() => setView(v)}>{v[0]!.toUpperCase() + v.slice(1)}</button>)}</div>
      </div>
      {list.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(list.error)}</p>}

      {selected && <ApptPanel key={selected.id + selected.status} a={selected} onClose={() => setParams({})} />}

      {view === "month" ? (
        <div className="grid grid-cols-7 gap-1 text-xs sm:text-sm" role="grid" aria-label="Month">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="p-1 text-center font-semibold" role="columnheader">{d}</div>)}
          {days.map((d) => { const items = byDay.get(iso(d)) ?? []; return (
            <button key={iso(d)} type="button" role="gridcell" onClick={() => { setAnchor(d); setView("day"); }}
              className={`min-h-16 rounded border p-1 text-left ${d.getMonth() === anchor.getMonth() ? "bg-white" : "bg-slate-100 text-slate-600"} ${iso(d) === iso(new Date()) ? "border-navy-700 border-2" : "border-slate-200"}`}>
              <span className="font-semibold">{d.getDate()}</span>{items.length > 0 && <span className="mt-1 block rounded bg-navy-100 px-1 font-semibold text-navy-900">{items.length} eval{items.length > 1 ? "s" : ""}</span>}
            </button>); })}
        </div>
      ) : (
        <div className="space-y-4">{days.map((d) => { const items = byDay.get(iso(d)) ?? []; return (
          <section key={iso(d)} aria-label={d.toDateString()}>
            <h3 className="mb-1 font-bold">{d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</h3>
            {items.length === 0 ? <p className="text-sm text-slate-600">Nothing scheduled.</p> : <div className="space-y-1">{items.map((a) => <Item key={a.id} a={a} />)}</div>}
          </section>); })}</div>
      )}
      {view === "month" && selected == null && <p className="text-sm text-slate-600">Choose a day to see its evals.</p>}
      <span className="sr-only">{parse(iso(anchor)).toDateString()}</span>
    </div>
  );
}

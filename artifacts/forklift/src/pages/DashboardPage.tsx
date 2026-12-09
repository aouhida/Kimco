import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { reportsApi, type PersonStatus } from "@/data/reports";
import { EidLink } from "@/components/employees/EidLink";

type TileKey = "active" | "current" | "due" | "nocert" | "expired" | "test" | "photo" | "print";

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString("en-CA"); };

export function DashboardPage() {
  const { can } = useAuth();
  const people = useQuery({ queryKey: ["dash-people"], queryFn: reportsApi.peopleStatus });
  const recent = useQuery({ queryKey: ["dash-evals"], queryFn: () => reportsApi.evalLog(daysAgo(30)), enabled: can("dash_activity") >= 1 && can("report_activity") >= 1 });
  const [campus, setCampus] = useState("");
  const [building, setBuilding] = useState("");
  const [selected, setSelected] = useState<TileKey | null>(null);
  const [windowDays, setWindowDays] = useState(60);

  const active = useMemo(() => (people.data ?? []).filter((p) => p.employee_status === "active"), [people.data]);
  const campuses = useMemo(() => [...new Set(active.map((p) => p.campus).filter(Boolean) as string[])].sort(), [active]);
  const buildings = useMemo(() => [...new Set(active.filter((p) => !campus || p.campus === campus).map((p) => p.building).filter(Boolean) as string[])].sort(), [active, campus]);
  const filtered = useMemo(() => active.filter((p) => (!campus || p.campus === campus) && (!building || p.building === building)), [active, campus, building]);

  const buckets: Record<TileKey, PersonStatus[]> = useMemo(() => ({
    active: filtered,
    current: filtered.filter((p) => p.cert_status === "Current"),
    due: filtered.filter((p) => p.cert_status === "Recert due"),
    nocert: filtered.filter((p) => p.active_lines === 0),
    expired: filtered.filter((p) => p.expired_lines > 0),
    test: filtered.filter((p) => !p.has_test),
    photo: filtered.filter((p) => !p.has_photo),
    print: filtered.filter((p) => p.active_lines > 0 && !p.last_printed),
  }), [filtered]);

  const allTiles: { key: TileKey; perm: string; label: string; desc: string; tone: string }[] = [
    { key: "active", perm: "dash_kpi_active", label: "Active employees", desc: "Active people in your scope", tone: "border-slate-300" },
    { key: "current", perm: "dash_kpi_current", label: "Current", desc: "Certified with no recert due soon", tone: "border-emerald-500" },
    { key: "due", perm: "dash_kpi_due", label: "Recert due", desc: "Active cert expiring within alert window", tone: "border-amber-500" },
    { key: "nocert", perm: "dash_kpi_nocert", label: "No active certs", desc: "Active people with zero active certs", tone: "border-slate-400" },
    { key: "expired", perm: "dash_kpi_expired", label: "Expired equipment", desc: "Have one or more expired machine certs", tone: "border-red-500" },
    { key: "test", perm: "dash_kpi_test", label: "Missing required test", desc: "No passing required test on file", tone: "border-amber-400" },
    { key: "photo", perm: "dash_kpi_photo", label: "Missing photo", desc: "No badge photo uploaded yet", tone: "border-amber-400" },
    { key: "print", perm: "dash_kpi_print", label: "Badge never printed", desc: "Certified but badge has not been printed", tone: "border-sky-500" },
  ];
  const tiles = allTiles.filter((t) => can(t.perm) >= 1);

  const upcoming = useMemo(() => filtered
    .filter((p) => p.expires_on && p.days_left !== null && p.days_left <= windowDays)
    .sort((a, b) => (a.days_left ?? 9999) - (b.days_left ?? 9999)), [filtered, windowDays]);

  const evalSummary = useMemo(() => {
    const rows = (recent.data ?? []).filter((e) => (!campus || e.campus === campus) && (!building || e.building === building));
    const passed = rows.filter((e) => e.passed).length;
    return { total: rows.length, passed, failed: rows.length - passed, rows: rows.slice(0, 15) };
  }, [recent.data, campus, building]);

  const printDash = () => { void reportsApi.logPrint("dashboard"); window.print(); };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 no-print">
        <div className="min-w-48"><label className="label" htmlFor="d-c">Group / Campus</label>
          <select id="d-c" className="field" value={campus} onChange={(e) => { setCampus(e.target.value); setBuilding(""); }}>
            <option value="">All groups</option>{campuses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></div>
        <div className="min-w-44"><label className="label" htmlFor="d-b">Location</label>
          <select id="d-b" className="field" value={building} onChange={(e) => setBuilding(e.target.value)}>
            <option value="">All locations</option>{buildings.map((b) => <option key={b} value={b}>{b}</option>)}
          </select></div>
        <button type="button" className="btn btn-secondary ml-auto" onClick={printDash}>Print dashboard</button>
      </div>

      {people.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(people.error)}</p>}
      {people.isLoading && <p role="status">Loading dashboard…</p>}

      <section aria-label="Summary tiles" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => {
          const activeTile = selected === t.key;
          return (
            <button key={t.key} type="button" onClick={() => setSelected(activeTile ? null : t.key)}
              className={`card text-left border-l-4 ${t.tone} transition ${activeTile ? "ring-2 ring-navy-700 bg-slate-50" : "hover:bg-slate-50"}`}>
              <div className="text-3xl font-bold text-slate-900">{buckets[t.key].length}</div>
              <div className="font-semibold text-slate-900">{t.label}</div>
              <div className="text-xs text-slate-600">{t.desc}</div>
            </button>);
        })}
      </section>

      {selected && (
        <section className="card space-y-2" aria-label="Selected tile list">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">{tiles.find((t) => t.key === selected)?.label} ({buckets[selected].length})</h2>
            <button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>Close list</button>
          </div>
          {buckets[selected].length === 0 ? <p className="text-sm text-slate-600">No people match this tile.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200"><th className="py-2 pr-3">Person</th><th className="py-2 pr-3">EID</th><th className="py-2 pr-3">Location</th><th className="py-2 pr-3">Status</th><th className="py-2">Expires</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{buckets[selected].slice(0, 100).map((p) => (
                <tr key={p.employee_id}><td className="py-2 pr-3 font-medium">{p.first_name} {p.last_name}</td><td className="py-2 pr-3"><EidLink employeeId={p.employee_id} eid={p.bullhorn_id} /></td>
                  <td className="py-2 pr-3">{p.building ?? "—"}</td><td className="py-2 pr-3">{p.cert_status ?? "—"}</td><td className="py-2">{p.expires_on ?? "—"}</td></tr>))}</tbody>
            </table></div>)}
        </section>)}

      {can("dash_recert_list") >= 1 && (
        <section className="card space-y-3" aria-label="Recert coming up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">Recert coming up ({upcoming.length})</h2>
            <div className="flex items-center gap-2"><label className="text-sm font-semibold" htmlFor="d-win">Window</label>
              <select id="d-win" className="field w-36" value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))}>
                <option value={30}>Next 30 days</option><option value={60}>Next 60 days</option><option value={90}>Next 90 days</option>
              </select></div>
          </div>
          {upcoming.length === 0 ? <p className="text-sm text-slate-600">No certifications expiring in the next {windowDays} days.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200"><th className="py-2 pr-3">Person</th><th className="py-2 pr-3">EID</th><th className="py-2 pr-3">Certified at</th><th className="py-2 pr-3">Expires</th><th className="py-2 pr-3">Days left</th>{can("schedule") >= 1 && <th className="py-2 no-print" />}</tr></thead>
              <tbody className="divide-y divide-slate-100">{upcoming.slice(0, 50).map((p) => (
                <tr key={p.employee_id}><td className="py-2 pr-3 font-medium">{p.first_name} {p.last_name}</td><td className="py-2 pr-3"><EidLink employeeId={p.employee_id} eid={p.bullhorn_id} /></td>
                  <td className="py-2 pr-3">{p.bldg_list || p.building || "—"}</td><td className="py-2 pr-3">{p.expires_on}</td>
                  <td className="py-2 pr-3"><span className={`badge ${(p.days_left ?? 0) <= 0 ? "badge-bad" : "badge-warn"}`}>{p.days_left}d</span></td>
                  {can("schedule") >= 1 && <td className="py-2 no-print"><Link className="btn btn-secondary" to="/schedule">Schedule</Link></td>}
                </tr>))}</tbody>
            </table></div>)}
        </section>)}

      {can("dash_activity") >= 1 && can("report_activity") >= 1 && (
        <section className="card space-y-2" aria-label="Last 30 days activity">
          <h2 className="font-bold">Last 30 days eval activity</h2>
          <p className="text-sm text-slate-700">{evalSummary.total} evals recorded ({evalSummary.passed} pass, {evalSummary.failed} fail).</p>
          {evalSummary.rows.length > 0 && (
            <ul className="divide-y divide-slate-100 text-sm">{evalSummary.rows.map((e) => (
              <li key={e.eval_id} className="flex flex-wrap items-center gap-x-3 py-1.5">
                <span className="font-semibold">{e.eval_date}</span><span>{e.first_name} {e.last_name}</span><span>{e.building}</span>
                <span>{e.equipment_type} · {e.brand}</span>
                <span className={`badge ${e.passed ? "badge-ok" : "badge-bad"}`}>{e.passed ? "Pass" : "Fail"}</span>
                <span className="text-slate-600">{e.evaluator}</span>
              </li>))}</ul>)}
        </section>)}
    </div>
  );
}

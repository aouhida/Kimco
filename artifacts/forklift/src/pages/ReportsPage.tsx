import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { reportsApi, type FullCertRow } from "@/data/reports";
import type { PersonRow } from "@/data/roster";
import { ScheduleEvalDialog } from "@/components/calendar/ScheduleEvalDialog";
import { EidLink } from "@/components/employees/EidLink";

type Tab = "certified" | "matrix" | "due" | "gaps" | "activity";

function saveBook(sheets: { name: string; aoa: (string | number)[][]; merges?: XLSX.Range[] }[], filename: string) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.aoa);
    if (s.merges?.length) ws["!merges"] = s.merges;
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

export function ReportsPage() {
  const { can } = useAuth();
  const allTabs: { key: Tab; label: string; ok: boolean }[] = [
    { key: "certified", label: "Certified operators", ok: can("report_certified") >= 1 },
    { key: "matrix", label: "Driver matrix", ok: can("report_certified") >= 1 },
    { key: "due", label: "Recert due & expired", ok: can("report_due") >= 1 },
    { key: "gaps", label: "Gaps", ok: can("report_gaps") >= 1 },
    { key: "activity", label: "Eval activity", ok: can("report_activity") >= 1 },
  ];
  const tabs = allTabs.filter((t) => t.ok);

  const [params, setParams] = useSearchParams();
  const initialTab = params.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(initialTab && tabs.some((t) => t.key === initialTab) ? initialTab : (tabs[0]?.key ?? "certified"));
  const [subFilter, setSubFilter] = useState<string>(params.get("filter") ?? "");
  const [bldgFilter, setBldgFilter] = useState<string[]>(() => (params.get("b") ?? "").split(",").filter(Boolean));
  useEffect(() => {
    const t = params.get("tab") as Tab | null;
    if (t && tabs.some((x) => x.key === t)) setTab(t);
    setSubFilter(params.get("filter") ?? "");
    setBldgFilter((params.get("b") ?? "").split(",").filter(Boolean));
  }, [params]);
  const [showDates, setShowDates] = useState(false);
  const [onlyGaps, setOnlyGaps] = useState(true);
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [schedPerson, setSchedPerson] = useState<PersonRow | null>(null);

  const certs = useQuery({ queryKey: ["rep-certs"], queryFn: reportsApi.certifications, enabled: tab === "certified" || tab === "matrix" || tab === "due" });
  const people = useQuery({ queryKey: ["dash-people"], queryFn: reportsApi.peopleStatus, enabled: tab === "due" || tab === "gaps" });
  const evals = useQuery({ queryKey: ["rep-evals", from, to], queryFn: () => reportsApi.evalLog(from || undefined, to || undefined), enabled: tab === "activity" });

  const activeCerts = useMemo(() => (certs.data ?? []).filter((c) => c.status === "Active" || c.status === "Expiring"), [certs.data]);
  const summaryGrid = useMemo(() => {
    const bldgs = [...new Set(activeCerts.map((c) => c.cert_building))].sort();
    const types = [...new Set(activeCerts.map((c) => c.equipment_type))].sort();
    const map = new Map<string, number>();
    for (const c of activeCerts) { const k = `${c.equipment_type}\0${c.cert_building}`; map.set(k, (map.get(k) ?? 0) + 1); }
    return { bldgs, types, map };
  }, [activeCerts]);

  const matrix = useMemo(() => {
    const rows = certs.data ?? [];
    const colsMap = new Map<string, Set<string>>();
    const empMap = new Map<string, { name: string; eid: number; cells: Map<string, FullCertRow> }>();
    for (const c of rows) {
      if (!colsMap.has(c.cert_building)) colsMap.set(c.cert_building, new Set());
      colsMap.get(c.cert_building)!.add(c.equipment_type);
      if (!empMap.has(c.employee_id)) empMap.set(c.employee_id, { name: `${c.last_name}, ${c.first_name}`, eid: c.bullhorn_id, cells: new Map() });
      const key = `${c.cert_building}\0${c.equipment_type}`;
      const prev = empMap.get(c.employee_id)!.cells.get(key);
      if (!prev || c.expires_on > prev.expires_on) empMap.get(c.employee_id)!.cells.set(key, c);
    }
    const groups = [...colsMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([b, s]) => ({ building: b, types: [...s].sort() }));
    const emps = [...empMap.values()].sort((a, b) => a.name.localeCompare(b.name));
    return { groups, emps };
  }, [certs.data]);

  const exportCertified = () => {
    const s1 = [["Equipment type", ...summaryGrid.bldgs, "Total"], ...summaryGrid.types.map((t) => {
      const vals = summaryGrid.bldgs.map((b) => summaryGrid.map.get(`${t}\0${b}`) ?? 0);
      return [t, ...vals, vals.reduce((a, b) => a + b, 0)];
    })];
    const s2 = [["EID", "Name", "Location", "Group", "Equipment", "Brand", "Attachment", "Power", "Issued", "Expires", "Status", "Certifier"],
      ...activeCerts.map((c) => [c.bullhorn_id, `${c.first_name} ${c.last_name}`, c.cert_building, c.cert_campus, c.equipment_type, c.brand, c.attachment, c.power_train, c.issued_on, c.expires_on, c.status, c.evaluator])];
    saveBook([{ name: "Summary", aoa: s1 }, { name: "Certifications", aoa: s2 }], "certified-operators.xlsx");
  };

  const exportMatrix = () => {
    const r0: (string | number)[] = ["Employee", "EID"];
    const r1: (string | number)[] = ["", ""];
    const merges: XLSX.Range[] = [];
    let col = 2;
    for (const g of matrix.groups) {
      r0.push(g.building, ...Array(g.types.length - 1).fill(""));
      if (g.types.length > 1) merges.push({ s: { r: 0, c: col }, e: { r: 0, c: col + g.types.length - 1 } });
      for (const t of g.types) r1.push(t);
      col += g.types.length;
    }
    const body = matrix.emps.map((e) => {
      const row: (string | number)[] = [e.name, e.eid];
      for (const g of matrix.groups) for (const t of g.types) {
        const c = e.cells.get(`${g.building}\0${t}`);
        row.push(!c ? "" : showDates ? c.expires_on : c.status === "Expired" ? "Expired" : "✓");
      }
      return row;
    });
    saveBook([{ name: "Driver matrix", aoa: [r0, r1, ...body], merges }], "driver-matrix.xlsx");
  };

  const bldgSet = useMemo(() => (bldgFilter.length > 0 ? new Set(bldgFilter) : null), [bldgFilter]);
  const duePeople = useMemo(() => (people.data ?? [])
    .filter((p) => p.employee_status === "active" && (!bldgSet || (!!p.home_building_id && bldgSet.has(p.home_building_id))))
    .filter((p) => subFilter === "expired" ? p.expired_lines > 0 : (p.cert_status === "Recert due" || p.expired_lines > 0))
    .sort((a, b) => (a.days_left ?? 9999) - (b.days_left ?? 9999)), [people.data, bldgSet, subFilter]);
  const gapPeople = useMemo(() => (people.data ?? [])
    .filter((p) => p.employee_status === "active" && (!bldgSet || (!!p.home_building_id && bldgSet.has(p.home_building_id))))
    .filter((p) => {
      if (subFilter === "nocert") return p.active_lines === 0;
      if (subFilter === "test") return !p.has_test;
      if (subFilter === "photo") return !p.has_photo;
      if (subFilter === "print") return p.active_lines > 0 && !p.last_printed;
      return !onlyGaps || !p.has_test || !p.has_photo || p.active_lines === 0 || (p.active_lines > 0 && !p.last_printed);
    }), [people.data, bldgSet, subFilter, onlyGaps]);

  const err = certs.error ?? people.error ?? evals.error;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist">{tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={tab === t.key} type="button"
          className={`btn ${tab === t.key ? "btn-primary" : "btn-secondary"}`} onClick={() => setTab(t.key)}>{t.label}</button>))}</div>
      {(subFilter || bldgFilter.length > 0) && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-navy-900"><span className="font-semibold">Filtered from Dashboard{subFilter ? `: ${subFilter}` : ""}{bldgFilter.length > 0 ? ` (${bldgFilter.length} location${bldgFilter.length === 1 ? "" : "s"})` : ""}</span><button type="button" className="underline font-semibold" onClick={() => { setSubFilter(""); setBldgFilter([]); setParams({}); }}>Clear filter</button></div>}
      {err && <p role="alert" className="font-semibold text-red-800">{plainMessage(err)}</p>}

      {tab === "certified" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between"><h2 className="font-bold">Equipment type by location ({activeCerts.length} active certs)</h2>
            <button type="button" className="btn btn-primary" onClick={exportCertified}>Export Excel</button></div>
          <div className="card overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200"><th className="py-2 pr-3">Equipment type</th>{summaryGrid.bldgs.map((b) => <th key={b} className="py-2 px-2 text-right">{b}</th>)}<th className="py-2 pl-3 text-right">Total</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{summaryGrid.types.map((t) => {
              const vals = summaryGrid.bldgs.map((b) => summaryGrid.map.get(`${t}\0${b}`) ?? 0);
              return <tr key={t}><td className="py-2 pr-3 font-medium">{t}</td>{vals.map((v, i) => <td key={i} className="py-2 px-2 text-right">{v || "—"}</td>)}<td className="py-2 pl-3 text-right font-semibold">{vals.reduce((a, b) => a + b, 0)}</td></tr>;
            })}</tbody>
          </table></div>
        </div>)}

      {tab === "matrix" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={showDates} onChange={(e) => setShowDates(e.target.checked)} />Show expiry dates</label>
            <button type="button" className="btn btn-primary ml-auto" onClick={exportMatrix}>Export Excel</button>
          </div>
          <div className="card overflow-x-auto"><table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-300"><th rowSpan={2} className="py-2 pr-3">Person</th><th rowSpan={2} className="py-2 pr-3">EID</th>
                {matrix.groups.map((g) => <th key={g.building} colSpan={g.types.length} className="border-l border-slate-200 px-2 py-1 text-center font-bold">{g.building}</th>)}</tr>
              <tr className="border-b border-slate-300">{matrix.groups.flatMap((g) => g.types.map((t) => <th key={`${g.building}-${t}`} className="border-l border-slate-100 px-2 py-1 font-medium">{t}</th>))}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">{matrix.emps.map((e) => (
              <tr key={e.eid}><td className="py-1.5 pr-3 font-medium whitespace-nowrap">{e.name}</td><td className="py-1.5 pr-3">{e.eid}</td>
                {matrix.groups.flatMap((g) => g.types.map((t) => {
                  const c = e.cells.get(`${g.building}\0${t}`);
                  const cls = !c ? "" : c.status === "Expired" ? "bg-red-100 text-red-900 font-semibold" : c.status === "Expiring" ? "bg-amber-100 text-amber-900 font-semibold" : "bg-emerald-50 text-emerald-900 font-semibold";
                  return <td key={`${g.building}-${t}`} className={`border-l border-slate-100 px-2 py-1.5 text-center whitespace-nowrap ${cls}`}>{!c ? "" : showDates ? c.expires_on : c.status === "Expired" ? "Exp" : "✓"}</td>;
                }))}</tr>))}</tbody>
          </table></div>
        </div>)}

      {tab === "due" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between"><h2 className="font-bold">Recert due and expired ({duePeople.length})</h2>
            <button type="button" className="btn btn-primary" onClick={() => saveBook([{ name: "Recert due", aoa: [["EID", "Name", "Location", "Status", "Expires", "Days left", "Expired lines"], ...duePeople.map((p) => [p.bullhorn_id, `${p.first_name} ${p.last_name}`, p.bldg_list ?? p.building ?? "", p.cert_status ?? "", p.expires_on ?? "", p.days_left ?? "", p.expired_lines])] }], "recert-due.xlsx")}>Export Excel</button></div>
          <div className="card overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200"><th className="py-2 pr-3">Person</th><th className="py-2 pr-3">EID</th><th className="py-2 pr-3">Location</th><th className="py-2 pr-3">Expires</th><th className="py-2 pr-3">Expired lines</th>{can("schedule") >= 1 && <th className="py-2" />}</tr></thead>
            <tbody className="divide-y divide-slate-100">{duePeople.map((p) => (
              <tr key={p.employee_id}><td className="py-2 pr-3 font-medium">{p.first_name} {p.last_name}</td><td className="py-2 pr-3"><EidLink employeeId={p.employee_id} eid={p.bullhorn_id} /></td>
                <td className="py-2 pr-3">{p.bldg_list ?? p.building ?? "—"}</td><td className="py-2 pr-3">{p.expires_on ?? "—"}{p.days_left != null ? ` (${p.days_left}d)` : ""}</td>
                <td className="py-2 pr-3">{p.expired_lines}</td>{can("schedule") >= 1 && <td className="py-2"><button type="button" className="btn btn-secondary" onClick={() => setSchedPerson({ employee_id: p.employee_id, bullhorn_id: p.bullhorn_id, first_name: p.first_name, last_name: p.last_name, employee_status: p.employee_status, building: p.building, campus: p.campus, cert_status: p.cert_status, expires_on: p.expires_on, days_left: p.days_left, bldg_list: p.bldg_list, home_building_id: null })}>Schedule</button></td>}</tr>))}</tbody>
          </table></div>
        </div>)}

      {tab === "gaps" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={onlyGaps} onChange={(e) => setOnlyGaps(e.target.checked)} />Only people with gaps</label>
            <button type="button" className="btn btn-primary ml-auto" onClick={() => saveBook([{ name: "Gaps", aoa: [["EID", "Name", "Location", "Required test", "Photo", "Active certs", "Badge printed"], ...gapPeople.map((p) => [p.bullhorn_id, `${p.first_name} ${p.last_name}`, p.building ?? "", p.has_test ? "Yes" : "Missing", p.has_photo ? "Yes" : "Missing", p.active_lines, p.last_printed ? "Yes" : "Never"])] }], "gaps.xlsx")}>Export Excel</button>
          </div>
          <div className="card overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200"><th className="py-2 pr-3">Person</th><th className="py-2 pr-3">EID</th><th className="py-2 pr-3">Test</th><th className="py-2 pr-3">Photo</th><th className="py-2 pr-3">Active certs</th><th className="py-2">Badge</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{gapPeople.map((p) => (
              <tr key={p.employee_id}><td className="py-2 pr-3 font-medium">{p.first_name} {p.last_name}</td><td className="py-2 pr-3"><EidLink employeeId={p.employee_id} eid={p.bullhorn_id} /></td>
                <td className="py-2 pr-3"><span className={`badge ${p.has_test ? "badge-ok" : "badge-warn"}`}>{p.has_test ? "On file" : "Missing"}</span></td>
                <td className="py-2 pr-3"><span className={`badge ${p.has_photo ? "badge-ok" : "badge-warn"}`}>{p.has_photo ? "On file" : "Missing"}</span></td>
                <td className="py-2 pr-3">{p.active_lines}</td>
                <td className="py-2">{p.last_printed ? new Date(p.last_printed).toLocaleDateString() : "Never"}</td></tr>))}</tbody>
          </table></div>
        </div>)}

      {tab === "activity" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div><label className="label" htmlFor="ea-f">From</label><input id="ea-f" type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><label className="label" htmlFor="ea-t">To</label><input id="ea-t" type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            <button type="button" className="btn btn-primary ml-auto" onClick={() => saveBook([{ name: "Eval activity", aoa: [["Date", "EID", "Name", "Location", "Equipment", "Brand", "Attachment", "Power", "Result", "Certifier", "Cert type", "Notes"], ...(evals.data ?? []).map((e) => [e.eval_date, e.bullhorn_id, `${e.first_name} ${e.last_name}`, e.building, e.equipment_type, e.brand, e.attachment, e.power_train, e.passed ? "Pass" : "Fail", e.evaluator, e.cert_type ?? "", e.notes ?? ""])] }], "eval-activity.xlsx")}>Export Excel</button>
          </div>
          <div className="card overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Person</th><th className="py-2 pr-3">Location</th><th className="py-2 pr-3">Equipment</th><th className="py-2 pr-3">Result</th><th className="py-2 pr-3">Certifier</th><th className="py-2">Notes</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{(evals.data ?? []).map((e) => (
              <tr key={e.eval_id}><td className="py-2 pr-3 whitespace-nowrap">{e.eval_date}</td><td className="py-2 pr-3">{e.first_name} {e.last_name} ({e.bullhorn_id})</td>
                <td className="py-2 pr-3">{e.building}</td><td className="py-2 pr-3">{e.equipment_type} · {e.brand} · {e.attachment} · {e.power_train}</td>
                <td className="py-2 pr-3"><span className={`badge ${e.passed ? "badge-ok" : "badge-bad"}`}>{e.passed ? "Pass" : "Fail"}</span></td>
                <td className="py-2 pr-3">{e.evaluator}</td><td className="py-2 text-slate-700">{e.notes ?? e.correction_reason ?? ""}</td></tr>))}</tbody>
          </table></div>
        </div>)}
      <ScheduleEvalDialog open={!!schedPerson} initialPerson={schedPerson} onClose={() => setSchedPerson(null)} />
    </div>
  );
}

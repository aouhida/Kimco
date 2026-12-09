import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { reportsApi, type ActivityRow } from "@/data/reports";

function diffKeys(oldRow: Record<string, unknown> | null, newRow: Record<string, unknown> | null) {
  const keys = new Set([...Object.keys(oldRow ?? {}), ...Object.keys(newRow ?? {})]);
  const out: { k: string; before: string; after: string }[] = [];
  for (const k of keys) {
    const a = oldRow?.[k], b = newRow?.[k];
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ k, before: a == null ? "—" : String(typeof a === "object" ? JSON.stringify(a) : a), after: b == null ? "—" : String(typeof b === "object" ? JSON.stringify(b) : b) });
  }
  return out;
}

export function ActivityPage() {
  const [params] = useSearchParams();
  const list = useQuery({ queryKey: ["activity-log"], queryFn: reportsApi.activity });
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [table, setTable] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    const pq = params.get("q");
    if (pq !== null) setQ(pq);
  }, [params]);

  const tables = useMemo(() => [...new Set((list.data ?? []).map((r) => r.table_name))].sort(), [list.data]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list.data ?? []).filter((r) => (!table || r.table_name === table) && (!t || `${r.user_email ?? ""} ${r.first_name ?? ""} ${r.last_name ?? ""} ${r.bullhorn_id ?? ""} ${r.table_name} ${r.action} ${r.note ?? ""}`.toLowerCase().includes(t)));
  }, [list.data, q, table]);

  const badge = (a: string) => a === "INSERT" ? "badge-ok" : a === "DELETE" ? "badge-bad" : "badge-warn";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1"><label className="label" htmlFor="al-q">Filter</label><input id="al-q" className="field" placeholder="User, employee, table, or note" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="min-w-48"><label className="label" htmlFor="al-t">Area</label>
          <select id="al-t" className="field" value={table} onChange={(e) => setTable(e.target.value)}><option value="">All tables</option>{tables.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
      </div>
      {list.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(list.error)}</p>}
      {list.isLoading && <p role="status">Loading activity…</p>}
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {rows.length === 0 && !list.isLoading && <li className="p-4 text-sm text-slate-600">No matching activity.</li>}
        {rows.map((r: ActivityRow) => (
          <li key={r.id} className="p-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-slate-600">{new Date(r.changed_at).toLocaleString()}</span>
              <span className={`badge ${badge(r.action)}`}>{r.action}</span>
              <span className="font-semibold">{r.table_name}</span>
              <span>{r.user_email ?? "System"}</span>
              {r.first_name && <span className="text-slate-700">· {r.first_name} {r.last_name} ({r.bullhorn_id})</span>}
              {r.note && <span className="text-slate-700">· {r.note}</span>}
              <button type="button" className="btn btn-secondary ml-auto" onClick={() => setOpenId(openId === r.id ? null : r.id)}>{openId === r.id ? "Hide" : "Details"}</button>
            </div>
            {openId === r.id && (
              <div className="mt-2 overflow-x-auto rounded bg-slate-50 p-2">
                <table className="w-full text-left text-xs">
                  <thead><tr className="border-b border-slate-200"><th className="py-1 pr-3">Field</th><th className="py-1 pr-3">Before</th><th className="py-1">After</th></tr></thead>
                  <tbody>{diffKeys(r.old_row, r.new_row).map((d) => <tr key={d.k}><td className="py-1 pr-3 font-semibold">{d.k}</td><td className="py-1 pr-3 break-all">{d.before}</td><td className="py-1 break-all">{d.after}</td></tr>)}</tbody>
                </table>
              </div>)}
          </li>))}
      </ul>
    </div>
  );
}

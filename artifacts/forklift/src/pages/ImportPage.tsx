import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { setupApi } from "@/data/setup";
import { employeesApi, type ImportResult } from "@/data/employees";
import { checkImportWithBullhorn, type ImportCheckIssue } from "@/lib/bullhornLookup";

const ALIASES: Record<string, string> = {
  eid: "eid", employeeid: "eid", id: "eid", bullhornid: "eid",
  firstname: "first_name", first: "first_name", lastname: "last_name", last: "last_name",
  building: "building", location: "building", locationcode: "building",
  agency: "agency", group: "group", campus: "group", account: "account", client: "account", customer: "account",
};
const norm = (h: string) => ALIASES[h.toLowerCase().replace(/[^a-z]/g, "")];

async function readRows(file: File): Promise<Record<string, string>[]> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]!]!;
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  return raw.map((r, i) => {
    const o: Record<string, string> = { row: String(i + 2) };
    for (const [k, v] of Object.entries(r)) { const f = norm(k); if (f) o[f] = String(v).trim(); }
    return o;
  });
}

const BADGE: Record<string, string> = { error: "badge-bad", skip: "badge-off", new: "badge-ok", transfer: "badge-warn", update: "badge-warn" };

export function ImportPage() {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const qc = useQueryClient();
  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const [client, setClient] = useState("");
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<ImportResult[] | null>(null);
  const [committed, setCommitted] = useState(false);
  const [readErr, setReadErr] = useState<string | null>(null);
  const [bhIssues, setBhIssues] = useState<Map<number, ImportCheckIssue>>(new Map());
  const [bhChecking, setBhChecking] = useState(false);
  const [bhChecked, setBhChecked] = useState(false);

  const run = useMutation({
    mutationFn: (commit: boolean) => employeesApi.importRoster(rows!, commit, client || null),
    onSuccess: async (res, commit) => {
      setPreview(res);
      setCommitted(commit);
      if (commit) {
        void qc.invalidateQueries({ queryKey: ["people"] });
        return;
      }
      // R-349 (Super Admin only): read-only Bullhorn verification on preview
      if (isAdmin && rows) {
        setBhChecking(true);
        setBhChecked(false);
        try {
          const checkRows = rows
            .map((r) => ({ eid: Number(r.eid), firstName: r.first_name ?? "", lastName: r.last_name ?? "" }))
            .filter((r) => Number.isFinite(r.eid) && r.eid > 0);
          const out = await checkImportWithBullhorn(checkRows);
          if (out.connected) {
            setBhIssues(new Map(out.issues.map((i) => [i.eid, i])));
            setBhChecked(true);
          } else {
            setBhIssues(new Map());
          }
        } finally {
          setBhChecking(false);
        }
      }
    },
  });

  const onFile = async (f: File | undefined) => {
    setPreview(null); setCommitted(false); setReadErr(null); setBhIssues(new Map()); setBhChecked(false); run.reset();
    if (!f) return;
    if (f.size > 5_000_000) { setReadErr("That file is over 5 MB."); return; }
    try {
      const r = await readRows(f);
      if (r.length === 0) throw new Error("empty");
      if (r.length > 5000) { setReadErr("Import up to 5,000 rows at a time."); return; }
      if (!r.some((x) => x.eid)) { setReadErr("No Employee ID column found. Name the column EID or Employee ID."); return; }
      setRows(r); setName(f.name);
    } catch { setReadErr("That file could not be read. Use .xlsx or .csv with a header row."); setRows(null); }
  };

  const counts = preview?.reduce<Record<string, number>>((m, r) => ({ ...m, [r.action]: (m[r.action] ?? 0) + 1 }), {}) ?? {};
  const errors = counts.error ?? 0;

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-slate-700">Columns: EID, First name, Last name, Building (location code), and optionally Agency, Group and Account. Nothing is saved until you check the preview and press Import. People are never deleted by an import.</p>
      <div className="card grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="i-acct">Account for this file (optional)</label>
          <select id="i-acct" className="field" value={client} onChange={(e) => { setClient(e.target.value); setPreview(null); setBhIssues(new Map()); setBhChecked(false); }}>
            <option value="">Use the Account column</option>{accounts.data?.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div><label className="label" htmlFor="i-file">File (.xlsx or .csv)</label>
          <input id="i-file" type="file" accept=".xlsx,.xls,.csv" className="field pt-2" onChange={(e) => void onFile(e.target.files?.[0])} /></div>
      </div>
      {readErr && <p role="alert" className="font-semibold text-red-800">{readErr}</p>}
      {rows && <div className="flex flex-wrap items-center gap-3"><span>{name}: {rows.length} rows</span>
        <button className="btn btn-secondary" disabled={run.isPending || bhChecking} onClick={() => run.mutate(false)}>Check file</button>
        <button className="btn btn-primary" disabled={run.isPending || bhChecking || !preview || committed || errors > 0} onClick={() => run.mutate(true)}>Import</button></div>}
      {run.error && <p role="alert" className="font-semibold text-red-800">{plainMessage(run.error)}</p>}
      {bhChecking && <p role="status" className="text-sm text-slate-600">Checking EIDs against Bullhorn (read-only)…</p>}
      {isAdmin && bhChecked && !committed && (
        <div role="status" className={`rounded-lg border px-3 py-2 text-sm ${bhIssues.size > 0 ? "border-amber-300 bg-amber-50 text-amber-950" : "border-emerald-300 bg-emerald-50 text-emerald-950"}`}>
          {bhIssues.size > 0
            ? `Bullhorn check flagged ${bhIssues.size} row${bhIssues.size === 1 ? "" : "s"} (unmatched EID or name difference). Review the notes below before importing.`
            : "Bullhorn check: all preview EIDs and names matched Bullhorn."}
        </div>
      )}
      {preview && (
        <>
          <p role="status" className="font-semibold">{committed ? "Imported. " : "Preview. "}{Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(", ")}{!committed && errors > 0 ? ". Fix the errors and choose the file again." : ""}</p>
          <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><caption className="sr-only">Import results</caption>
            <thead className="bg-slate-100"><tr><th className="p-3">Row</th><th className="p-3">EID</th><th className="p-3">Name</th><th className="p-3">Building</th><th className="p-3">Result</th><th className="p-3">Note</th></tr></thead>
            <tbody>{preview.map((r) => {
              const bh = r.eid ? bhIssues.get(Number(r.eid)) : undefined;
              return (
                <tr key={r.row_no} className="border-t border-slate-200"><td className="p-3">{r.row_no}</td><td className="p-3">{r.eid}</td><td className="p-3">{r.employee_name}</td><td className="p-3">{r.building}</td>
                  <td className="p-3"><span className={`badge ${BADGE[r.action] ?? "badge-off"}`}>{r.action}</span></td>
                  <td className="p-3 space-y-1">
                    {r.message && <div>{r.message}</div>}
                    {bh && <span className="badge badge-warn">Bullhorn: {bh.detail}</span>}
                  </td></tr>
              );
            })}</tbody></table></div>
        </>
      )}
    </div>
  );
}

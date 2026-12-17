import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { setupApi } from "@/data/setup";
import { appointmentsApi } from "@/data/appointments";
import { evalsApi, equipLabel } from "@/data/evals";
import { listsApi } from "@/data/lists";
import {
  employeesApi,
  type HistoricalImportResult,
  type ImportResult,
} from "@/data/employees";
import { checkImportWithBullhorn, type ImportCheckIssue } from "@/lib/bullhornLookup";
import {
  equipmentSignature,
  isCertCardWorkbook,
  matchEquipmentCombo,
  matchEvaluator,
  parseCertCardWorkbook,
  type ParsedCertRow,
  type ParsedCertWorkbook,
} from "@/import/certCardParser";

type ImportMode = "roster" | "historical";

const ALIASES: Record<string, string> = {
  eid: "eid", employeeid: "eid", id: "eid", bullhornid: "eid",
  firstname: "first_name", first: "first_name", lastname: "last_name", last: "last_name",
  building: "building", location: "building", locationcode: "building",
  agency: "agency", group: "group", campus: "group", account: "account", client: "account", customer: "account",
};
const norm = (h: string) => ALIASES[h.toLowerCase().replace(/[^a-z]/g, "")];

function readFlatRows(wb: XLSX.WorkBook): Record<string, string>[] {
  const sheet = wb.Sheets[wb.SheetNames[0]!]!;
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  return raw.map((r, i) => {
    const o: Record<string, string> = { row: String(i + 2) };
    for (const [k, v] of Object.entries(r)) {
      const f = norm(k);
      if (f) o[f] = String(v).trim();
    }
    return o;
  });
}

const BADGE: Record<string, string> = {
  error: "badge-bad",
  skip: "badge-off",
  new: "badge-ok",
  add_cert: "badge-ok",
  transfer: "badge-warn",
  update: "badge-warn",
  "no change": "badge-off",
};

const ACTION_LABEL: Record<string, string> = {
  new: "New + cert",
  add_cert: "Add cert",
  skip: "Skip",
  error: "Error",
  transfer: "Transfer",
  update: "Update",
  "no change": "No change",
};

export function ImportPage() {
  const { isSuperAdmin } = useAuth();
  const qc = useQueryClient();

  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const equipCombos = useQuery({ queryKey: ["eval-equipment"], queryFn: evalsApi.equipment });
  const evaluators = useQuery({ queryKey: ["lists-evaluators"], queryFn: listsApi.evaluators });
  const certTypes = useQuery({ queryKey: ["appt-cert-types"], queryFn: appointmentsApi.certTypes });

  const [mode, setMode] = useState<ImportMode>("roster");
  const [client, setClient] = useState("");
  const [fileName, setFileName] = useState("");
  const [autoNotice, setAutoNotice] = useState<string | null>(null);
  const [readErr, setReadErr] = useState<string | null>(null);

  // Flat roster state
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [preview, setPreview] = useState<ImportResult[] | null>(null);
  const [committed, setCommitted] = useState(false);

  // Historical cert cards state
  const [parsedCerts, setParsedCerts] = useState<ParsedCertWorkbook | null>(null);
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [equipOverrides, setEquipOverrides] = useState<Record<string, string>>({});
  const [evalOverrides, setEvalOverrides] = useState<Record<string, string>>({});
  const [certTypeId, setCertTypeId] = useState("");
  const [uploadPhotos, setUploadPhotos] = useState(true);
  const [histPreview, setHistPreview] = useState<HistoricalImportResult[] | null>(null);
  const [histCommitted, setHistCommitted] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<string | null>(null);

  // Shared Bullhorn check state (Super Admin only)
  const [bhIssues, setBhIssues] = useState<Map<number, ImportCheckIssue>>(new Map());
  const [bhChecking, setBhChecking] = useState(false);
  const [bhChecked, setBhChecked] = useState(false);

  // Default certTypeId to first active cert type once loaded
  useEffect(() => {
    if (!certTypeId && certTypes.data && certTypes.data.length > 0) {
      setCertTypeId(certTypes.data[0]!.id);
    }
  }, [certTypeId, certTypes.data]);

  // Create & clean up object URLs for embedded photo thumbnails
  const photoUrls = useMemo(() => {
    const map = new Map<number, string>();
    if (!parsedCerts) return map;
    for (const r of parsedCerts.rows) {
      if (r.photo) {
        const blob = new Blob([r.photo.bytes as unknown as BlobPart], { type: r.photo.mimeType });
        map.set(r.rowNo, URL.createObjectURL(blob));
      }
    }
    return map;
  }, [parsedCerts]);

  useEffect(() => {
    return () => {
      for (const u of photoUrls.values()) URL.revokeObjectURL(u);
    };
  }, [photoUrls]);

  // Resolve equipment combos & evaluators for parsed historical rows
  const combos = equipCombos.data ?? [];
  const evalList = evaluators.data ?? [];

  const resolvedCerts = useMemo(() => {
    if (!parsedCerts) return [];
    return parsedCerts.rows.map((r) => {
      const sig = equipmentSignature(r);
      const autoCombo = matchEquipmentCombo(r, combos);
      const overrideId = equipOverrides[sig] ?? "";
      const combo = overrideId ? combos.find((c) => c.config_id === overrideId) ?? null : autoCombo;

      const evalKey = r.evaluator.trim().toLowerCase();
      const autoEval = matchEvaluator(r.evaluator, evalList);
      const evalOverrideId = evalOverrides[evalKey] ?? "";
      const evaluator = evalOverrideId ? evalList.find((e) => e.id === evalOverrideId) ?? null : autoEval;

      return { row: r, sig, combo, evaluator };
    });
  }, [parsedCerts, combos, evalList, equipOverrides, evalOverrides]);

  const unmappedEquipSigs = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of resolvedCerts) {
      if (!matchEquipmentCombo(item.row, combos) && !seen.has(item.sig)) {
        seen.add(item.sig);
        out.push(item.sig);
      }
    }
    return out;
  }, [resolvedCerts, combos]);

  const unmappedEvaluators = useMemo(() => {
    const seen = new Set<string>();
    const out: { key: string; label: string }[] = [];
    for (const item of resolvedCerts) {
      const key = item.row.evaluator.trim().toLowerCase();
      if (key && !matchEvaluator(item.row.evaluator, evalList) && !seen.has(key)) {
        seen.add(key);
        out.push({ key, label: item.row.evaluator.trim() });
      }
    }
    return out;
  }, [resolvedCerts, evalList]);

  const resetResults = () => {
    setPreview(null);
    setCommitted(false);
    setHistPreview(null);
    setHistCommitted(false);
    setPhotoStatus(null);
    setBhIssues(new Map());
    setBhChecked(false);
  };

  const runBullhornCheck = async (checkRows: { eid: number; firstName: string; lastName: string }[]) => {
    if (!isSuperAdmin || checkRows.length === 0) return;
    setBhChecking(true);
    setBhChecked(false);
    try {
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
  };

  // Flat roster mutation
  const runRoster = useMutation({
    mutationFn: (commit: boolean) => employeesApi.importRoster(rows!, commit, client || null),
    onSuccess: async (res, commit) => {
      setPreview(res);
      setCommitted(commit);
      if (commit) {
        void qc.invalidateQueries({ queryKey: ["people"] });
        return;
      }
      if (rows) {
        const checkRows = rows
          .map((r) => ({ eid: Number(r.eid), firstName: r.first_name ?? "", lastName: r.last_name ?? "" }))
          .filter((r) => Number.isFinite(r.eid) && r.eid > 0);
        await runBullhornCheck(checkRows);
      }
    },
  });

  // Historical cert cards mutation
  const buildHistoricalPayload = () =>
    resolvedCerts
      .filter((x) => selectedRows.has(x.row.rowNo))
      .map(({ row, combo, evaluator }) => ({
        row: row.rowNo,
        eid: row.eid,
        first_name: row.firstName,
        last_name: row.lastName,
        building: row.building,
        agency: row.agency || "KIMCO",
        config_id: combo?.config_id ?? null,
        equipment_type: row.forkliftType,
        brand: row.brand,
        attachment: row.attachment,
        power_train: row.powerTrain,
        evaluator_id: evaluator?.id ?? null,
        evaluator: row.evaluator,
        eval_date: row.evalDate || null,
        cert_type_id: certTypeId || null,
        notes: `Imported from ${fileName || "historical certification sheet"} (Card #${row.cardNo})`,
      }));

  const runHistorical = useMutation({
    mutationFn: async (commit: boolean) => {
      const payload = buildHistoricalPayload();
      if (payload.length === 0) throw new Error("Select at least one certification row to check or import.");
      return employeesApi.importHistoricalCerts(payload, commit, client || null);
    },
    onSuccess: async (res, commit) => {
      setHistPreview(res);
      setHistCommitted(commit);
      setPhotoStatus(null);
      if (!commit) {
        const chosen = resolvedCerts.filter((x) => selectedRows.has(x.row.rowNo));
        const seen = new Set<number>();
        const checkRows: { eid: number; firstName: string; lastName: string }[] = [];
        for (const x of chosen) {
          const eid = Number(x.row.eid);
          if (Number.isFinite(eid) && eid > 0 && !seen.has(eid)) {
            seen.add(eid);
            checkRows.push({ eid, firstName: x.row.firstName, lastName: x.row.lastName });
          }
        }
        await runBullhornCheck(checkRows);
        return;
      }

      void qc.invalidateQueries({ queryKey: ["people"] });

      // Optionally upload embedded driver photos for imported/matched employees
      if (uploadPhotos && parsedCerts) {
        const photoByEid = new Map<number, ParsedCertRow["photo"]>();
        for (const r of res) {
          if (r.action === "new" || r.action === "add_cert") {
            const src = parsedCerts.rows.find((p) => p.rowNo === r.row_no);
            const eidNum = Number(r.eid);
            if (src?.photo && Number.isFinite(eidNum) && eidNum > 0 && !photoByEid.has(eidNum)) {
              photoByEid.set(eidNum, src.photo);
            }
          }
        }
        if (photoByEid.size > 0) {
          setPhotoStatus(`Uploading ${photoByEid.size} embedded driver photo${photoByEid.size === 1 ? "" : "s"}…`);
          let uploaded = 0;
          let skippedExisting = 0;
          let failed = 0;
          for (const [eidNum, photo] of photoByEid.entries()) {
            if (!photo) continue;
            try {
              const emp = await employeesApi.findByEid(eidNum);
              if (!emp) {
                failed++;
                continue;
              }
              if (emp.photo_path) {
                skippedExisting++;
                continue;
              }
              const blob = new Blob([photo.bytes as unknown as BlobPart], { type: photo.mimeType });
              await employeesApi.uploadPhoto(eidNum, blob);
              uploaded++;
            } catch {
              failed++;
            }
          }
          const parts = [`${uploaded} photo${uploaded === 1 ? "" : "s"} uploaded`];
          if (skippedExisting > 0) parts.push(`${skippedExisting} skipped (already on file)`);
          if (failed > 0) parts.push(`${failed} failed`);
          setPhotoStatus(`Embedded photos: ${parts.join(", ")}.`);
        }
      }
    },
  });

  const onFile = async (f: File | undefined) => {
    resetResults();
    setReadErr(null);
    setAutoNotice(null);
    setRows(null);
    setParsedCerts(null);
    setEquipOverrides({});
    setEvalOverrides({});
    runRoster.reset();
    runHistorical.reset();
    if (!f) return;
    if (f.size > 20_000_000) {
      setReadErr("That file is over 20 MB.");
      return;
    }

    try {
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const detectedCards = isCertCardWorkbook(wb);

      if (detectedCards) {
        const parsed = await parseCertCardWorkbook(buf);
        setParsedCerts(parsed);
        setFileName(f.name);
        // Pre-select clean rows (leave duplicates, EID collisions, and missing-date rows unchecked for review)
        const initial = new Set<number>();
        for (const r of parsed.rows) {
          if (!r.isDuplicate && !r.hasEidCollision && r.evalDate && r.eid && r.building) {
            initial.add(r.rowNo);
          }
        }
        setSelectedRows(initial);
        if (mode !== "historical") {
          setMode("historical");
          setAutoNotice(`Detected stacked certification cards on "${parsed.sheetName}" — switched to Historical cert cards mode.`);
        }
        return;
      }

      // Flat roster sheet
      const r = readFlatRows(wb);
      if (r.length === 0) throw new Error("empty");
      if (r.length > 5000) {
        setReadErr("Import up to 5,000 rows at a time.");
        return;
      }
      if (!r.some((x) => x.eid)) {
        setReadErr("No Employee ID column found. Name the column EID or Employee ID, or upload a Certifications card workbook.");
        return;
      }
      setRows(r);
      setFileName(f.name);
      if (mode !== "roster") {
        setMode("roster");
        setAutoNotice("Detected a flat roster table — switched to Roster sheet mode.");
      }
    } catch {
      setReadErr("That file could not be read. Use an .xlsx or .csv roster sheet, or an .xlsx historical certification card workbook.");
    }
  };

  // Counts for roster preview
  const rosterCounts = preview?.reduce<Record<string, number>>((m, r) => ({ ...m, [r.action]: (m[r.action] ?? 0) + 1 }), {}) ?? {};
  const rosterErrors = rosterCounts.error ?? 0;

  // Counts for historical preview
  const histResultMap = useMemo(() => {
    const m = new Map<number, HistoricalImportResult>();
    if (histPreview) for (const r of histPreview) m.set(r.row_no, r);
    return m;
  }, [histPreview]);

  const histCounts = histPreview?.reduce<Record<string, number>>((m, r) => ({ ...m, [r.action]: (m[r.action] ?? 0) + 1 }), {}) ?? {};
  const histErrors = histCounts.error ?? 0;

  const warningCount = resolvedCerts.filter(
    (x) => x.row.warnings.length > 0 || !x.combo || !x.evaluator
  ).length;

  const toggleRow = (rowNo: number) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowNo)) next.delete(rowNo);
      else next.add(rowNo);
      return next;
    });
    setHistPreview(null);
    setHistCommitted(false);
  };

  const toggleAllRows = (checked: boolean) => {
    if (!parsedCerts) return;
    setSelectedRows(checked ? new Set(parsedCerts.rows.map((r) => r.rowNo)) : new Set());
    setHistPreview(null);
    setHistCommitted(false);
  };

  const histErrText = runHistorical.error ? plainMessage(runHistorical.error) : null;
  const missingR9Hint = histErrText && /import_historical_certs|Could not find the function/i.test(histErrText);

  return (
    <div className="space-y-4">
      {/* Mode selector cards */}
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setMode("roster");
            setAutoNotice(null);
          }}
          className={`rounded-xl border p-4 text-left transition ${
            mode === "roster"
              ? "border-navy-800 bg-navy-900/5 ring-2 ring-navy-800/20"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">Roster sheet</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">.xlsx / .csv</span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Flat table with EID, First name, Last name, Building, and optional Agency, Group, or Account.
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode("historical");
            setAutoNotice(null);
          }}
          className={`rounded-xl border p-4 text-left transition ${
            mode === "historical"
              ? "border-navy-800 bg-navy-900/5 ring-2 ring-navy-800/20"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">Historical cert cards</span>
            <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-900">Cards + photos</span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Legacy badge workbook (Certifications tab) — extracts employees, equipment certs, eval dates, and embedded driver photos.
          </p>
        </button>
      </div>

      {/* Upload & options card */}
      <div className="card grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="i-acct">Account for this file (optional)</label>
          <select
            id="i-acct"
            className="field"
            value={client}
            onChange={(e) => {
              setClient(e.target.value);
              resetResults();
            }}
          >
            <option value="">{mode === "roster" ? "Use the Account column" : "Match building across accounts"}</option>
            {accounts.data?.filter((a) => a.active).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>

        {mode === "historical" && (
          <div>
            <label className="label" htmlFor="i-ctype">Certification type</label>
            <select
              id="i-ctype"
              className="field"
              value={certTypeId}
              onChange={(e) => {
                setCertTypeId(e.target.value);
                setHistPreview(null);
                setHistCommitted(false);
              }}
            >
              {certTypes.data?.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className={mode === "roster" ? "sm:col-span-2" : ""}>
          <label className="label" htmlFor="i-file">
            {mode === "roster" ? "Roster file (.xlsx or .csv)" : "Certification workbook (.xlsx)"}
          </label>
          <input
            id="i-file"
            type="file"
            accept=".xlsx,.xls,.csv"
            className="field pt-2"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>

        {mode === "historical" && (
          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={uploadPhotos}
                onChange={(e) => setUploadPhotos(e.target.checked)}
              />
              Also upload embedded driver photos (skips employees who already have a photo)
            </label>
            <span className="text-xs text-slate-500">
              Nothing is saved until you check the preview and press Import. People are never deleted.
            </span>
          </div>
        )}
      </div>

      {autoNotice && (
        <div role="status" className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950">
          {autoNotice}
        </div>
      )}

      {readErr && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          {readErr}
        </p>
      )}

      {/* ===================================================================== */}
      {/* FLAT ROSTER MODE                                                      */}
      {/* ===================================================================== */}
      {mode === "roster" && rows && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-slate-700">{fileName}: {rows.length} rows</span>
            <button
              className="btn btn-secondary"
              disabled={runRoster.isPending || bhChecking}
              onClick={() => runRoster.mutate(false)}
            >
              Check file
            </button>
            <button
              className="btn btn-primary"
              disabled={runRoster.isPending || bhChecking || !preview || committed || rosterErrors > 0}
              onClick={() => runRoster.mutate(true)}
            >
              Import
            </button>
          </div>

          {runRoster.error && (
            <p role="alert" className="font-semibold text-red-800">{plainMessage(runRoster.error)}</p>
          )}

          {bhChecking && <p role="status" className="text-sm text-slate-600">Checking EIDs against Bullhorn (read-only)…</p>}
          {isSuperAdmin && bhChecked && !committed && (
            <div role="status" className={`rounded-lg border px-3 py-2 text-sm ${bhIssues.size > 0 ? "border-amber-300 bg-amber-50 text-amber-950" : "border-emerald-300 bg-emerald-50 text-emerald-950"}`}>
              {bhIssues.size > 0
                ? `Bullhorn check flagged ${bhIssues.size} row${bhIssues.size === 1 ? "" : "s"} (unmatched EID or name difference). Review the notes below before importing.`
                : "Bullhorn check: all preview EIDs and names matched Bullhorn."}
            </div>
          )}

          {preview && (
            <>
              <p role="status" className="font-semibold">
                {committed ? "Imported. " : "Preview. "}
                {Object.entries(rosterCounts).map(([k, v]) => `${v} ${k}`).join(", ")}
                {!committed && rosterErrors > 0 ? ". Fix the errors and choose the file again." : ""}
              </p>
              <div className="card overflow-x-auto p-0">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Import results</caption>
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="p-3">Row</th>
                      <th className="p-3">EID</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">Building</th>
                      <th className="p-3">Result</th>
                      <th className="p-3">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((r) => {
                      const bh = r.eid ? bhIssues.get(Number(r.eid)) : undefined;
                      return (
                        <tr key={r.row_no} className="border-t border-slate-200">
                          <td className="p-3">{r.row_no}</td>
                          <td className="p-3">{r.eid}</td>
                          <td className="p-3">{r.employee_name}</td>
                          <td className="p-3">{r.building}</td>
                          <td className="p-3"><span className={`badge ${BADGE[r.action] ?? "badge-off"}`}>{r.action}</span></td>
                          <td className="p-3 space-y-1">
                            {r.message && <div>{r.message}</div>}
                            {bh && <span className="badge badge-warn">Bullhorn: {bh.detail}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* HISTORICAL CERT CARDS MODE                                            */}
      {/* ===================================================================== */}
      {mode === "historical" && parsedCerts && (
        <div className="space-y-4">
          {/* KPI strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card py-3">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Certification rows</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{parsedCerts.rows.length}</div>
              <div className="text-xs text-slate-500">from {parsedCerts.cardCount} badge cards</div>
            </div>
            <div className="card py-3">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Selected to import</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">{selectedRows.size}</div>
              <div className="text-xs text-slate-500">uncheck any row to skip</div>
            </div>
            <div className="card py-3">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Needs review</div>
              <div className={`mt-1 text-2xl font-bold ${warningCount > 0 ? "text-amber-700" : "text-slate-900"}`}>{warningCount}</div>
              <div className="text-xs text-slate-500">duplicates, collisions, or unmapped</div>
            </div>
            <div className="card py-3">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Embedded photos</div>
              <div className="mt-1 text-2xl font-bold text-navy-900">{parsedCerts.photoCount}</div>
              <div className="text-xs text-slate-500">unique drivers with photos</div>
            </div>
          </div>

          {/* Unmapped equipment / evaluator mapping bar */}
          {(unmappedEquipSigs.length > 0 || unmappedEvaluators.length > 0) && (
            <div className="card space-y-3 border-amber-200 bg-amber-50/60">
              <div>
                <h2 className="text-sm font-semibold text-amber-950">Map unmatched values from the spreadsheet</h2>
                <p className="text-xs text-amber-900">
                  Pick the matching active Equipment Combo or Evaluator once below — it applies to every matching row in the file.
                </p>
              </div>
              {unmappedEquipSigs.length > 0 && (
                <div className="space-y-2">
                  {unmappedEquipSigs.map((sig) => (
                    <div key={sig} className="grid items-center gap-2 sm:grid-cols-2">
                      <div className="text-sm font-medium text-slate-800">{sig}</div>
                      <select
                        className="field bg-white text-sm"
                        value={equipOverrides[sig] ?? ""}
                        onChange={(e) => {
                          setEquipOverrides((prev) => ({ ...prev, [sig]: e.target.value }));
                          setHistPreview(null);
                          setHistCommitted(false);
                        }}
                      >
                        <option value="">Select active equipment combo…</option>
                        {combos.map((c) => (
                          <option key={c.config_id} value={c.config_id}>{equipLabel(c)}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
              {unmappedEvaluators.length > 0 && (
                <div className="space-y-2 border-t border-amber-200/70 pt-2">
                  {unmappedEvaluators.map((ev) => (
                    <div key={ev.key} className="grid items-center gap-2 sm:grid-cols-2">
                      <div className="text-sm font-medium text-slate-800">Evaluator: {ev.label}</div>
                      <select
                        className="field bg-white text-sm"
                        value={evalOverrides[ev.key] ?? ""}
                        onChange={(e) => {
                          setEvalOverrides((prev) => ({ ...prev, [ev.key]: e.target.value }));
                          setHistPreview(null);
                          setHistCommitted(false);
                        }}
                      >
                        <option value="">Select evaluator…</option>
                        {evalList.map((e) => (
                          <option key={e.id} value={e.id}>{e.full_name}{e.active ? "" : " (off)"}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Action bar */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-slate-700">
              {fileName} ({parsedCerts.sheetName}) — {selectedRows.size} of {parsedCerts.rows.length} selected
            </span>
            <button
              className="btn btn-secondary"
              disabled={runHistorical.isPending || bhChecking || selectedRows.size === 0}
              onClick={() => runHistorical.mutate(false)}
            >
              {runHistorical.isPending && !histCommitted ? "Checking…" : "Check selected"}
            </button>
            <button
              className="btn btn-primary"
              disabled={
                runHistorical.isPending ||
                bhChecking ||
                !histPreview ||
                histCommitted ||
                histErrors > 0 ||
                selectedRows.size === 0
              }
              onClick={() => runHistorical.mutate(true)}
            >
              {runHistorical.isPending && histCommitted ? "Importing…" : `Import ${selectedRows.size} selected`}
            </button>
          </div>

          {histErrText && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              <p className="font-semibold">{histErrText}</p>
              {missingR9Hint && (
                <p className="mt-1 text-xs">
                  Apply database/R9_historical_cert_import.sql in Supabase first to enable the historical certification import RPC.
                </p>
              )}
            </div>
          )}

          {bhChecking && <p role="status" className="text-sm text-slate-600">Checking EIDs against Bullhorn (read-only)…</p>}
          {isSuperAdmin && bhChecked && !histCommitted && (
            <div role="status" className={`rounded-lg border px-3 py-2 text-sm ${bhIssues.size > 0 ? "border-amber-300 bg-amber-50 text-amber-950" : "border-emerald-300 bg-emerald-50 text-emerald-950"}`}>
              {bhIssues.size > 0
                ? `Bullhorn check flagged ${bhIssues.size} EID${bhIssues.size === 1 ? "" : "s"} (unmatched EID or name difference). Review the notes below before importing.`
                : "Bullhorn check: all selected EIDs and names matched Bullhorn."}
            </div>
          )}

          {histPreview && (
            <div role="status" className={`rounded-lg border px-3 py-2 text-sm font-medium ${histCommitted ? "border-emerald-300 bg-emerald-50 text-emerald-950" : histErrors > 0 ? "border-red-200 bg-red-50 text-red-900" : "border-slate-200 bg-slate-50 text-slate-900"}`}>
              {histCommitted ? "Imported. " : "Preview. "}
              {Object.entries(histCounts).map(([k, v]) => `${v} ${ACTION_LABEL[k] ?? k}`).join(", ")}
              {!histCommitted && histErrors > 0 ? ". Fix or uncheck rows with errors, then press Check selected again." : ""}
              {photoStatus && <div className="mt-1 font-normal text-slate-700">{photoStatus}</div>}
            </div>
          )}

          {/* Parsed cards preview table */}
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Historical certification cards preview</caption>
              <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="p-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all rows"
                      checked={selectedRows.size === parsedCerts.rows.length && parsedCerts.rows.length > 0}
                      onChange={(e) => toggleAllRows(e.target.checked)}
                    />
                  </th>
                  <th className="p-3 w-14">Photo</th>
                  <th className="p-3">Card</th>
                  <th className="p-3">EID</th>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Bldg</th>
                  <th className="p-3">Equipment combo</th>
                  <th className="p-3">Eval date</th>
                  <th className="p-3">Evaluator</th>
                  <th className="p-3">Status &amp; notes</th>
                </tr>
              </thead>
              <tbody>
                {resolvedCerts.map(({ row, combo, evaluator }) => {
                  const checked = selectedRows.has(row.rowNo);
                  const serverRes = histResultMap.get(row.rowNo);
                  const bh = row.eid ? bhIssues.get(Number(row.eid)) : undefined;
                  const thumb = photoUrls.get(row.rowNo);
                  return (
                    <tr
                      key={row.rowNo}
                      className={`border-t border-slate-200 ${!checked ? "bg-slate-50/70 text-slate-400" : ""}`}
                    >
                      <td className="p-3">
                        <input
                          type="checkbox"
                          aria-label={`Include card ${row.cardNo} ${row.fullName}`}
                          checked={checked}
                          onChange={() => toggleRow(row.rowNo)}
                        />
                      </td>
                      <td className="p-2">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={row.fullName}
                            className="h-10 w-10 rounded-md object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-100 text-[10px] text-slate-400">
                            None
                          </div>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">#{row.cardNo}</td>
                      <td className="p-3 font-mono text-xs">{row.eid || "—"}</td>
                      <td className="p-3">
                        <div className="font-medium text-slate-900">{row.fullName || "—"}</div>
                        <div className="text-xs text-slate-500">{row.agency}</div>
                      </td>
                      <td className="p-3 font-medium">{row.building || "—"}</td>
                      <td className="p-3">
                        {combo ? (
                          <span>{equipLabel(combo)}</span>
                        ) : (
                          <span className="text-amber-800">{equipmentSignature(row)}</span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {row.evalDate || <span className="text-red-700 font-medium">Missing</span>}
                      </td>
                      <td className="p-3">
                        {evaluator ? evaluator.full_name : <span className="text-amber-800">{row.evaluator || "—"}</span>}
                      </td>
                      <td className="p-3 space-y-1">
                        {serverRes && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`badge ${BADGE[serverRes.action] ?? "badge-off"}`}>
                              {ACTION_LABEL[serverRes.action] ?? serverRes.action}
                            </span>
                            {serverRes.message && <span className="text-xs text-slate-700">{serverRes.message}</span>}
                          </div>
                        )}
                        {!serverRes && !checked && (
                          <span className="badge badge-off">Skipped</span>
                        )}
                        {!combo && (
                          <div className="text-xs text-amber-800">Unmapped equipment combo</div>
                        )}
                        {!evaluator && row.evaluator && (
                          <div className="text-xs text-amber-800">Unmapped evaluator</div>
                        )}
                        {row.warnings.map((w, idx) => (
                          <div key={idx} className="text-xs text-amber-800">{w}</div>
                        ))}
                        {bh && <span className="badge badge-warn">Bullhorn: {bh.detail}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

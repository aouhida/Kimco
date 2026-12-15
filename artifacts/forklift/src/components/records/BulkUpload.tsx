import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { recordsApi, type DocTypeLookup, type Lookup } from "@/data/records";
import type { RosterEmployee } from "@/data/employees";
import type { Group, Location } from "@/data/setup";
import { formatLocationCode } from "@/employees/employeeHelpers";
import { EidLink } from "@/components/employees/EidLink";
import { checkBulkRow, extractEidFromFileName } from "@/records/recordsLogic";
import type { DocRuleRow } from "@/setup/docRulesLogic";

interface Props {
  employees: RosterEmployee[];
  docTypes: DocTypeLookup[];
  docRules: DocRuleRow[];
  certTypes: Lookup[];
  locations: Location[];
  groups: Group[];
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  todayIso: string;
}

interface BulkRowState {
  key: string;
  file: File;
  date: string;
  result: "pass" | "fail";
  saveState: "idle" | "saving" | "saved" | "failed";
  saveError: string | null;
}

/** Bulk upload tab (TR-40..TR-47, A8). */
export function BulkUpload({
  employees,
  docTypes,
  docRules,
  certTypes,
  locations,
  groups,
  locById,
  groupById,
  dupCodes,
  todayIso,
}: Props) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeDocTypes = useMemo(() => docTypes.filter((d) => d.active), [docTypes]);

  const defaultDocId = useMemo(() => {
    const cw = activeDocTypes.find(
      (d) => d.code === "client_written" || d.name.toLowerCase().includes("client written"),
    );
    return cw?.id ?? activeDocTypes[0]?.id ?? "";
  }, [activeDocTypes]);

  const defaultCertId = useMemo(() => {
    const nc = certTypes.find((c) => c.name.toLowerCase().includes("new cert"));
    return nc?.id ?? certTypes[0]?.id ?? "";
  }, [certTypes]);

  const [docTypeId, setDocTypeId] = useState(defaultDocId);
  const [certTypeId, setCertTypeId] = useState(defaultCertId);
  const [proctor, setProctor] = useState("");
  const [fillDate, setFillDate] = useState("");
  const [rows, setRows] = useState<BulkRowState[]>([]);
  const [savingBatch, setSavingBatch] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  useEffect(() => {
    if (!docTypeId && defaultDocId) setDocTypeId(defaultDocId);
  }, [docTypeId, defaultDocId]);

  useEffect(() => {
    if (!certTypeId && defaultCertId) setCertTypeId(defaultCertId);
  }, [certTypeId, defaultCertId]);

  const activeEmployeesByEid = useMemo(() => {
    const m = new Map<number, RosterEmployee>();
    for (const e of employees) {
      if (e.status === "active") m.set(e.bullhorn_id, e);
    }
    return m;
  }, [employees]);

  const locationAccountById = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const l of locations) {
      const g = groupById.get(l.campus_id);
      m.set(l.id, g?.client_id ?? null);
    }
    return m;
  }, [locations, groupById]);

  const matchedEmpIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) {
      const eid = extractEidFromFileName(r.file.name);
      const emp = eid != null ? activeEmployeesByEid.get(eid) : undefined;
      if (emp) ids.add(emp.id);
    }
    return [...ids];
  }, [rows, activeEmployeesByEid]);

  const existingQ = useQuery({
    queryKey: ["bulk-existing-records", matchedEmpIds.join(",")],
    queryFn: () => recordsApi.existingForEmployees(matchedEmpIds),
    enabled: matchedEmpIds.length > 0,
  });

  const chosenDoc = activeDocTypes.find((d) => d.id === docTypeId);
  const isTest = chosenDoc?.is_test ?? false;

  // Count how many files in the batch share each EID
  const eidCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const r of rows) {
      const eid = extractEidFromFileName(r.file.name);
      if (eid != null) m.set(eid, (m.get(eid) ?? 0) + 1);
    }
    return m;
  }, [rows]);

  const evaluated = useMemo(() => {
    const existing = existingQ.data ?? [];
    return rows.map((row) => {
      const eid = extractEidFromFileName(row.file.name);
      const check = checkBulkRow({
        file: row.file,
        date: row.date,
        todayIso,
        docType: chosenDoc,
        docRules,
        activeEmployeesByEid,
        locationAccountById,
        existingRecords: existing,
        batchEidCount: eid != null ? (eidCounts.get(eid) ?? 1) : 0,
      });
      return { row, check };
    });
  }, [rows, existingQ.data, todayIso, chosenDoc, docRules, activeEmployeesByEid, locationAccountById, eidCounts]);

  const counts = useMemo(() => {
    let ready = 0;
    let notMatched = 0;
    let needDate = 0;
    let saved = 0;
    for (const { row, check } of evaluated) {
      if (row.saveState === "saved") {
        saved++;
      } else if (!check.employee) {
        notMatched++;
      } else if (!row.date.trim()) {
        needDate++;
      } else if (check.canSave) {
        ready++;
      }
    }
    return { ready, notMatched, needDate, saved };
  }, [evaluated]);

  const handleFilesPicked = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setDoneMessage(null);
    const added: BulkRowState[] = Array.from(fileList).map((f, idx) => ({
      key: `${Date.now()}-${idx}-${f.name}`,
      file: f,
      date: fillDate,
      result: "pass",
      saveState: "idle",
      saveError: null,
    }));
    setRows((prev) => [...prev, ...added]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const applyFillDate = (newDate: string) => {
    setFillDate(newDate);
    if (!newDate) return;
    setRows((prev) =>
      prev.map((r) => (r.saveState === "saved" || r.date.trim() ? r : { ...r, date: newDate })),
    );
  };

  const updateRow = (key: string, patch: Partial<BulkRowState>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handleSaveBatch = async () => {
    if (!docTypeId || !certTypeId) return;
    setSavingBatch(true);
    setDoneMessage(null);
    let savedNow = 0;

    for (const { row, check } of evaluated) {
      if (row.saveState === "saved" || !check.canSave || !check.employee) continue;

      updateRow(row.key, { saveState: "saving", saveError: null });
      setLiveAnnouncement(`Saving ${row.file.name}…`);

      try {
        await recordsApi.add({
          employeeId: check.employee.id,
          eid: check.employee.bullhorn_id,
          docType: docTypeId,
          certType: certTypeId,
          building: check.employee.home_building_id,
          date: row.date,
          passed: isTest ? row.result === "pass" : null,
          score: null,
          proctor,
          notes: "",
          file: row.file,
          configIds: [],
        });
        savedNow++;
        updateRow(row.key, { saveState: "saved", saveError: null });
        setLiveAnnouncement(`Saved ${row.file.name}`);
      } catch (e) {
        const msg = plainMessage(e);
        updateRow(row.key, { saveState: "failed", saveError: msg });
        setLiveAnnouncement(`Failed ${row.file.name}: ${msg}`);
      }
    }

    setSavingBatch(false);
    setDoneMessage(`${savedNow} record${savedNow === 1 ? "" : "s"} saved`);
    void qc.invalidateQueries({ queryKey: ["records"] });
    void qc.invalidateQueries({ queryKey: ["all-records"] });
    void qc.invalidateQueries({ queryKey: ["employees-test-status"] });
    void qc.invalidateQueries({ queryKey: ["bulk-existing-records"] });
  };

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        Name each file with the EID, for example <strong>99000001.pdf</strong>. The documentation and certification
        type apply to every file. Each record goes to the person&apos;s home location. Rows without a date are skipped.
      </p>

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label" htmlFor="bu-doc">
            Documentation type *
          </label>
          <select
            id="bu-doc"
            className="field"
            value={docTypeId}
            disabled={savingBatch}
            onChange={(e) => setDocTypeId(e.target.value)}
          >
            <option value="">Pick a type</option>
            {activeDocTypes.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="bu-cert">
            Certification type *
          </label>
          <select
            id="bu-cert"
            className="field"
            value={certTypeId}
            disabled={savingBatch}
            onChange={(e) => setCertTypeId(e.target.value)}
          >
            <option value="">Pick a certification type</option>
            {certTypes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="bu-proctor">
            Proctor for all (optional)
          </label>
          <input
            id="bu-proctor"
            className="field"
            value={proctor}
            disabled={savingBatch}
            onChange={(e) => setProctor(e.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="bu-fill-date">
            Fill empty dates with
          </label>
          <input
            id="bu-fill-date"
            type="date"
            max={todayIso}
            className="field"
            value={fillDate}
            disabled={savingBatch}
            onChange={(e) => applyFillDate(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={savingBatch}
            onClick={() => fileInputRef.current?.click()}
          >
            Choose files
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png"
            className="sr-only"
            onChange={(e) => handleFilesPicked(e.target.files)}
          />
          {rows.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary text-slate-600"
              disabled={savingBatch}
              onClick={() => {
                setRows([]);
                setDoneMessage(null);
              }}
            >
              Clear list
            </button>
          )}
        </div>
      </div>

      {/* Aria-live status announcements for screen readers */}
      <p className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </p>

      {rows.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingBatch || counts.ready === 0 || !docTypeId || !certTypeId}
                onClick={() => void handleSaveBatch()}
              >
                {savingBatch ? "Saving…" : `Save ${counts.ready} record${counts.ready === 1 ? "" : "s"}`}
              </button>
              <span className="text-sm text-slate-700">
                {counts.notMatched} not matched · {counts.needDate} need a date · {counts.saved} saved
              </span>
            </div>
            {doneMessage && (
              <span role="status" className="badge badge-ok">
                {doneMessage}
              </span>
            )}
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Bulk upload files</caption>
              <thead className="bg-slate-100 text-xs uppercase text-slate-700">
                <tr>
                  <th className="p-3">File</th>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Location</th>
                  <th className="p-3">Date</th>
                  {isTest && <th className="p-3">Result</th>}
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {evaluated.map(({ row, check }) => {
                  const locked = row.saveState === "saved" || savingBatch;
                  const emp = check.employee;
                  const locLabel = emp
                    ? formatLocationCode(emp.home_building_id, locById, groupById, dupCodes)
                    : "—";
                  return (
                    <tr key={row.key} className={row.saveState === "saved" ? "bg-emerald-50/40" : ""}>
                      <td className="p-3 font-medium text-slate-900">
                        <div>{row.file.name}</div>
                        <div className="text-xs text-slate-500">{(row.file.size / 1024).toFixed(0)} KB</div>
                      </td>
                      <td className="p-3">
                        {emp ? (
                          <span>
                            <strong>
                              {emp.last_name}, {emp.first_name}
                            </strong>{" "}
                            <span className="text-slate-600">
                              (<EidLink employeeId={emp.id} eid={emp.bullhorn_id} />)
                            </span>
                          </span>
                        ) : (
                          <span className="font-semibold text-red-800">No matching EID</span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">{locLabel}</td>
                      <td className="p-3">
                        <input
                          type="date"
                          aria-label={`Date for ${row.file.name}`}
                          max={todayIso}
                          disabled={locked || !emp}
                          className="field min-h-9 h-9 w-40 text-xs"
                          value={row.date}
                          onChange={(e) =>
                            updateRow(row.key, {
                              date: e.target.value,
                              saveState: row.saveState === "failed" ? "idle" : row.saveState,
                              saveError: null,
                            })
                          }
                        />
                      </td>
                      {isTest && (
                        <td className="p-3">
                          <select
                            aria-label={`Result for ${row.file.name}`}
                            disabled={locked || !emp}
                            className="field min-h-9 h-9 w-28 text-xs"
                            value={row.result}
                            onChange={(e) => updateRow(row.key, { result: e.target.value as "pass" | "fail" })}
                          >
                            <option value="pass">Passed</option>
                            <option value="fail">Failed</option>
                          </select>
                        </td>
                      )}
                      <td className="p-3 space-y-1">
                        {row.saveState === "saving" && <span className="badge badge-warn">Saving…</span>}
                        {row.saveState === "saved" && <span className="badge badge-ok">Saved</span>}
                        {row.saveState === "failed" && (
                          <div>
                            <span className="badge badge-bad">Failed</span>
                            {row.saveError && <p className="mt-1 text-xs font-semibold text-red-800">{row.saveError}</p>}
                          </div>
                        )}
                        {row.saveState === "idle" && check.blockingError && (
                          <span className="text-xs font-semibold text-red-800">{check.blockingError}</span>
                        )}
                        {row.saveState === "idle" && !check.blockingError && !row.date.trim() && (
                          <span className="text-xs text-slate-600">Needs a date</span>
                        )}
                        {row.saveState === "idle" && !check.blockingError && row.date.trim() && (
                          <span className="text-xs font-medium text-emerald-800">Ready</span>
                        )}
                        {check.warnings.map((w) => (
                          <div key={w}>
                            <span className="badge badge-warn">{w}</span>
                          </div>
                        ))}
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

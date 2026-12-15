import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { recordsApi, type DocTypeLookup, type Lookup, type WrittenTestRow } from "@/data/records";
import type { BuildingEquipRow, EquipConfig } from "@/data/lists";
import type { Account, Group, Location } from "@/data/setup";
import type { RosterEmployee } from "@/data/employees";
import { fmtDateShort, formatLocationCode } from "@/employees/employeeHelpers";
import { formatDocTypeLabel } from "@/records/recordsLogic";
import type { DocRuleRow } from "@/setup/docRulesLogic";
import { formatComboName, type ComboLookups } from "@/equipment/equipmentLogic";
import { RecordForm } from "./RecordForm";
import { FileCapture } from "./FileCapture";

interface SharedLookups {
  docTypes: DocTypeLookup[];
  docRules: DocRuleRow[];
  certTypes: Lookup[];
  locations: Location[];
  groups: Group[];
  accounts: Account[];
  configs: EquipConfig[];
  buildingEquip: BuildingEquipRow[];
  comboLookups: ComboLookups;
  locById: Map<string, Location>;
  groupById: Map<string, Group>;
  dupCodes: Set<string>;
  todayIso: string;
  uploadMode?: string | null;
}

interface Props extends SharedLookups {
  employee: RosterEmployee;
  records: WrittenTestRow[] | undefined;
  isLoading: boolean;
  error: unknown;
  onChanged: (message?: string) => void;
}

function RemoveOrReplaceFilePanel({
  mode,
  employee,
  record,
  docLabel,
  onDone,
}: {
  mode: "remove" | "replace";
  employee: RosterEmployee;
  record: WrittenTestRow;
  docLabel: string;
  onDone: (changed: boolean, msg?: string) => void;
}) {
  const reasonsQ = useQuery({ queryKey: ["file-reasons"], queryFn: recordsApi.removeReasons });
  const [reasonId, setReasonId] = useState("");
  const [details, setDetails] = useState("");
  const [newFile, setNewFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);

  const selectedReason = reasonsQ.data?.find((r) => r.id === reasonId);

  const run = useMutation({
    mutationFn: async () => {
      if (!selectedReason) throw new Error("Choose a reason.");
      if (selectedReason.needs_text && !details.trim()) throw new Error("Enter details for this reason.");
      if (mode === "replace" && !newFile) throw new Error("Attach the replacement file.");
      const reasonText = selectedReason.needs_text
        ? `${selectedReason.label}: ${details.trim()}`
        : selectedReason.label;
      await recordsApi.removeFile(
        { id: record.id, file_path: record.file_path, bullhorn_id: employee.bullhorn_id },
        reasonText,
      );
      if (mode === "replace" && newFile) {
        await recordsApi.attachFile({ id: record.id, eid: employee.bullhorn_id, file: newFile });
      }
    },
    onSuccess: () => onDone(true, mode === "replace" ? "File replaced" : "File removed"),
  });

  return (
    <form
      className="space-y-3 rounded-lg border border-amber-400 bg-amber-50/70 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run.mutate();
      }}
    >
      <p className="text-sm font-bold text-slate-900">
        {mode === "replace" ? "Replace file" : "Remove file"} — {docLabel}
      </p>
      <p className="text-xs text-slate-700">
        The current file is hidden at once and held for 30 days. An Admin can restore it during that time.
      </p>
      <div className="max-w-md">
        <label className="label text-xs" htmlFor={`rm-reason-${record.id}`}>
          Reason *
        </label>
        <select
          id={`rm-reason-${record.id}`}
          required
          className="field min-h-10"
          value={reasonId}
          onChange={(e) => setReasonId(e.target.value)}
        >
          <option value="">Choose a reason…</option>
          {reasonsQ.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      {selectedReason?.needs_text && (
        <div className="max-w-md">
          <label className="label text-xs" htmlFor={`rm-details-${record.id}`}>
            Details *
          </label>
          <input
            id={`rm-details-${record.id}`}
            required
            className="field min-h-10"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
        </div>
      )}
      {mode === "replace" && (
        <FileCapture
          id={`replace-file-${record.id}`}
          label="New file (PDF or photo)"
          required
          file={newFile}
          error={fileErr}
          onChange={(f, err) => {
            setNewFile(f);
            setFileErr(err);
          }}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={mode === "replace" ? "btn btn-primary" : "btn btn-danger"} disabled={run.isPending}>
          {run.isPending ? "Working…" : mode === "replace" ? "Replace file" : "Remove file"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => onDone(false)}>
          Cancel
        </button>
      </div>
      {(run.error || reasonsQ.error) && (
        <p role="alert" className="text-xs font-semibold text-red-800">
          {plainMessage(run.error ?? reasonsQ.error)}
        </p>
      )}
    </form>
  );
}

/** Single 3-line record row (TR-30..TR-34). */
export function RecordLine(
  props: SharedLookups & {
    employee: RosterEmployee;
    record: WrittenTestRow;
    hasRemoveReasons: boolean;
    onChanged: (msg?: string) => void;
  },
) {
  const { role, can, profile } = useAuth();
  const {
    employee,
    record,
    docTypes,
    certTypes,
    accounts,
    configs,
    comboLookups,
    locById,
    groupById,
    dupCodes,
    hasRemoveReasons,
    uploadMode,
    onChanged,
  } = props;

  const [mode, setMode] = useState<"view" | "edit" | "upload" | "remove" | "replace">("view");

  const isAdmin = role === "admin";
  const canEditTests = can("tests") === 2;
  const canOpenFiles = can("test_scans") >= 1;

  const docType = docTypes.find((d) => d.id === record.doc_type_id);
  const certType = certTypes.find((c) => c.id === record.cert_type_id);
  const loc = locById.get(record.building_id);
  const grp = loc ? groupById.get(loc.campus_id) : undefined;
  const acct = grp ? accounts.find((a) => a.id === grp.client_id) : undefined;
  const docLabel = docType ? formatDocTypeLabel(docType, acct?.name) : "Document";
  const locLabel = formatLocationCode(record.building_id, locById, groupById, dupCodes);

  const configById = useMemo(() => new Map(configs.map((c) => [c.id, c])), [configs]);
  const equipNames = (record.config_ids ?? [])
    .map((id) => {
      const cfg = configById.get(id);
      if (cfg) return formatComboName(cfg, comboLookups);
      // Fallback if older rows stored equipment_type_id directly
      return comboLookups.typesById.get(id)?.name ?? null;
    })
    .filter(Boolean);

  const openFile = useMutation({
    mutationFn: () =>
      recordsApi.openFile(
        record.file_path!,
        `${employee.bullhorn_id} · ${docLabel} (${record.test_date})`,
      ),
    onSuccess: (url) => {
      window.open(url, "_blank", "noopener");
    },
  });

  const isOverdue = Boolean(record.scan_pending && record.scan_due_at && new Date(record.scan_due_at) < new Date());
  const staffUploadAllowed =
    uploadMode === "staff_or_certifier" || uploadMode === "any_staff" || uploadMode === "anyone";
  const canUploadPendingScan =
    isAdmin ||
    (canEditTests &&
      record.scan_pending &&
      (record.attested_by === profile?.id || !record.attested_by || staffUploadAllowed));

  if (mode === "edit" || mode === "upload") {
    return (
      <li className="p-3">
        <RecordForm
          employee={employee}
          editing={record}
          fileOnly={mode === "upload"}
          docTypes={docTypes}
          docRules={props.docRules}
          certTypes={certTypes}
          locations={props.locations}
          groups={props.groups}
          accounts={accounts}
          configs={configs}
          buildingEquip={props.buildingEquip}
          comboLookups={comboLookups}
          todayIso={props.todayIso}
          onSaved={(msg) => {
            setMode("view");
            onChanged(msg);
          }}
          onCancel={() => setMode("view")}
        />
      </li>
    );
  }

  return (
    <li className="space-y-1.5 p-3 text-sm">
      {/* Line 1: Passed/Failed tag (tests), bold doc type, date, score, auto-labeled tag */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {docType?.is_test && (
          <span className={`badge ${record.passed ? "badge-ok" : "badge-bad"}`}>
            {record.passed ? "Passed" : "Failed"}
          </span>
        )}
        <span className="font-bold text-slate-900">{docLabel}</span>
        <span className="text-slate-600">{fmtDateShort(record.test_date)}</span>
        {docType?.is_test && record.score != null && (
          <span className="text-slate-700">· Score {record.score}</span>
        )}
        {isAdmin && record.auto_labeled && (
          <span className="badge badge-warn" title="Types were filled in automatically during migration. Editing clears this tag.">
            Labeled automatically
          </span>
        )}
      </div>

      {/* Line 2: Certification type · location · equipment · proctor */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
        {certType && <span>{certType.name}</span>}
        <span>· {locLabel}</span>
        {equipNames.length > 0 && <span>· {equipNames.join(", ")}</span>}
        {record.proctor && <span>· Proctor: {record.proctor}</span>}
        {record.notes && <span>· {record.notes}</span>}
      </div>

      {/* Line 3: File state & actions */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs">
        {record.file_path ? (
          canOpenFiles ? (
            <button
              type="button"
              className="font-semibold text-navy-800 underline hover:text-navy-950"
              disabled={openFile.isPending}
              onClick={() => openFile.mutate()}
            >
              {openFile.isPending ? "Opening…" : "View file"}
            </button>
          ) : (
            <span className="text-slate-600">File on record</span>
          )
        ) : record.file_removed_at ? (
          <span
            className="badge badge-bad"
            title={record.file_removed_reason ? `Removed: ${record.file_removed_reason}` : "File removed"}
          >
            File removed. Upload the correct one.
          </span>
        ) : record.scan_pending ? (
          <span
            className={`badge ${isOverdue ? "badge-bad" : "badge-warn"}`}
            title={
              staffUploadAllowed
                ? "Paper test confirmed. Certifier, Staff, or Admin may upload the scan."
                : "Paper test confirmed. Confirming Certifier or Admin may upload the scan."
            }
          >
            {isOverdue ? "Scan overdue" : "Scan missing"}
          </span>
        ) : (
          <span className="text-slate-500">no file</span>
        )}

        {/* Admin actions (TR-31, TR-33) */}
        {isAdmin && (
          <>
            <button
              type="button"
              className="font-semibold text-navy-800 underline hover:text-navy-950"
              onClick={() => setMode("edit")}
            >
              Edit
            </button>
            {record.file_path && hasRemoveReasons && (
              <>
                <button
                  type="button"
                  className="font-semibold text-slate-700 underline hover:text-slate-950"
                  onClick={() => setMode("replace")}
                >
                  Replace file
                </button>
                <button
                  type="button"
                  className="font-semibold text-red-800 underline hover:text-red-950"
                  onClick={() => setMode("remove")}
                >
                  Remove file
                </button>
              </>
            )}
          </>
        )}

        {/* Non-admin actions (TR-32) */}
        {!isAdmin && canEditTests && !record.file_path && record.scan_pending && canUploadPendingScan && (
          <button
            type="button"
            className="font-semibold text-navy-800 underline hover:text-navy-950"
            onClick={() => setMode("upload")}
          >
            Upload scan
          </button>
        )}
        {!isAdmin && canEditTests && !record.file_path && record.file_removed_at && (
          <button
            type="button"
            className="font-semibold text-navy-800 underline hover:text-navy-950"
            onClick={() => setMode("upload")}
          >
            Upload file
          </button>
        )}
      </div>

      {openFile.error && (
        <p role="alert" className="text-xs font-semibold text-red-800">
          {plainMessage(openFile.error)}
        </p>
      )}

      {(mode === "remove" || mode === "replace") && (
        <RemoveOrReplaceFilePanel
          mode={mode}
          employee={employee}
          record={record}
          docLabel={docLabel}
          onDone={(changed, msg) => {
            setMode("view");
            if (changed) onChanged(msg);
          }}
        />
      )}
    </li>
  );
}

/** Shared On file list (TR-30..TR-34). */
export function RecordList(props: Props) {
  const { role } = useAuth();
  const reasonsQ = useQuery({
    queryKey: ["file-reasons"],
    queryFn: recordsApi.removeReasons,
    enabled: role === "admin",
  });
  const hasRemoveReasons = (reasonsQ.data?.length ?? 0) > 0;

  return (
    <section className="card space-y-3" aria-label="Records on file">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-slate-900">On file</h3>
        {props.records && (
          <span className="text-xs text-slate-600">
            {props.records.length} record{props.records.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {props.isLoading && (
        <p role="status" className="text-sm text-slate-600">
          Loading records…
        </p>
      )}
      {props.error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {plainMessage(props.error)}
        </p>
      ) : null}

      {!props.isLoading && !props.error && (props.records?.length ?? 0) === 0 && (
        <p className="text-sm text-slate-600">No records yet.</p>
      )}

      {(props.records?.length ?? 0) > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {props.records!.map((rec) => (
            <RecordLine
              key={rec.id}
              {...props}
              record={rec}
              hasRemoveReasons={hasRemoveReasons}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

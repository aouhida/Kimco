export interface DocTypeLike {
  id: string;
  name: string;
  code?: string | null;
  client_id?: string | null;
  is_test: boolean;
  gates_eval: boolean;
  gates_schedule: boolean;
  sort_order?: number;
  active: boolean;
}

export interface GateRuleLike {
  doc_type_id: string;
  building_id: string;
  timing: "none" | "eval" | "schedule";
}

export interface WrittenTestLike {
  id: string;
  doc_type_id: string;
  test_date: string;
  passed: boolean | null;
}

export interface RequiredTestChip {
  id: string;
  name: string;
  onFile: boolean;
  timing: "schedule" | "eval";
  tooltip: string;
}

export interface BulkEmployeeLike {
  id: string;
  bullhorn_id: number;
  first_name: string;
  last_name: string;
  status: string;
  home_building_id: string;
}

export interface BulkExistingRecordLike {
  employee_id: string;
  doc_type_id: string;
  test_date: string;
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME = /^(application\/pdf|image\/(jpeg|jpg|png))$/i;
const ALLOWED_EXT = /\.(pdf|jpe?g|png)$/i;

/** Returns YYYY-MM-DD in the given IANA timezone (defaults to America/Los_Angeles). */
export function todayInTimeZone(timeZone = "America/Los_Angeles", now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC ISO date if timezone string is invalid
  }
  return now.toISOString().slice(0, 10);
}

/** Validates file kind (PDF, JPEG, PNG) and size (<= 10 MB) before uploading. */
export function validateUploadFile(file: { name: string; type: string; size: number }): string | null {
  if (file.size > MAX_UPLOAD_BYTES) {
    return "That file is over 10 MB.";
  }
  const typeOk = file.type ? ALLOWED_MIME.test(file.type) : false;
  const extOk = ALLOWED_EXT.test(file.name);
  if (!typeOk && !extOk) {
    return "Only PDF, JPEG or PNG.";
  }
  return null;
}

/** Documentation types applicable to a location's account (shared + account-specific). */
export function applicableDocTypes<T extends DocTypeLike>(
  docTypes: T[],
  locationAccountId: string | null | undefined,
  alwaysIncludeId?: string | null,
): T[] {
  return docTypes.filter((d) => {
    if (alwaysIncludeId && d.id === alwaysIncludeId) return true;
    if (!d.active) return false;
    if (!d.client_id) return true;
    return Boolean(locationAccountId && d.client_id === locationAccountId);
  });
}

/** Formats a documentation type name, appending (Account) for client written tests without hardcoding any account name. */
export function formatDocTypeLabel(docType: Pick<DocTypeLike, "name" | "code" | "client_id">, accountName?: string | null): string {
  const isClientWritten =
    docType.code === "client_written" ||
    docType.code === "CLIENT_WRITTEN" ||
    docType.name.toLowerCase().includes("client written");
  if (isClientWritten && accountName && !docType.name.toLowerCase().includes(accountName.toLowerCase())) {
    return `${docType.name} (${accountName})`;
  }
  return docType.name;
}

/** Computes required-test chips for an employee at a given location (TR-12). */
export function requiredTestsForLocation(
  docTypes: DocTypeLike[],
  gateRules: GateRuleLike[],
  locationId: string | null | undefined,
  locationAccountId: string | null | undefined,
  accountName: string | null | undefined,
  employeeRecords: WrittenTestLike[],
): RequiredTestChip[] {
  if (!locationId) return [];
  const ruleByDoc = new Map<string, "none" | "eval" | "schedule">();
  for (const r of gateRules) {
    if (r.building_id === locationId) {
      ruleByDoc.set(r.doc_type_id, r.timing);
    }
  }
  const applicable = applicableDocTypes(docTypes, locationAccountId);
  const chips: RequiredTestChip[] = [];

  for (const d of applicable) {
    const override = ruleByDoc.get(d.id);
    let timing: "none" | "eval" | "schedule";
    if (override) {
      timing = override;
    } else if (d.gates_schedule) {
      timing = "schedule";
    } else if (d.gates_eval) {
      timing = "eval";
    } else {
      timing = "none";
    }
    if (timing === "none") continue;

    const onFile = employeeRecords.some(
      (r) => r.doc_type_id === d.id && (d.is_test ? r.passed === true : true),
    );
    chips.push({
      id: d.id,
      name: formatDocTypeLabel(d, accountName),
      onFile,
      timing,
      tooltip: timing === "schedule" ? "Required before scheduling" : "Required by the eval (same visit is fine)",
    });
  }
  return chips;
}

/** Extracts the first run of 4 to 12 digits from a file name (TR-41). */
export function extractEidFromFileName(fileName: string): number | null {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const m = base.match(/\d{4,12}/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isSafeInteger(n) ? n : null;
}

export interface BulkRowCheckResult {
  extractedEid: number | null;
  employee: BulkEmployeeLike | null;
  blockingError: string | null;
  warnings: string[];
  canSave: boolean;
}

/** Validates a single bulk upload row (TR-41, TR-45, A8). */
export function checkBulkRow(params: {
  file: { name: string; type: string; size: number };
  date: string;
  todayIso: string;
  docType: DocTypeLike | undefined;
  activeEmployeesByEid: Map<number, BulkEmployeeLike>;
  locationAccountById: Map<string, string | null>;
  existingRecords: BulkExistingRecordLike[];
  batchEidCount: number;
}): BulkRowCheckResult {
  const warnings: string[] = [];
  const fileErr = validateUploadFile(params.file);
  const extractedEid = extractEidFromFileName(params.file.name);
  const employee = extractedEid != null ? params.activeEmployeesByEid.get(extractedEid) ?? null : null;

  if (fileErr) {
    return { extractedEid, employee, blockingError: fileErr, warnings, canSave: false };
  }
  if (!employee) {
    return { extractedEid, employee: null, blockingError: "No matching EID", warnings, canSave: false };
  }

  // Check doc type applies to employee's home location (A8)
  if (params.docType?.client_id) {
    const empAccount = params.locationAccountById.get(employee.home_building_id) ?? null;
    if (empAccount !== params.docType.client_id) {
      return {
        extractedEid,
        employee,
        blockingError: "Documentation type does not apply to this person's account.",
        warnings,
        canSave: false,
      };
    }
  }

  if (params.batchEidCount > 1) {
    warnings.push("Multiple files for this EID in batch");
  }

  const trimmedDate = params.date.trim();
  if (!trimmedDate) {
    return { extractedEid, employee, blockingError: null, warnings, canSave: false };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) || trimmedDate > params.todayIso) {
    return {
      extractedEid,
      employee,
      blockingError: "Pick a valid date (today or earlier).",
      warnings,
      canSave: false,
    };
  }

  // Duplicate check (A8: flag "Looks like a duplicate", user can still save)
  if (
    params.docType &&
    params.existingRecords.some(
      (r) =>
        r.employee_id === employee.id &&
        r.doc_type_id === params.docType!.id &&
        r.test_date === trimmedDate,
    )
  ) {
    warnings.push("Looks like a duplicate");
  }

  return { extractedEid, employee, blockingError: null, warnings, canSave: true };
}

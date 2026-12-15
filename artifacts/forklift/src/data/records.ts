import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";
import { validateUploadFile } from "@/records/recordsLogic";

export interface RecordRow {
  id: string;
  employee_id: string;
  bullhorn_id: number;
  first_name: string;
  last_name: string;
  employee_status: string;
  record_date: string;
  passed: boolean | null;
  score: number | null;
  proctor: string | null;
  file_path: string | null;
  notes: string | null;
  auto_labeled: boolean;
  doc_type_id: string;
  doc_type: string;
  is_test: boolean;
  cert_type_id: string;
  cert_type: string;
  building_id: string;
  building: string;
  campus: string;
  client: string | null;
  scan_pending: boolean;
  scan_due_at: string | null;
  scan_status: string | null;
  file_removed_at: string | null;
  file_removed_reason: string | null;
  config_ids: string[] | null;
}

export interface WrittenTestRow {
  id: string;
  employee_id: string;
  doc_type_id: string;
  cert_type_id: string;
  building_id: string;
  test_date: string;
  passed: boolean | null;
  score: number | null;
  proctor: string | null;
  file_path: string | null;
  notes: string | null;
  auto_labeled: boolean;
  scan_pending: boolean;
  scan_due_at: string | null;
  attested_by: string | null;
  file_removed_at: string | null;
  file_removed_reason: string | null;
  config_ids: string[] | null;
}

export interface DocTypeLookup {
  id: string;
  name: string;
  code: string | null;
  client_id: string | null;
  is_test: boolean;
  gates_eval: boolean;
  gates_schedule: boolean;
  sort_order: number;
  active: boolean;
}

export interface Lookup {
  id: string;
  name: string;
  is_test?: boolean;
  client_id?: string | null;
}

export interface Reason {
  id: string;
  label: string;
  needs_text: boolean;
}

export interface AllRecordsFilters {
  docTypeId?: string;
  certTypeId?: string;
  buildingIds?: string[] | null; // null = no location restriction; [] = match nothing
  autoLabeledOnly?: boolean;
  scanMissingOnly?: boolean;
  search?: string;
}

const COLS =
  "id,employee_id,bullhorn_id,first_name,last_name,employee_status,record_date,passed,score,proctor,file_path,notes,auto_labeled,doc_type_id,doc_type,is_test,cert_type_id,cert_type,building_id,building,campus,client,scan_pending,scan_due_at,scan_status,file_removed_at,file_removed_reason,config_ids";
const WT_COLS =
  "id,employee_id,doc_type_id,cert_type_id,building_id,test_date,passed,score,proctor,file_path,notes,auto_labeled,scan_pending,scan_due_at,attested_by,file_removed_at,file_removed_reason,config_ids";
const BUCKET = "employee-documents";

/** Shrinks photos to max 1800 px on the longest side and converts to JPEG (TR-23). PDFs pass through unchanged. */
export async function prepareRecordUpload(file: File): Promise<{ blob: Blob; contentType: string; ext: string }> {
  const err = validateUploadFile(file);
  if (err) throw new Error(err);

  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    return { blob: file, contentType: "application/pdf", ext: "pdf" };
  }

  // Image: resize if > 1800px on longest side and encode as JPEG
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    const ext = file.type === "image/png" ? "png" : "jpg";
    return { blob: file, contentType: file.type || "image/jpeg", ext };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = 1800;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { blob: file, contentType: file.type || "image/jpeg", ext: "jpg" };
    }
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const jpegBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (jpegBlob) {
      return { blob: jpegBlob, contentType: "image/jpeg", ext: "jpg" };
    }
  } catch {
    // Fall back to original image if canvas decode fails
  }
  const ext = file.type === "image/png" ? "png" : "jpg";
  return { blob: file, contentType: file.type || "image/jpeg", ext };
}

async function uploadToBucket(eid: number, file: File): Promise<string> {
  const prepared = await prepareRecordUpload(file);
  const path = `${eid}/written-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${prepared.ext}`;
  unwrap(
    "upload document",
    await supabase().storage.from(BUCKET).upload(path, prepared.blob, { contentType: prepared.contentType }),
  );
  return path;
}

async function cleanupUploadedFile(path: string | null) {
  if (!path) return;
  try {
    await supabase().storage.from(BUCKET).remove([path]);
  } catch {
    // Best-effort cleanup so a failed DB save doesn't mask its own error
  }
}

function applyAllRecordsFilters(query: any, filters: AllRecordsFilters) {
  let q = query;
  if (filters.docTypeId) q = q.eq("doc_type_id", filters.docTypeId);
  if (filters.certTypeId) q = q.eq("cert_type_id", filters.certTypeId);
  if (filters.buildingIds != null) {
    if (filters.buildingIds.length === 0) {
      q = q.in("building_id", ["00000000-0000-0000-0000-000000000000"]);
    } else {
      q = q.in("building_id", filters.buildingIds);
    }
  }
  if (filters.autoLabeledOnly) q = q.eq("auto_labeled", true);
  if (filters.scanMissingOnly) q = q.eq("scan_pending", true);
  const term = filters.search?.trim();
  if (term) {
    if (/^\d+$/.test(term)) {
      q = q.eq("bullhorn_id", Number(term));
    } else {
      const safe = term.replace(/[,%()]/g, "");
      if (safe) {
        q = q.or(`first_name.ilike.%${safe}%,last_name.ilike.%${safe}%`);
      }
    }
  }
  return q;
}

export const recordsApi = {
  list: async () =>
    unwrap<RecordRow[]>(
      "select v_records",
      await supabase().from("v_records").select(COLS).order("record_date", { ascending: false }).limit(1000),
    ),

  listPaged: async (filters: AllRecordsFilters, page: number, pageSize = 50): Promise<{ rows: RecordRow[]; total: number }> => {
    const from = Math.max(0, (page - 1) * pageSize);
    const to = from + pageSize - 1;
    let q = supabase()
      .from("v_records")
      .select(COLS, { count: "exact" })
      .order("record_date", { ascending: false })
      .order("created_at", { ascending: false });
    q = applyAllRecordsFilters(q, filters);
    const res = await q.range(from, to);
    const rows = unwrap<RecordRow[]>("select v_records", res);
    return { rows, total: res.count ?? rows.length };
  },

  exportMatching: async (filters: AllRecordsFilters): Promise<RecordRow[]> => {
    const out: RecordRow[] = [];
    const chunk = 1000;
    for (let offset = 0; offset < 25000; offset += chunk) {
      let q = supabase()
        .from("v_records")
        .select(COLS)
        .order("record_date", { ascending: false })
        .order("created_at", { ascending: false });
      q = applyAllRecordsFilters(q, filters);
      const rows = unwrap<RecordRow[]>("export v_records", await q.range(offset, offset + chunk - 1));
      out.push(...rows);
      if (rows.length < chunk) break;
    }
    return out;
  },

  forEmployee: async (employeeId: string) =>
    unwrap<WrittenTestRow[]>(
      "select written_tests",
      await supabase()
        .from("written_tests")
        .select(WT_COLS)
        .eq("employee_id", employeeId)
        .order("test_date", { ascending: false })
        .order("created_at", { ascending: false }),
    ),

  existingForEmployees: async (employeeIds: string[]) => {
    if (employeeIds.length === 0) return [] as { employee_id: string; doc_type_id: string; test_date: string }[];
    return unwrap<{ employee_id: string; doc_type_id: string; test_date: string }[]>(
      "select written_tests duplicates",
      await supabase()
        .from("written_tests")
        .select("employee_id,doc_type_id,test_date")
        .in("employee_id", employeeIds),
    );
  },

  docTypes: async () =>
    unwrap<DocTypeLookup[]>(
      "select doc_types",
      await supabase()
        .from("doc_types")
        .select("id,name,code,client_id,is_test,gates_eval,gates_schedule,sort_order,active")
        .order("sort_order")
        .order("name"),
    ),

  certTypes: async () =>
    unwrap<Lookup[]>(
      "select cert_types",
      await supabase().from("cert_types").select("id,name").eq("active", true).order("sort_order").order("name"),
    ),

  removeReasons: async () =>
    unwrap<Reason[]>(
      "select reason_codes",
      await supabase()
        .from("reason_codes")
        .select("id,label,needs_text")
        .eq("list", "file_remove")
        .eq("active", true)
        .order("sort_order"),
    ),

  add: async (a: {
    employeeId: string;
    eid: number;
    docType: string;
    certType: string;
    building: string;
    date: string;
    passed: boolean | null;
    score: number | null;
    proctor: string;
    notes: string;
    file: File | null;
    configIds?: string[];
  }) => {
    let uploadedPath: string | null = null;
    if (a.file) {
      uploadedPath = await uploadToBucket(a.eid, a.file);
    }
    try {
      return unwrap(
        "insert written_tests",
        await supabase().from("written_tests").insert({
          employee_id: a.employeeId,
          doc_type_id: a.docType,
          cert_type_id: a.certType,
          building_id: a.building,
          test_date: a.date,
          passed: a.passed,
          score: a.score,
          proctor: a.proctor.trim() || null,
          notes: a.notes.trim() || null,
          file_path: uploadedPath,
          config_ids: a.configIds ?? [],
          source: "manual",
        }),
      );
    } catch (e) {
      await cleanupUploadedFile(uploadedPath);
      throw e;
    }
  },

  update: async (a: {
    id: string;
    eid: number;
    docType: string;
    certType: string;
    building: string;
    date: string;
    passed: boolean | null;
    score: number | null;
    proctor: string;
    notes: string;
    file: File | null;
    existingFilePath: string | null;
    configIds?: string[];
  }) => {
    let uploadedPath: string | null = null;
    if (a.file) {
      uploadedPath = await uploadToBucket(a.eid, a.file);
    }
    const finalPath = uploadedPath ?? a.existingFilePath;
    try {
      return unwrap(
        "update written_tests",
        await supabase()
          .from("written_tests")
          .update({
            doc_type_id: a.docType,
            cert_type_id: a.certType,
            building_id: a.building,
            test_date: a.date,
            passed: a.passed,
            score: a.score,
            proctor: a.proctor.trim() || null,
            notes: a.notes.trim() || null,
            file_path: finalPath,
            config_ids: a.configIds ?? [],
          })
          .eq("id", a.id),
      );
    } catch (e) {
      await cleanupUploadedFile(uploadedPath);
      throw e;
    }
  },

  /** Non-admin (or admin) file-only attachment for pending scan or removed file (D15 compliant). */
  attachFile: async (a: { id: string; eid: number; file: File }) => {
    const uploadedPath = await uploadToBucket(a.eid, a.file);
    try {
      return unwrap(
        "attach written_tests file",
        await supabase().from("written_tests").update({ file_path: uploadedPath }).eq("id", a.id),
      );
    } catch (e) {
      await cleanupUploadedFile(uploadedPath);
      throw e;
    }
  },

  /** Creates a 5-minute signed link and logs "Opened training file" (TR-30, A8). */
  openFile: async (path: string, logNote?: string) => {
    const r = await supabase().storage.from(BUCKET).createSignedUrl(path, 300);
    if (r.error || !r.data) throw new Error("The file could not be opened.");
    // Fire-and-forget audit log (never blocks opening the file)
    void rpc<void>("log_event", {
      p_action: "Opened training file",
      p_note: logNote ?? path,
    }).catch(() => undefined);
    return r.data.signedUrl;
  },

  removeFile: async (rec: { id: string; file_path: string | null; bullhorn_id: number }, reason: string) => {
    if (!rec.file_path) throw new Error("No file to remove.");
    const name = rec.file_path.split("/").pop()!;
    const held = `_removed/${rec.bullhorn_id}/${Date.now()}-${name}`;
    const mv = await supabase().storage.from(BUCKET).move(rec.file_path, held);
    if (mv.error) throw new Error("The file could not be moved to the holding folder.");
    try {
      await rpc<string>("file_removed", {
        p_kind: "record",
        p_record: rec.id,
        p_original: rec.file_path,
        p_held: held,
        p_reason: reason,
      });
    } catch (e) {
      await supabase().storage.from(BUCKET).move(held, rec.file_path);
      throw e;
    }
  },

  recordPaperTest: (a: {
    employee: string;
    docType: string;
    certType: string;
    building: string;
    testDate: string;
    passed: boolean;
    score: number | null;
    password: string;
  }) =>
    rpc<string>("record_paper_test", {
      p_employee: a.employee,
      p_doc_type: a.docType,
      p_cert_type: a.certType,
      p_building: a.building,
      p_test_date: a.testDate,
      p_passed: a.passed,
      p_score: a.score,
      p_password: a.password,
    }),

  fileRemoved: (a: { kind: string; record: string; original: string; held: string; reason: string }) =>
    rpc<string>("file_removed", {
      p_kind: a.kind,
      p_record: a.record,
      p_original: a.original,
      p_held: a.held,
      p_reason: a.reason,
    }),

  fileRestored: (id: string) => rpc<void>("file_restored", { p_id: id }),
};

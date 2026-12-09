import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";

export interface RecordRow {
  id: string; employee_id: string; bullhorn_id: number; first_name: string; last_name: string; employee_status: string;
  record_date: string; passed: boolean | null; score: number | null; proctor: string | null; file_path: string | null; notes: string | null;
  doc_type: string; is_test: boolean; cert_type: string; building: string; campus: string; client: string | null;
  scan_status: string | null; file_removed_at: string | null; file_removed_reason: string | null; config_ids: string[] | null;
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
  file_removed_at: string | null;
  file_removed_reason: string | null;
  config_ids: string[] | null;
}

export interface Lookup { id: string; name: string; is_test?: boolean; client_id?: string | null }
export interface Reason { id: string; label: string; needs_text: boolean }

const COLS = "id,employee_id,bullhorn_id,first_name,last_name,employee_status,record_date,passed,score,proctor,file_path,notes,doc_type,is_test,cert_type,building,campus,client,scan_status,file_removed_at,file_removed_reason,config_ids";
const WT_COLS = "id,employee_id,doc_type_id,cert_type_id,building_id,test_date,passed,score,proctor,file_path,notes,file_removed_at,file_removed_reason,config_ids";
const BUCKET = "employee-documents";

export const recordsApi = {
  list: async () => unwrap<RecordRow[]>("select v_records", await supabase().from("v_records").select(COLS).order("record_date", { ascending: false }).limit(1000)),
  forEmployee: async (employeeId: string) =>
    unwrap<WrittenTestRow[]>(
      "select written_tests",
      await supabase()
        .from("written_tests")
        .select(WT_COLS)
        .eq("employee_id", employeeId)
        .order("test_date", { ascending: false })
        .order("created_at", { ascending: false })
    ),
  docTypes: async () => unwrap<Lookup[]>("select doc_types", await supabase().from("doc_types").select("id,name,is_test,client_id").eq("active", true).order("sort_order").order("name")),
  certTypes: async () => unwrap<Lookup[]>("select cert_types", await supabase().from("cert_types").select("id,name").eq("active", true).order("sort_order").order("name")),
  removeReasons: async () => unwrap<Reason[]>("select reason_codes", await supabase().from("reason_codes").select("id,label,needs_text").eq("list", "file_remove").eq("active", true).order("sort_order")),
  add: async (a: { employeeId: string; eid: number; docType: string; certType: string; building: string; date: string; passed: boolean | null; score: number | null; proctor: string; notes: string; file: File | null; configIds?: string[] }) => {
    let path: string | null = null;
    if (a.file) {
      const ext = a.file.type === "application/pdf" ? "pdf" : a.file.type === "image/png" ? "png" : "jpg";
      path = `${a.eid}/${crypto.randomUUID()}.${ext}`;
      unwrap("upload document", await supabase().storage.from(BUCKET).upload(path, a.file, { contentType: a.file.type }));
    }
    return unwrap("insert written_tests", await supabase().from("written_tests").insert({
      employee_id: a.employeeId, doc_type_id: a.docType, cert_type_id: a.certType, building_id: a.building, test_date: a.date,
      passed: a.passed, score: a.score, proctor: a.proctor.trim() || null, notes: a.notes.trim() || null, file_path: path, config_ids: a.configIds ?? [], source: "manual",
    }));
  },
  update: async (a: { id: string; eid: number; docType: string; certType: string; building: string; date: string; passed: boolean | null; score: number | null; proctor: string; notes: string; file: File | null; existingFilePath: string | null; configIds?: string[] }) => {
    let path = a.existingFilePath;
    if (a.file) {
      const ext = a.file.type === "application/pdf" ? "pdf" : a.file.type === "image/png" ? "png" : "jpg";
      path = `${a.eid}/${crypto.randomUUID()}.${ext}`;
      unwrap("upload document", await supabase().storage.from(BUCKET).upload(path, a.file, { contentType: a.file.type }));
    }
    return unwrap("update written_tests", await supabase().from("written_tests").update({
      doc_type_id: a.docType, cert_type_id: a.certType, building_id: a.building, test_date: a.date,
      passed: a.passed, score: a.score, proctor: a.proctor.trim() || null, notes: a.notes.trim() || null, file_path: path, config_ids: a.configIds ?? [],
    }).eq("id", a.id));
  },
  openFile: async (path: string) => {
    const r = await supabase().storage.from(BUCKET).createSignedUrl(path, 60);
    if (r.error || !r.data) throw new Error("The file could not be opened.");
    return r.data.signedUrl;
  },
  removeFile: async (rec: RecordRow, reason: string) => {
    const name = rec.file_path!.split("/").pop()!;
    const held = `_removed/${rec.bullhorn_id}/${Date.now()}-${name}`;
    const mv = await supabase().storage.from(BUCKET).move(rec.file_path!, held);
    if (mv.error) throw new Error("The file could not be moved to the holding folder.");
    try { await rpc<string>("file_removed", { p_kind: "record", p_record: rec.id, p_original: rec.file_path, p_held: held, p_reason: reason }); }
    catch (e) { await supabase().storage.from(BUCKET).move(held, rec.file_path!); throw e; }
  },
  recordPaperTest: (a: { employee: string; docType: string; certType: string; building: string; testDate: string; passed: boolean; score: number | null; password: string }) =>
    rpc<string>("record_paper_test", { p_employee: a.employee, p_doc_type: a.docType, p_cert_type: a.certType, p_building: a.building, p_test_date: a.testDate, p_passed: a.passed, p_score: a.score, p_password: a.password }),
  fileRemoved: (a: { kind: string; record: string; original: string; held: string; reason: string }) =>
    rpc<string>("file_removed", { p_kind: a.kind, p_record: a.record, p_original: a.original, p_held: a.held, p_reason: a.reason }),
  fileRestored: (id: string) => rpc<void>("file_restored", { p_id: id }),
};

import { rpc } from "./rpc";

export const recordsApi = {
  recordPaperTest: (a: { employee: string; docType: string; certType: string; building: string; testDate: string; passed: boolean; score: number | null; password: string }) =>
    rpc<string>("record_paper_test", { p_employee: a.employee, p_doc_type: a.docType, p_cert_type: a.certType, p_building: a.building, p_test_date: a.testDate, p_passed: a.passed, p_score: a.score, p_password: a.password }),
  fileRemoved: (a: { kind: string; record: string; original: string; held: string; reason: string }) =>
    rpc<string>("file_removed", { p_kind: a.kind, p_record: a.record, p_original: a.original, p_held: a.held, p_reason: a.reason }),
  fileRestored: (id: string) => rpc<void>("file_restored", { p_id: id }),
};

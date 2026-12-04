import { rpc } from "./rpc";

export const evalsApi = {
  save: (a: { employee: string; building: string; evaluator: string; date: string; items: { config_id: string; passed: boolean }[]; notes?: string; certType?: string | null; appt?: string | null }) =>
    rpc("save_evals", { p_employee: a.employee, p_building: a.building, p_evaluator: a.evaluator, p_eval_date: a.date, p_items: a.items, p_notes: a.notes ?? null, p_cert_type: a.certType ?? null, p_appt: a.appt ?? null }),
  reviewOverride: (id: string, approve: boolean, note?: string) => rpc<void>("review_override", { p_id: id, p_approve: approve, p_note: note ?? null }),
};

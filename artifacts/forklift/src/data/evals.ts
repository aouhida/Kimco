import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";

export interface EvalItem { config_id: string; passed: boolean }
export interface EvalRow { id: string; building_id: string; config_id: string; evaluator_id: string; eval_date: string; passed: boolean; notes: string | null; source: string; replaced_by: string | null; corrects: string | null; correction_reason: string | null }
export interface EvalLogItem {
  eval_id: string;
  eval_date: string;
  passed: boolean;
  source: string;
  notes: string | null;
  building_id: string;
  building: string;
  campus: string;
  config_id: string;
  equipment_type: string;
  brand: string;
  attachment: string;
  power_train: string;
  evaluator_id: string;
  evaluator: string;
  cert_type: string | null;
  correction_reason: string | null;
  replaced_by: string | null;
  corrects: string | null;
}
export interface CertRow {
  certification_id: string;
  equipment_type: string;
  brand: string;
  attachment: string;
  power_train: string;
  sort_order?: number;
  cert_building: string;
  cert_building_id?: string;
  cert_campus?: string;
  issued_on: string;
  expires_on: string;
  days_left: number;
  status: string;
  evaluator: string;
  void_reason: string | null;
}
export interface EquipRow { config_id: string; equipment_type: string; brand: string; attachment: string; power_train: string }
export interface OverrideRow { id: string; requested_at: string; status: string; eval_date: string; bullhorn_id: number; first_name: string; last_name: string; building: string; campus: string; evaluator: string | null; missing: string[]; reason: string; requested_by_name: string | null; reviewed_by_name: string | null; review_note: string | null; equipment: string | null }

export const equipLabel = (e: { equipment_type: string; brand: string; attachment: string; power_train: string }) => [e.equipment_type, e.brand, e.attachment, e.power_train].join(" · ");

type SaveArgs = { employee: string; building: string; evaluator: string; date: string; items: EvalItem[]; notes: string; certType: string; appt: string | null };

export const evalsApi = {
  save: (a: SaveArgs) => rpc("save_evals", { p_employee: a.employee, p_building: a.building, p_evaluator: a.evaluator, p_eval_date: a.date, p_items: a.items, p_notes: a.notes || null, p_cert_type: a.certType, p_appt: a.appt }),
  override: (a: SaveArgs & { reason: string; password: string }) => rpc("override_eval", { p_employee: a.employee, p_building: a.building, p_evaluator: a.evaluator, p_eval_date: a.date, p_items: a.items, p_notes: a.notes || null, p_cert_type: a.certType, p_appt: a.appt, p_reason: a.reason, p_password: a.password }),
  correct: (a: { evalId: string; building: string; config: string; evaluator: string; date: string; passed: boolean; reason: string }) =>
    rpc<string>("correct_eval", { p_eval: a.evalId, p_building: a.building, p_config: a.config, p_evaluator: a.evaluator, p_eval_date: a.date, p_passed: a.passed, p_reason: a.reason }),
  options: () => rpc<{ override_enabled: boolean; scan_due_days: number }>("eval_options"),
  forPerson: async (employee: string) => unwrap<EvalRow[]>("select evals", await supabase().from("evals")
    .select("id,building_id,config_id,evaluator_id,eval_date,passed,notes,source,replaced_by,corrects,correction_reason").eq("employee_id", employee).order("eval_date", { ascending: false }).order("created_at", { ascending: false }).limit(100)),
  evalLogFor: async (employee: string) => unwrap<EvalLogItem[]>("select v_eval_log", await supabase().from("v_eval_log")
    .select("eval_id,eval_date,passed,source,notes,building_id,building,campus,config_id,equipment_type,brand,attachment,power_train,evaluator_id,evaluator,cert_type,correction_reason,replaced_by,corrects")
    .eq("employee_id", employee).order("eval_date", { ascending: false }).order("created_at", { ascending: false }).limit(200)),
  certsFor: async (employee: string) => unwrap<CertRow[]>("select v_certifications", await supabase().from("v_certifications")
    .select("certification_id,equipment_type,brand,attachment,power_train,sort_order,cert_building,cert_building_id,cert_campus,issued_on,expires_on,days_left,status,evaluator,void_reason")
    .eq("employee_id", employee).order("sort_order", { ascending: true }).order("brand", { ascending: true })),
  equipment: async () => unwrap<EquipRow[]>("select v_equipment", await supabase().from("v_equipment").select("config_id,equipment_type,brand,attachment,power_train").eq("active", true).order("sort_order")),
  overrides: async () => unwrap<OverrideRow[]>("select v_overrides", await supabase().from("v_overrides")
    .select("id,requested_at,status,eval_date,bullhorn_id,first_name,last_name,building,campus,evaluator,missing,reason,requested_by_name,reviewed_by_name,review_note,equipment").order("requested_at", { ascending: false }).limit(200)),
  reviewOverride: (id: string, approve: boolean, note?: string) => rpc<void>("review_override", { p_id: id, p_approve: approve, p_note: note ?? null }),
};

import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";

export interface PersonStatus {
  employee_id: string; bullhorn_id: number; first_name: string; last_name: string;
  employee_status: string; building: string | null; campus: string | null; home_building_id: string | null;
  has_photo: boolean; has_test: boolean; first_eval: string | null;
  expires_on: string | null; days_left: number | null;
  active_lines: number; cert_buildings: number; bldg_list: string | null;
  expired_lines: number; cert_status: string | null; last_printed: string | null;
}

export interface FullCertRow {
  certification_id: string; employee_id: string; bullhorn_id: number;
  first_name: string; last_name: string; employee_status: string;
  cert_building: string; cert_campus: string;
  equipment_type: string; brand: string; attachment: string; power_train: string;
  issued_on: string; expires_on: string; days_left: number; status: string; evaluator: string;
}

export interface EvalLogRow {
  eval_id: string; eval_date: string; passed: boolean; source: string; notes: string | null;
  bullhorn_id: number; first_name: string; last_name: string;
  building: string; campus: string; equipment_type: string; brand: string;
  attachment: string; power_train: string; evaluator: string; cert_type: string | null;
  correction_reason: string | null; replaced_by: string | null;
}

export interface ActivityRow {
  id: number; changed_at: string; user_email: string | null; user_role: string | null;
  table_name: string; action: string; note: string | null; row_key: string | null;
  bullhorn_id: number | null; first_name: string | null; last_name: string | null;
  old_row: Record<string, unknown> | null; new_row: Record<string, unknown> | null;
}

export const reportsApi = {
  logPrint: (what: string, employee?: string | null, note?: string) =>
    rpc<void>("log_print", { p_what: what, p_employee: employee ?? null, p_note: note ?? null }),
  peopleStatus: async () => unwrap<PersonStatus[]>("select v_person_status",
    await supabase().from("v_person_status")
      .select("employee_id,bullhorn_id,first_name,last_name,employee_status,building,campus,home_building_id,has_photo,has_test,first_eval,expires_on,days_left,active_lines,cert_buildings,bldg_list,expired_lines,cert_status,last_printed")
      .order("last_name").order("first_name").limit(3000)),
  certifications: async () => unwrap<FullCertRow[]>("select v_certifications",
    await supabase().from("v_certifications")
      .select("certification_id,employee_id,bullhorn_id,first_name,last_name,employee_status,cert_building,cert_campus,equipment_type,brand,attachment,power_train,issued_on,expires_on,days_left,status,evaluator")
      .in("status", ["Active", "Expiring", "Expired"]).order("last_name").order("first_name").limit(5000)),
  evalLog: async (from?: string, to?: string) => {
    let q = supabase().from("v_eval_log")
      .select("eval_id,eval_date,passed,source,notes,bullhorn_id,first_name,last_name,building,campus,equipment_type,brand,attachment,power_train,evaluator,cert_type,correction_reason,replaced_by")
      .order("eval_date", { ascending: false }).limit(2000);
    if (from) q = q.gte("eval_date", from);
    if (to) q = q.lte("eval_date", to);
    return unwrap<EvalLogRow[]>("select v_eval_log", await q);
  },
  activity: async () => unwrap<ActivityRow[]>("select v_activity",
    await supabase().from("v_activity")
      .select("id,changed_at,user_email,user_role,table_name,action,note,row_key,bullhorn_id,first_name,last_name,old_row,new_row")
      .order("changed_at", { ascending: false }).limit(500)),
};

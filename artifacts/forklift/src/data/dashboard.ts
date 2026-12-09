import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import type { DashAppt, DashEval, DashPerson } from "@/dashboard/dashboardMath";

const APPT_COLS = "id,group_id,employee_id,bullhorn_id,first_name,last_name,building_id,building,campus_id,campus,evaluator_id,evaluator,evaluator_user_id,requested_by,appt_date,appt_time,duration_min,status,status_note,notes,proposed_date,proposed_time,cert_type_id,cert_type,cert_icon,cert_color,config_ids,due_at_visit,requested_by_name,created_at,message_count";

export const dashboardApi = {
  people: async () => unwrap<DashPerson[]>("select v_person_status",
    await supabase().from("v_person_status")
      .select("employee_id,bullhorn_id,first_name,last_name,employee_status,building,campus,home_building_id,has_photo,has_test,expires_on,days_left,active_lines,expired_lines,cert_status,last_printed,bldg_list")
      .order("last_name").order("first_name").limit(3000)),

  evalLog: async (fromIso?: string) => {
    let q = supabase().from("v_eval_log")
      .select("eval_id,eval_date,passed,source,created_at,employee_id,building_id,evaluator_id,evaluator")
      .order("eval_date", { ascending: false }).limit(5000);
    if (fromIso) q = q.gte("eval_date", fromIso);
    return unwrap<DashEval[]>("select v_eval_log", await q);
  },

  /**
   * Encapsulated behind one function so Follow-ups can later move to a DB view
   * ("latest eval per person") without touching FollowUpsCard (A11).
   */
  followUpData: async () => {
    const [evals, scans] = await Promise.all([
      unwrap<DashEval[]>("select v_eval_log",
        await supabase().from("v_eval_log")
          .select("eval_id,eval_date,passed,source,created_at,employee_id,building_id,evaluator_id,evaluator")
          .order("eval_date", { ascending: false }).limit(5000)),
      unwrap<{ employee_id: string }[]>("select written_tests",
        await supabase().from("written_tests")
          .select("employee_id").eq("scan_pending", true).is("file_path", null).limit(2000)),
    ]);
    return { evals, scanOwedEmployeeIds: new Set(scans.map((s) => s.employee_id)) };
  },

  openAppointments: async () => unwrap<DashAppt[]>("select v_appointments",
    await supabase().from("v_appointments").select(APPT_COLS)
      .in("status", ["requested", "accepted", "proposed"])
      .order("appt_date").order("appt_time").limit(2000)),

  todayAppointments: async (todayIso: string) => unwrap<DashAppt[]>("select v_appointments",
    await supabase().from("v_appointments").select(APPT_COLS)
      .eq("appt_date", todayIso).order("appt_time").limit(500)),

  rangeAppointments: async (from: string, to: string) => unwrap<DashAppt[]>("select v_appointments",
    await supabase().from("v_appointments").select(APPT_COLS)
      .gte("appt_date", from).lte("appt_date", to).order("appt_date").order("appt_time").limit(2000)),

  alertDays: async () => {
    const rows = unwrap<{ alert_days: number }[]>("select app_settings",
      await supabase().from("app_settings").select("alert_days").eq("id", 1));
    return rows[0]?.alert_days ?? 30;
  },
};

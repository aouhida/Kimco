import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";

export interface Appt {
  id: string; appt_date: string; appt_time: string; duration_min: number; status: string; status_note: string | null; notes: string | null;
  employee_id: string; bullhorn_id: number; first_name: string; last_name: string; building_id: string; building: string; campus: string;
  evaluator_id: string; evaluator: string; evaluator_user_id: string | null; requested_by_name: string | null; cert_type: string | null;
  due_at_visit: string[] | null; proposed_date: string | null; proposed_time: string | null; message_count: number; group_id: string | null;
}
export interface Evaluator { id: string; full_name: string; campus_id: string | null; active: boolean }
export interface Equip { config_id: string; equipment_type: string; brand: string; attachment: string; power_train: string }
export interface Notice { id: string; kind: string; appointment_id: string | null; title: string; body: string | null; actor_name: string | null; created_at: string; read_at: string | null }
export interface Msg { id: string; user_name: string | null; body: string; created_at: string }
export interface Reason { id: string; label: string; needs_text: boolean }
export interface Conflict { id: string; appt_time: string; duration_min: number; employee: string; building: string; status: string }

const COLS = "id,appt_date,appt_time,duration_min,status,status_note,notes,employee_id,bullhorn_id,first_name,last_name,building_id,building,campus,evaluator_id,evaluator,evaluator_user_id,requested_by_name,cert_type,due_at_visit,proposed_date,proposed_time,message_count,group_id";

export const appointmentsApi = {
  range: async (from: string, to: string) => unwrap<Appt[]>("select v_appointments",
    await supabase().from("v_appointments").select(COLS).gte("appt_date", from).lte("appt_date", to).order("appt_date").order("appt_time").limit(2000)),
  one: async (id: string) => unwrap<Appt[]>("select v_appointments", await supabase().from("v_appointments").select(COLS).eq("id", id)),
  evaluators: async () => unwrap<Evaluator[]>("select evaluators", await supabase().from("evaluators").select("id,full_name,campus_id,active").eq("active", true).order("full_name")),
  evaluatorsFor: (employees: string[]) => rpc<string[]>("evaluators_for_employees", { p_employees: employees }),
  equipment: async (building: string) => unwrap<Equip[]>("select v_building_equipment",
    await supabase().from("v_building_equipment").select("config_id,equipment_type,brand,attachment,power_train").eq("building_id", building).eq("available", true)),
  reasons: async (list: string) => unwrap<Reason[]>("select reason_codes", await supabase().from("reason_codes").select("id,label,needs_text").eq("list", list).eq("active", true).order("sort_order")),
  conflicts: (a: { evaluator: string; date: string; time: string; duration: number }) =>
    rpc<Conflict[]>("appointment_conflicts", { p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_ignore: null }),
  save: (a: { employee: string; building: string; evaluator: string; date: string; time: string; duration: number; configs: string[]; notes: string; certType: string }) =>
    rpc<string>("save_appointment", { p_id: null, p_employee: a.employee, p_building: a.building, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_configs: a.configs, p_notes: a.notes, p_cert_type: a.certType }),
  saveGroup: (a: { people: { employee: string; cert_type: string; configs: string[] }[]; building: string; evaluator: string; date: string; time: string; duration: number; notes: string }) =>
    rpc<string>("save_group_appointment", { p_people: a.people, p_building: a.building, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_notes: a.notes }),
  respond: (id: string, action: string, note?: string, date?: string, time?: string) =>
    rpc<void>("respond_appointment", { p_id: id, p_action: action, p_note: note ?? null, p_date: date ?? null, p_time: time ?? null }),
  respondGroup: (group: string, action: string, note?: string, date?: string, time?: string) =>
    rpc<number>("respond_group", { p_group: group, p_action: action, p_note: note ?? null, p_date: date ?? null, p_time: time ?? null }),
  reschedule: (a: { id: string; employee: string; building: string; evaluator: string; date: string; time: string; duration: number; notes: string; certType: string | null }) => rpc<string>("save_appointment", { p_id: a.id, p_employee: a.employee, p_building: a.building, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_configs: [], p_notes: a.notes, p_cert_type: a.certType }),
  rescheduleGroup: (a: { group: string; evaluator: string; date: string; time: string; duration: number }) => rpc<number>("reschedule_group", { p_group: a.group, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration }),
  cancel: (id: string, reason: string) => rpc<void>("cancel_appointment", { p_id: id, p_reason: reason }),
  messages: async (id: string) => unwrap<Msg[]>("select appointment_messages", await supabase().from("appointment_messages").select("id,user_name,body,created_at").eq("appointment_id", id).order("created_at")),
  post: (id: string, body: string) => rpc<string>("post_appt_message", { p_id: id, p_body: body }),
  notices: async () => unwrap<Notice[]>("select notifications", await supabase().from("notifications").select("id,kind,appointment_id,title,body,actor_name,created_at,read_at").order("created_at", { ascending: false }).limit(100)),
  markRead: async (ids: string[]) => unwrap("update notifications", await supabase().from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids)),
};

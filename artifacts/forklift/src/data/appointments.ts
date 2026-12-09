import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";
import type { CalAppt } from "@/calendar/calendarLogic";

export type Appt = CalAppt;
export interface Evaluator { id: string; full_name: string; campus_id: string | null; user_id: string | null; active: boolean }
export interface Equip { config_id: string; equipment_type: string; brand: string; attachment: string; power_train: string }
export interface CertType { id: string; name: string; code: string | null; icon: string | null; color: string | null }
export interface Notice { id: string; kind: string; appointment_id: string | null; title: string; body: string | null; actor_name: string | null; created_at: string; read_at: string | null }
export interface Msg { id: string; user_name: string | null; body: string; created_at: string }
export interface Reason { id: string; label: string; needs_text: boolean }
export interface Conflict { id: string; appt_time: string; duration_min: number; employee: string; building: string; status: string; building_id: string; group_name: string }

const COLS = "id,group_id,employee_id,bullhorn_id,first_name,last_name,building_id,building,campus_id,campus,evaluator_id,evaluator,evaluator_user_id,appt_date,appt_time,duration_min,status,status_note,notes,proposed_date,proposed_time,cert_type_id,cert_type,cert_icon,cert_color,config_ids,due_at_visit,requested_by_name,created_at,message_count";

export const appointmentsApi = {
  range: async (from: string, to: string) => unwrap<Appt[]>("select v_appointments",
    await supabase().from("v_appointments").select(COLS).gte("appt_date", from).lte("appt_date", to).order("appt_date").order("appt_time").limit(2000)),
  needsAnswer: async (todayIso: string) => unwrap<Appt[]>("select v_appointments",
    await supabase().from("v_appointments").select(COLS).in("status", ["requested", "proposed"]).gte("appt_date", todayIso).order("appt_date").order("appt_time").limit(150)),
  one: async (id: string) => unwrap<Appt[]>("select v_appointments", await supabase().from("v_appointments").select(COLS).eq("id", id)),
  forEmployee: async (employeeId: string) => unwrap<Appt[]>("select v_appointments",
    await supabase().from("v_appointments").select(COLS).eq("employee_id", employeeId).order("appt_date", { ascending: false }).order("appt_time", { ascending: false }).limit(20)),
  byGroup: async (groupId: string) => unwrap<Appt[]>("select v_appointments", await supabase().from("v_appointments").select(COLS).eq("group_id", groupId).order("last_name").order("first_name")),
  evaluators: async () => unwrap<Evaluator[]>("select evaluators", await supabase().from("evaluators").select("id,full_name,campus_id,user_id,active").eq("active", true).order("full_name")),
  evaluatorsFor: (employees: string[]) => rpc<string[]>("evaluators_for_employees", { p_employees: employees }),
  certTypes: async () => unwrap<CertType[]>("select cert_types", await supabase().from("cert_types").select("id,name,code,icon,color").eq("active", true).order("sort_order").order("name")),
  equipment: async (building: string) => unwrap<Equip[]>("select v_building_equipment",
    await supabase().from("v_building_equipment").select("config_id,equipment_type,brand,attachment,power_train").eq("building_id", building).eq("available", true)),
  allEquipment: async () => unwrap<Equip[]>("select v_equipment",
    await supabase().from("v_equipment").select("config_id,equipment_type,brand,attachment,power_train").eq("active", true).order("equipment_type").order("brand")),
  personCertsAtBuilding: async (employeeId: string, buildingId: string) => {
    const [statusRows, cfgRows] = await Promise.all([
      unwrap<{ certification_id: string; status: string }[]>("select v_certifications",
        await supabase().from("v_certifications").select("certification_id,status").eq("employee_id", employeeId).eq("cert_building_id", buildingId)),
      unwrap<{ config_id: string }[]>("select certifications",
        await supabase().from("certifications").select("config_id").eq("employee_id", employeeId).eq("building_id", buildingId).is("voided_at", null).is("superseded_by", null)),
    ]);
    return {
      hasExpiringOrExpired: statusRows.some((r) => r.status === "Expiring" || r.status === "Expired"),
      activeConfigIds: [...new Set(cfgRows.map((r) => r.config_id))],
    };
  },
  missingGates: (employee: string, building: string, gate: "schedule" | "eval", onDate: string) =>
    rpc<string[]>("missing_gates", { p_employee: employee, p_building: building, p_gate: gate, p_on: onDate }),
  reasons: async (list: string) => unwrap<Reason[]>("select reason_codes", await supabase().from("reason_codes").select("id,label,needs_text").eq("list", list).eq("active", true).order("sort_order")),
  conflicts: (a: { evaluator: string; date: string; time: string; duration: number; ignore?: string | null }) =>
    rpc<Conflict[]>("appointment_conflicts", { p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_ignore: a.ignore ?? null }),
  save: (a: { id?: string | null; employee: string; building: string; evaluator: string; date: string; time: string; duration: number; configs: string[]; notes: string; certType: string }) =>
    rpc<string>("save_appointment", { p_id: a.id ?? null, p_employee: a.employee, p_building: a.building, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_configs: a.configs, p_notes: a.notes || null, p_cert_type: a.certType }),
  saveGroup: (a: { people: { employee: string; cert_type: string; configs: string[] }[]; building: string; evaluator: string; date: string; time: string; duration: number; notes: string }) =>
    rpc<string>("save_group_appointment", { p_people: a.people, p_building: a.building, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_notes: a.notes || null }),
  respond: (id: string, action: string, note?: string, date?: string, time?: string) =>
    rpc<void>("respond_appointment", { p_id: id, p_action: action, p_note: note ?? null, p_date: date ?? null, p_time: time ?? null }),
  respondGroup: (group: string, action: string, note?: string, date?: string, time?: string) =>
    rpc<number>("respond_group", { p_group: group, p_action: action, p_note: note ?? null, p_date: date ?? null, p_time: time ?? null }),
  respondGroupSome: (group: string, appts: string[], action: "propose" | "decline", note?: string, date?: string, time?: string, acceptRest?: boolean) =>
    rpc<number>("respond_group_some", { p_group: group, p_appts: appts, p_action: action, p_note: note ?? null, p_date: date ?? null, p_time: time ?? null, p_accept_rest: !!acceptRest }),
  reschedule: (a: { id: string; employee: string; building: string; evaluator: string; date: string; time: string; duration: number; notes: string; certType: string | null }) =>
    rpc<string>("save_appointment", { p_id: a.id, p_employee: a.employee, p_building: a.building, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_configs: [], p_notes: a.notes || null, p_cert_type: a.certType }),
  rescheduleGroup: (a: { group: string; evaluator: string; date: string; time: string; duration: number }) =>
    rpc<number>("reschedule_group", { p_group: a.group, p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration }),
  cancel: (id: string, reason: string) => rpc<void>("cancel_appointment", { p_id: id, p_reason: reason }),
  messages: async (id: string) => unwrap<Msg[]>("select appointment_messages", await supabase().from("appointment_messages").select("id,user_name,body,created_at").eq("appointment_id", id).order("created_at")),
  post: (id: string, body: string) => rpc<string>("post_appt_message", { p_id: id, p_body: body }),
  notices: async () => unwrap<Notice[]>("select notifications", await supabase().from("notifications").select("id,kind,appointment_id,title,body,actor_name,created_at,read_at").order("created_at", { ascending: false }).limit(100)),
  markRead: async (ids: string[]) => unwrap("update notifications", await supabase().from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids)),
};

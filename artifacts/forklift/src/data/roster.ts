import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";

export interface PersonRow {
  employee_id: string; bullhorn_id: number; first_name: string; last_name: string;
  employee_status: string; building: string | null; campus: string | null;
  cert_status: string | null; expires_on: string | null; days_left: number | null;
  bldg_list: string | null; home_building_id: string | null;
}
export interface Assignment { id: string; employee_id: string; building_id: string; active: boolean; assigned_on: string; ended_on: string | null }

const COLS = "employee_id,bullhorn_id,first_name,last_name,employee_status,building,campus,cert_status,expires_on,days_left,bldg_list,home_building_id";

export const rosterApi = {
  people: async () => unwrap<PersonRow[]>("select v_person_status", await supabase().from("v_person_status").select(COLS).order("last_name").order("first_name").limit(2000)),
  assignments: async (employeeId: string) => unwrap<Assignment[]>("select employee_assignments",
    await supabase().from("employee_assignments").select("id,employee_id,building_id,active,assigned_on,ended_on").eq("employee_id", employeeId).order("assigned_on", { ascending: false })),
  setAssignment: (employeeId: string, buildingId: string, active: boolean) =>
    rpc("set_assignment", { p_employee: employeeId, p_building: buildingId, p_active: active }),
};

import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";

export interface Account {
  id: string; name: string; code: string; active: boolean;
  cert_term_years: number | null; alert_days: number | null; max_card_lines: number | null;
  card_title: string | null; card_legal_text: string | null;
}
export interface Division { id: string; name: string; active: boolean }
export interface Branch { id: string; name: string; division_id: string | null; active: boolean }
export interface Group { id: string; name: string; client_id: string; branch_id: string | null; timezone: string; active: boolean }
export interface Location { id: string; code: string; campus_id: string; street: string; city: string; state: string; zip: string; active: boolean }

export const TIME_ZONES = [
  "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix",
  "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu",
];

export const setupApi = {
  divisions: async () => unwrap<Division[]>("select divisions", await supabase().from("divisions").select("id,name,active").order("name")),
  accounts: async () => unwrap<Account[]>("select clients", await supabase().from("clients")
    .select("id,name,code,active,cert_term_years,alert_days,max_card_lines,card_title,card_legal_text").order("name")),
  branches: async () => unwrap<Branch[]>("select branches", await supabase().from("branches").select("id,name,division_id,active").order("name")),
  groups: async () => unwrap<Group[]>("select campuses", await supabase().from("campuses")
    .select("id,name,client_id,branch_id,timezone,active").order("name")),
  locations: async () => unwrap<Location[]>("select buildings", await supabase().from("buildings")
    .select("id,code,campus_id,street,city,state,zip,active").order("code")),
  addAccount: async (a: { name: string; code: string }) =>
    unwrap("insert clients", await supabase().from("clients").insert({ name: a.name.trim(), code: a.code.trim().toUpperCase() })),
  updateAccount: async (id: string, patch: Partial<Omit<Account, "id">>) =>
    unwrap("update clients", await supabase().from("clients").update(patch).eq("id", id)),
  addGroup: async (g: { name: string; client_id: string; client_name: string; timezone: string }) =>
    unwrap("insert campuses", await supabase().from("campuses").insert({ name: g.name.trim(), client_id: g.client_id, client_name: g.client_name, timezone: g.timezone })),
  updateGroup: async (id: string, patch: Partial<Pick<Group, "timezone" | "active" | "name">>) =>
    unwrap("update campuses", await supabase().from("campuses").update(patch).eq("id", id)),
  addLocation: async (l: Omit<Location, "id" | "active">) =>
    unwrap("insert buildings", await supabase().from("buildings").insert({ ...l, code: l.code.trim() })),
  updateLocation: async (id: string, patch: Partial<Pick<Location, "active" | "street" | "city" | "state" | "zip">>) =>
    unwrap("update buildings", await supabase().from("buildings").update(patch).eq("id", id)),
};

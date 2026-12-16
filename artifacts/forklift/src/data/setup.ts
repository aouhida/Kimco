import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";
import type { SetupUsageRow } from "@/setup/accountsLogic";

export interface Account {
  id: string;
  name: string;
  code: string;
  active: boolean;
  cert_term_years: number | null;
  alert_days: number | null;
  max_card_lines: number | null;
  card_title: string | null;
  card_legal_text: string | null;
  test_upload_mode?: string | null;
}

export interface Division {
  id: string;
  name: string;
  active: boolean;
}

export interface Branch {
  id: string;
  name: string;
  division_id: string | null;
  active: boolean;
}

export interface Group {
  id: string;
  name: string;
  client_id: string;
  branch_id: string | null;
  timezone: string;
  active: boolean;
}

export interface Location {
  id: string;
  code: string;
  campus_id: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  active: boolean;
}

export interface SaveLocationResult {
  location_id: string;
  group_id: string;
  group_name: string;
  client_id: string;
  branch_id: string;
  division_id: string;
  created_division: boolean;
  created_branch: boolean;
  created_account: boolean;
  created_group: boolean;
}

export interface MovePreviewResult {
  people_count: number;
  old_group: string;
  new_group: string;
  gaining_users: { full_name: string; email: string }[];
  losing_users: { full_name: string; email: string }[];
}

export const TIME_ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
];

export const setupApi = {
  divisions: async () =>
    unwrap<Division[]>("select divisions", await supabase().from("divisions").select("id,name,active").order("name")),
  accounts: async () =>
    unwrap<Account[]>(
      "select clients",
      await supabase()
        .from("clients")
        .select("id,name,code,active,cert_term_years,alert_days,max_card_lines,card_title,card_legal_text")
        .order("name"),
    ),
  branches: async () =>
    unwrap<Branch[]>(
      "select branches",
      await supabase().from("branches").select("id,name,division_id,active").order("name"),
    ),
  groups: async () =>
    unwrap<Group[]>(
      "select campuses",
      await supabase().from("campuses").select("id,name,client_id,branch_id,timezone,active").order("name"),
    ),
  locations: async () =>
    unwrap<Location[]>(
      "select buildings",
      await supabase().from("buildings").select("id,code,campus_id,street,city,state,zip,active").order("code"),
    ),

  setupUsage: () => rpc<SetupUsageRow[]>("setup_usage"),

  saveLocationRow: (p: {
    division: string;
    branch: string;
    account: string;
    code: string;
    groupName?: string | null;
    street: string;
    city: string;
    state: string;
    zip: string;
    active?: boolean;
    locationId?: string | null;
    timezone?: string | null;
  }) =>
    rpc<SaveLocationResult>("save_location_row", {
      p_division: p.division,
      p_branch: p.branch,
      p_account: p.account,
      p_code: p.code,
      p_group_name: p.groupName ?? null,
      p_street: p.street,
      p_city: p.city,
      p_state: p.state,
      p_zip: p.zip,
      p_active: p.active ?? true,
      p_location_id: p.locationId ?? null,
      p_timezone: p.timezone ?? null,
    }),

  locationMovePreview: (locationId: string, branch: string, account: string) =>
    rpc<MovePreviewResult>("location_move_preview", {
      p_location_id: locationId,
      p_branch: branch,
      p_account: account,
    }),

  adminDeleteSetup: (level: "location" | "campus" | "customer" | "branch" | "division", id: string) =>
    rpc<void>("admin_delete_setup", { p_level: level, p_id: id }),

  logAccountsImport: (note: string) =>
    rpc<void>("log_event", { p_action: "Imported accounts and locations", p_note: note }),

  seedAccountDocRules: (clientId: string, copyFromClientId?: string | null) =>
    rpc<void>("seed_account_doc_rules", {
      p_client_id: clientId,
      p_copy_from_client_id: copyFromClientId ?? null,
    }),

  updateDivision: async (id: string, patch: Partial<Pick<Division, "name" | "active">>) =>
    unwrap("update divisions", await supabase().from("divisions").update(patch).eq("id", id)),

  updateBranch: async (id: string, patch: Partial<Pick<Branch, "name" | "division_id" | "active">>) =>
    unwrap("update branches", await supabase().from("branches").update(patch).eq("id", id)),

  addAccount: async (a: { name: string; code: string }) =>
    unwrap(
      "insert clients",
      await supabase().from("clients").insert({ name: a.name.trim(), code: a.code.trim().toUpperCase() }),
    ),
  updateAccount: async (id: string, patch: Partial<Omit<Account, "id">>) =>
    unwrap("update clients", await supabase().from("clients").update(patch).eq("id", id)),
  addGroup: async (g: { name: string; client_id: string; client_name: string; timezone: string }) =>
    unwrap(
      "insert campuses",
      await supabase().from("campuses").insert({
        name: g.name.trim(),
        client_id: g.client_id,
        client_name: g.client_name,
        timezone: g.timezone,
      }),
    ),
  updateGroup: async (id: string, patch: Partial<Pick<Group, "timezone" | "active" | "name" | "branch_id">>) =>
    unwrap("update campuses", await supabase().from("campuses").update(patch).eq("id", id)),
  addLocation: async (l: Omit<Location, "id" | "active">) =>
    unwrap("insert buildings", await supabase().from("buildings").insert({ ...l, code: l.code.trim() })),
  updateLocation: async (id: string, patch: Partial<Pick<Location, "active" | "street" | "city" | "state" | "zip" | "campus_id">>) =>
    unwrap("update buildings", await supabase().from("buildings").update(patch).eq("id", id)),
};

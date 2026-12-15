import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";

export interface NamedItem {
  id: string;
  name: string;
  active: boolean;
}

export interface EquipTypeItem extends NamedItem {
  sort_order: number;
}

export interface EquipConfig {
  id: string;
  type_id: string;
  brand_id: string;
  attachment_id: string;
  power_train_id: string;
  active: boolean;
}

export interface BuildingEquipRow {
  building_id: string;
  config_id: string;
  active: boolean;
}

export interface EquipmentUsage {
  types: Record<string, number>;
  brands: Record<string, number>;
  attachments: Record<string, number>;
  power_trains: Record<string, number>;
  combo_certs: Record<string, number>;
  location_combo_certs: Record<string, number>;
}

export interface EvaluatorRow {
  id: string;
  full_name: string;
  campus_id: string | null;
  active: boolean;
}

export interface DocTypeRow {
  id: string;
  name: string;
  code: string | null;
  client_id: string | null;
  is_test: boolean;
  gates_eval: boolean;
  gates_schedule: boolean;
  sort_order: number;
  active: boolean;
}

export interface GateRuleRow {
  id: string;
  doc_type_id: string;
  building_id: string;
  timing: "none" | "eval" | "schedule";
}

export interface ReasonRow {
  id: string;
  list: string;
  label: string;
  needs_text: boolean;
  active: boolean;
}

export interface RemovedFileRow {
  id: string;
  kind: string;
  bucket: string;
  original_path: string;
  held_path: string;
  bullhorn_id: number | null;
  first_name: string | null;
  last_name: string | null;
  reason: string;
  removed_at: string;
  removed_by_name: string | null;
  purge_after: string;
  status: string;
  record_type: string | null;
}

export interface AppSettings {
  id: number;
  cert_term_years: number;
  alert_days: number;
  max_card_lines: number;
  card_title: string;
  card_legal_text: string;
  issuing_authority: string;
  logo_path: string | null;
  pw_expire_days: number;
  pw_warn_days: number;
  pw_history: number;
  scan_due_days: number;
  override_enabled: boolean;
  role_perms: Record<string, Record<string, number>> | null;
  test_upload_mode?: string | null;
}

const simple = (table: string) => ({
  list: async () =>
    unwrap<NamedItem[]>(`select ${table}`, await supabase().from(table).select("id,name,active").order("name")),
  add: async (name: string) =>
    unwrap(`insert ${table}`, await supabase().from(table).insert({ name: name.trim(), active: true })),
  update: async (id: string, name: string) =>
    unwrap(`update ${table}`, await supabase().from(table).update({ name: name.trim() }).eq("id", id)),
  toggle: async (id: string, active: boolean) =>
    unwrap(`update ${table}`, await supabase().from(table).update({ active }).eq("id", id)),
});

export const listsApi = {
  equipmentTypes: {
    list: async () =>
      unwrap<EquipTypeItem[]>(
        "select equipment_types",
        await supabase().from("equipment_types").select("id,name,sort_order,active").order("sort_order").order("name"),
      ),
    add: async (name: string, sort_order = 99) =>
      unwrap(
        "insert equipment_types",
        await supabase().from("equipment_types").insert({ name: name.trim(), sort_order, active: true }),
      ),
    update: async (id: string, patch: { name?: string; sort_order?: number }) =>
      unwrap(
        "update equipment_types",
        await supabase()
          .from("equipment_types")
          .update({
            ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
            ...(patch.sort_order !== undefined ? { sort_order: patch.sort_order } : {}),
          })
          .eq("id", id),
      ),
    toggle: async (id: string, active: boolean) =>
      unwrap("update equipment_types", await supabase().from("equipment_types").update({ active }).eq("id", id)),
  },
  brands: simple("brands"),
  attachments: simple("attachments"),
  powerTrains: simple("power_trains"),
  agencies: simple("agencies"),
  certTypes: simple("cert_types"),

  configs: async () =>
    unwrap<EquipConfig[]>(
      "select equipment_configs",
      await supabase().from("equipment_configs").select("id,type_id,brand_id,attachment_id,power_train_id,active"),
    ),
  addConfig: async (c: { type_id: string; brand_id: string; attachment_id: string; power_train_id: string }) =>
    unwrap("insert equipment_configs", await supabase().from("equipment_configs").insert({ ...c, active: true })),
  toggleConfig: async (id: string, active: boolean) =>
    unwrap("update equipment_configs", await supabase().from("equipment_configs").update({ active }).eq("id", id)),

  buildingEquip: async (buildingId: string) =>
    unwrap<{ config_id: string; active: boolean }[]>(
      "select building_equipment",
      await supabase().from("building_equipment").select("config_id,active").eq("building_id", buildingId),
    ),
  allBuildingEquip: async () =>
    unwrap<BuildingEquipRow[]>(
      "select building_equipment",
      await supabase().from("building_equipment").select("building_id,config_id,active"),
    ),
  setBuildingEquip: async (building_id: string, config_id: string, active: boolean) =>
    unwrap(
      "upsert building_equipment",
      await supabase()
        .from("building_equipment")
        .upsert({ building_id, config_id, active }, { onConflict: "building_id,config_id" }),
    ),

  copyLocationEquipment: (fromLocationId: string, toLocationId: string) =>
    rpc<number>("copy_location_equipment", {
      p_from_location: fromLocationId,
      p_to_location: toLocationId,
    }),

  importLocationEquipment: (
    changes: { row_no: number; location_id: string; config_id: string; active: boolean }[],
    fileName: string,
  ) =>
    rpc<{ row_no: number; ok: boolean; message: string | null }[]>("import_location_equipment", {
      p_changes: changes,
      p_file_name: fileName,
    }),

  equipmentUsage: () => rpc<EquipmentUsage>("equipment_usage"),

  evaluators: async () =>
    unwrap<EvaluatorRow[]>(
      "select evaluators",
      await supabase().from("evaluators").select("id,full_name,campus_id,active").order("full_name"),
    ),
  addEvaluator: async (full_name: string, campus_id: string | null) =>
    unwrap(
      "insert evaluators",
      await supabase().from("evaluators").insert({ full_name: full_name.trim(), campus_id: campus_id || null, active: true }),
    ),
  toggleEvaluator: async (id: string, active: boolean) =>
    unwrap("update evaluators", await supabase().from("evaluators").update({ active }).eq("id", id)),

  docTypes: async () =>
    unwrap<DocTypeRow[]>(
      "select doc_types",
      await supabase()
        .from("doc_types")
        .select("id,name,code,client_id,is_test,gates_eval,gates_schedule,sort_order,active")
        .order("sort_order")
        .order("name"),
    ),
  addDocType: async (d: { name: string; code: string | null; is_test: boolean; gates_eval: boolean; gates_schedule: boolean }) =>
    unwrap("insert doc_types", await supabase().from("doc_types").insert({ ...d, active: true })),
  toggleDocType: async (id: string, active: boolean) =>
    unwrap("update doc_types", await supabase().from("doc_types").update({ active }).eq("id", id)),

  gateRules: async () =>
    unwrap<GateRuleRow[]>(
      "select doc_gate_rules",
      await supabase().from("doc_gate_rules").select("id,doc_type_id,building_id,timing"),
    ),
  saveGateRule: async (doc_type_id: string, building_id: string, timing: "none" | "eval" | "schedule") =>
    unwrap(
      "upsert doc_gate_rules",
      await supabase().from("doc_gate_rules").upsert({ doc_type_id, building_id, timing }, { onConflict: "doc_type_id,building_id" }),
    ),

  reasons: async () =>
    unwrap<ReasonRow[]>(
      "select reason_codes",
      await supabase().from("reason_codes").select("id,list,label,needs_text,active").order("list").order("sort_order"),
    ),
  addReason: async (r: { list: string; label: string; needs_text: boolean }) =>
    unwrap("insert reason_codes", await supabase().from("reason_codes").insert({ ...r, active: true })),
  toggleReason: async (id: string, active: boolean) =>
    unwrap("update reason_codes", await supabase().from("reason_codes").update({ active }).eq("id", id)),

  settings: async () =>
    unwrap<AppSettings>("select app_settings", await supabase().from("app_settings").select("*").eq("id", 1).single()),
  saveSettings: async (patch: Partial<AppSettings>) =>
    unwrap(
      "update app_settings",
      await supabase().from("app_settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1),
    ),
  uploadLogo: async (file: File) => {
    const ext = file.name.toLowerCase().endsWith(".png") ? "png" : "jpg";
    const path = `logo-${Date.now()}.${ext}`;
    const up = await supabase().storage.from("app-assets").upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) throw up.error;
    return path;
  },

  removedFiles: async () =>
    unwrap<RemovedFileRow[]>(
      "select v_removed_files",
      await supabase()
        .from("v_removed_files")
        .select(
          "id,kind,bucket,original_path,held_path,bullhorn_id,first_name,last_name,reason,removed_at,removed_by_name,purge_after,status,record_type",
        )
        .order("removed_at", { ascending: false })
        .limit(200),
    ),
  restoreFile: async (r: RemovedFileRow) => {
    const mv = await supabase().storage.from(r.bucket).move(r.held_path, r.original_path);
    if (mv.error) throw mv.error;
    await rpc<void>("file_restored", { p_id: r.id });
  },
  purgeFile: async (r: RemovedFileRow) => {
    await supabase().storage.from(r.bucket).remove([r.held_path]);
    await rpc<void>("file_purged", { p_id: r.id });
  },
};

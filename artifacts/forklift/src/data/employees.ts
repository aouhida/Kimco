import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";
import type { EmployeesRow } from "./database.types";

export type Employee = EmployeesRow;

export interface RosterEmployee {
  id: string;
  bullhorn_id: number;
  first_name: string;
  last_name: string;
  agency_id: string;
  home_building_id: string;
  photo_path: string | null;
  status: string;
  status_date: string;
  source: string;
  bullhorn_verified_at?: string | null;
  needs_review?: boolean;
  review_reason?: string | null;
}

export interface WrittenTestStatusRow {
  employee_id: string;
  status: string;
  test_date: string | null;
}

export interface TransferRow {
  id: string;
  employee_id: string;
  from_building_id: string | null;
  to_building_id: string;
  effective_date: string;
  notes: string | null;
  created_at: string;
}

export interface ImportResult {
  row_no: number;
  eid: string | null;
  employee_name: string | null;
  building: string | null;
  action: string;
  message: string | null;
}

export interface HistoricalImportResult {
  row_no: number;
  eid: string | null;
  employee_name: string | null;
  building: string | null;
  equipment: string | null;
  eval_date: string | null;
  action: string;
  message: string | null;
  employee_id: string | null;
}

const ROSTER_COLS = "id,bullhorn_id,first_name,last_name,agency_id,home_building_id,photo_path,status,status_date,source,bullhorn_verified_at,needs_review,review_reason";
const PAGE_SIZE = 1000;

async function fetchAllPages<T>(fetchPage: (from: number, to: number) => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await fetchPage(offset, offset + PAGE_SIZE - 1);
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return all;
}

export const employeesApi = {
  roster: () =>
    fetchAllPages<RosterEmployee>(async (from, to) =>
      unwrap<RosterEmployee[]>(
        "select employees",
        await supabase()
          .from("employees")
          .select(ROSTER_COLS)
          .order("last_name", { ascending: true })
          .order("first_name", { ascending: true })
          .range(from, to)
      )
    ),

  one: async (id: string): Promise<RosterEmployee | null> => {
    const rows = unwrap<RosterEmployee[]>(
      "select employees",
      await supabase().from("employees").select(ROSTER_COLS).eq("id", id).limit(1)
    );
    return rows[0] ?? null;
  },

  findByEid: async (eid: number): Promise<RosterEmployee | null> => {
    const rows = unwrap<RosterEmployee[]>(
      "select employees",
      await supabase().from("employees").select(ROSTER_COLS).eq("bullhorn_id", eid).limit(1)
    );
    return rows[0] ?? null;
  },

  testStatusMap: async (): Promise<Record<string, WrittenTestStatusRow>> => {
    const rows = await fetchAllPages<WrittenTestStatusRow>(async (from, to) =>
      unwrap<WrittenTestStatusRow[]>(
        "select v_written_test_status",
        await supabase()
          .from("v_written_test_status")
          .select("employee_id,status,test_date")
          .order("employee_id", { ascending: true })
          .range(from, to)
      )
    );
    const map: Record<string, WrittenTestStatusRow> = {};
    for (const r of rows) map[r.employee_id] = r;
    return map;
  },

  updateDetails: async (id: string, patch: { first_name: string; last_name: string; agency_id: string }) =>
    unwrap("update employees", await supabase().from("employees").update(patch).eq("id", id)),

  moveLocation: async (employeeId: string, toBuildingId: string) =>
    unwrap(
      "insert transfers",
      await supabase().from("transfers").insert({
        employee_id: employeeId,
        to_building_id: toBuildingId,
        notes: "Moved from Employees page",
      })
    ),

  setStatus: async (id: string, status: "active" | "terminated", statusDate: string) =>
    unwrap(
      "update employees",
      await supabase().from("employees").update({ status, status_date: statusDate }).eq("id", id)
    ),

  transfersFor: async (employeeId: string) =>
    unwrap<TransferRow[]>(
      "select transfers",
      await supabase()
        .from("transfers")
        .select("id,employee_id,from_building_id,to_building_id,effective_date,notes,created_at")
        .eq("employee_id", employeeId)
        .order("effective_date", { ascending: false })
        .order("created_at", { ascending: false })
    ),

  signedPhotoUrl: async (path: string): Promise<string> => {
    const r = await supabase().storage.from("employee-photos").createSignedUrl(path, 600);
    if (r.error || !r.data?.signedUrl) throw new Error("Photo could not load");
    return r.data.signedUrl;
  },

  uploadPhoto: async (eid: number, blob: Blob): Promise<string> => {
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const path = `${eid}/photo-${Date.now()}.${ext}`;
    unwrap(
      "upload photo",
      await supabase().storage.from("employee-photos").upload(path, blob, { upsert: true, contentType: blob.type || "image/jpeg" })
    );
    await rpc<void>("set_employee_photo", { p_eid: eid, p_path: path });
    return path;
  },

  removePhoto: async (a: { employeeId: string; eid: number; photoPath: string; reason: string; purgeNow?: boolean }) => {
    const name = a.photoPath.split("/").pop() ?? "photo.jpg";
    const held = `_removed/${a.eid}/${Date.now()}-${name}`;
    const mv = await supabase().storage.from("employee-photos").move(a.photoPath, held);
    if (mv.error) throw new Error("The photo could not be moved to the holding folder.");
    try {
      await rpc<string>("file_removed", {
        p_kind: "photo",
        p_record: a.employeeId,
        p_original: a.photoPath,
        p_held: held,
        p_reason: a.reason,
        p_purge_now: !!a.purgeNow,
      });
    } catch (e) {
      await supabase().storage.from("employee-photos").move(held, a.photoPath);
      throw e;
    }
  },

  add: (a: { eid: string; firstName: string; lastName: string; building: string; agency?: string | null }) =>
    rpc<string>("add_employee", {
      p_eid: a.eid,
      p_first_name: a.firstName,
      p_last_name: a.lastName,
      p_building: a.building,
      p_agency: a.agency ?? null,
    }),

  importRoster: (rows: unknown[], commit: boolean, client: string | null) =>
    rpc<ImportResult[]>("import_roster", { p_rows: rows, p_commit: commit, p_client: client }),

  importHistoricalCerts: (rows: unknown[], commit: boolean, client: string | null) =>
    rpc<HistoricalImportResult[]>("import_historical_certs", { p_rows: rows, p_commit: commit, p_client: client }),

  setPhoto: (eid: number, path: string) => rpc<void>("set_employee_photo", { p_eid: eid, p_path: path }),
};

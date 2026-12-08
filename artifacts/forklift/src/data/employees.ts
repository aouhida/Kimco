import { rpc } from "./rpc";
import type { EmployeesRow } from "./database.types";

export type Employee = EmployeesRow;
export interface ImportResult { row_no: number; eid: string | null; employee_name: string | null; building: string | null; action: string; message: string | null }

export const employeesApi = {
  add: (a: { eid: string; firstName: string; lastName: string; building: string; agency?: string | null }) =>
    rpc<string>("add_employee", { p_eid: a.eid, p_first_name: a.firstName, p_last_name: a.lastName, p_building: a.building, p_agency: a.agency ?? null }),
  importRoster: (rows: unknown[], commit: boolean, client: string | null) =>
    rpc<ImportResult[]>("import_roster", { p_rows: rows, p_commit: commit, p_client: client }),
  setPhoto: (eid: number, path: string) => rpc<void>("set_employee_photo", { p_eid: eid, p_path: path }),
};

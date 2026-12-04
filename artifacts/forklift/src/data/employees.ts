import { rpc } from "./rpc";
import type { EmployeesRow } from "./database.types";

export type Employee = EmployeesRow;

export const employeesApi = {
  add: (a: { eid: string; firstName: string; lastName: string; building: string; agency?: string | null }) =>
    rpc<string>("add_employee", { p_eid: a.eid, p_first_name: a.firstName, p_last_name: a.lastName, p_building: a.building, p_agency: a.agency ?? null }),
  importRoster: (rows: unknown[], commit: boolean) => rpc("import_roster", { p_rows: rows, p_commit: commit }),
  setPhoto: (eid: number, path: string) => rpc<void>("set_employee_photo", { p_eid: eid, p_path: path }),
};

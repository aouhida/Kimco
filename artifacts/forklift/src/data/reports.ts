import { rpc } from "./rpc";

export const reportsApi = {
  logPrint: (what: string, employee?: string | null, note?: string) => rpc<void>("log_print", { p_what: what, p_employee: employee ?? null, p_note: note ?? null }),
};

import type { Json } from "@/data/database.types";

export type Role = "admin" | "staff" | "evaluator" | "client";
export type Level = 0 | 1 | 2;
type Grid = Record<string, Level>;

/** Default grid, section 5.1 of the requirements. Used for keys that Admin has not saved yet. */
export const DEFAULT_PERMS: Record<Exclude<Role, "admin">, Grid> = {
  staff: {
    dashboard: 1, employees: 2, add_employee: 1, import: 1, photo_upload: 1, photos: 1, tests: 2, test_scans: 1, schedule: 1,
    calendar: 1, evals: 0, eval_correct: 0, badges: 2, certificate: 1, certificate_print: 0, combos_view: 1, messages: 0,
    appt_notes: 0, eval_feedback: 0, kudos: 1, dash_kpi_active: 1, dash_kpi_current: 1, dash_kpi_due: 1, dash_kpi_nocert: 1,
    dash_kpi_expired: 1, dash_kpi_test: 1, dash_kpi_photo: 1, dash_kpi_print: 1, dash_recert_list: 1, dash_activity: 1,
    dash_schedule: 1, dash_my_day: 0, dash_waiting: 1, dash_ready: 1, dash_eval_results: 0, dash_followups: 1,
    report_certified: 1, report_due: 1, report_gaps: 1, report_activity: 1,
  },
  evaluator: {
    dashboard: 1, employees: 1, add_employee: 1, import: 0, photo_upload: 1, photos: 1, tests: 2, test_scans: 1, schedule: 0,
    calendar: 1, evals: 1, eval_correct: 0, badges: 2, certificate: 1, certificate_print: 0, combos_view: 1, messages: 0,
    appt_notes: 0, eval_feedback: 1, kudos: 1, dash_kpi_active: 1, dash_kpi_current: 1, dash_kpi_due: 1, dash_kpi_nocert: 1,
    dash_kpi_expired: 1, dash_kpi_test: 1, dash_kpi_photo: 1, dash_kpi_print: 1, dash_recert_list: 1, dash_activity: 1,
    dash_schedule: 1, dash_my_day: 1, dash_waiting: 1, dash_ready: 0, dash_eval_results: 0, dash_followups: 1,
    report_certified: 1, report_due: 1, report_gaps: 1, report_activity: 1,
  },
  client: {
    dashboard: 1, employees: 1, add_employee: 0, import: 0, photo_upload: 0, photos: 1, tests: 1, test_scans: 1, schedule: 0,
    calendar: 0, evals: 0, eval_correct: 0, badges: 0, certificate: 1, certificate_print: 0, combos_view: 0, messages: 0,
    appt_notes: 0, eval_feedback: 0, kudos: 0, dash_kpi_active: 1, dash_kpi_current: 1, dash_kpi_due: 1, dash_kpi_nocert: 1,
    dash_kpi_expired: 1, dash_kpi_test: 0, dash_kpi_photo: 0, dash_kpi_print: 0, dash_recert_list: 1, dash_activity: 0,
    dash_schedule: 0, dash_my_day: 0, dash_waiting: 0, dash_ready: 0, dash_eval_results: 0, dash_followups: 0,
    report_certified: 1, report_due: 1, report_gaps: 0, report_activity: 0,
  },
};

/** R-040: these are never available to Client logins, whatever the saved grid says. */
const NEVER_FOR_CLIENT = new Set(["schedule", "calendar", "messages", "appt_notes", "kudos", "evals", "eval_correct"]);

const asLevel = (v: unknown): Level | null => (v === 0 || v === 1 || v === 2 ? v : v === true ? 1 : v === false ? 0 : null);

export function makeCan(role: Role, rolePerms: Json | null): (key: string) => Level {
  const saved = (rolePerms && typeof rolePerms === "object" && !Array.isArray(rolePerms) ? (rolePerms as Record<string, Json>)[role] : null) as
    | Record<string, Json>
    | null;
  return (key: string): Level => {
    if (role === "admin") return 2;
    if (role === "client" && NEVER_FOR_CLIENT.has(key)) return 0;
    const fromGrid = saved ? asLevel(saved[key]) : null;
    if (fromGrid !== null) return fromGrid;
    return DEFAULT_PERMS[role][key] ?? 0;
  };
}

export const ROLE_LABEL: Record<Role, string> = { admin: "Super Admin", staff: "Staff", evaluator: "Certifier", client: "Client" };

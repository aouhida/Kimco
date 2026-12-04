import { rpc } from "./rpc";

export const appointmentsApi = {
  conflicts: (a: { evaluator: string; date: string; time: string; duration: number; ignore?: string | null }) =>
    rpc("appointment_conflicts", { p_evaluator: a.evaluator, p_date: a.date, p_time: a.time, p_duration: a.duration, p_ignore: a.ignore ?? null }),
  respond: (id: string, action: string, note?: string) => rpc<void>("respond_appointment", { p_id: id, p_action: action, p_note: note ?? null }),
  cancel: (id: string, reason: string) => rpc<void>("cancel_appointment", { p_id: id, p_reason: reason }),
  message: (id: string, body: string) => rpc<string>("post_appt_message", { p_id: id, p_body: body }),
  evaluatorsFor: (employees: string[]) => rpc<string[]>("evaluators_for_employees", { p_employees: employees }),
};

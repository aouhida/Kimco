import { supabase } from "./supabase";

interface DbErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

/** Writes the detail to the server log. Never throws, never sends passwords or tokens. */
export function reportError(where: string, err: unknown): void {
  const e = err as DbErrorLike;
  const message = `${e?.code ? `[${e.code}] ` : ""}${e?.message ?? String(err)}`.slice(0, 500);
  console.error(where, message);
  try {
    void fetch("/api/client-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ where, message }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* logging must never break the screen */
  }
}

/** Turns a database error into a plain sentence (duplicate, in use, no access). */
export function plainMessage(err: unknown): string {
  const e = err as DbErrorLike;
  const msg = e?.message ?? "";
  // The database writes its own plain-English messages for rule failures. Use them as they are.
  if (e?.code === "P0001" && msg) return msg;
  switch (e?.code) {
    case "23505":
      return "That already exists.";
    case "23503":
      return "That is in use, so it cannot be changed. Turn it off instead.";
    case "42501":
      return "You do not have access to do that.";
    case "23514":
      return "That value is not allowed. Check it and try again.";
    case "23502":
      return "A required value is missing.";
    case "PGRST301":
    case "PGRST303":
      return "Your sign-in has expired. Sign in again.";
  }
  if (/row-level security|permission denied/i.test(msg)) return "You do not have access to do that.";
  if (/duplicate key/i.test(msg)) return "That already exists.";
  if (/foreign key|violates.*constraint/i.test(msg)) return "That is in use, so it cannot be changed.";
  if (/failed to fetch|network/i.test(msg)) return "Cannot reach the server. Check your connection and try again.";
  return msg && msg.length < 160 && !/^\{|select |insert |function /i.test(msg) ? msg : "Something went wrong. Try again.";
}

/** Throws a plain-message error after logging the detail. Use after every Supabase call. */
export function unwrap<T>(where: string, res: { data: T | null; error: DbErrorLike | null }): T {
  if (res.error) {
    reportError(where, res.error);
    throw new PlainError(plainMessage(res.error));
  }
  return res.data as T;
}

export class PlainError extends Error {}

export async function logEvent(action: string, note?: string): Promise<void> {
  const { error } = await supabase().rpc("log_event", { p_action: action, p_note: note ?? null });
  if (error) reportError(`log_event(${action})`, error);
}

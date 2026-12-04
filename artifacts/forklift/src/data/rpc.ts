import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";

/** One place for every database function call. Errors become plain messages and the detail goes to the server log. */
export async function rpc<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T> {
  return unwrap<T>(`rpc ${name}`, await supabase().rpc(name, args));
}

export async function select<T>(table: string, build: (q: ReturnType<ReturnType<typeof supabase>["from"]>) => PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>): Promise<T> {
  return unwrap<T>(`select ${table}`, await build(supabase().from(table)));
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AppConfig } from "./config";

let client: SupabaseClient | null = null;

export function initSupabase(cfg: AppConfig): SupabaseClient {
  client = createClient(cfg.supabaseUrl, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
  });
  return client;
}

export function supabase(): SupabaseClient {
  if (!client) throw new Error("The app is not connected yet.");
  return client;
}

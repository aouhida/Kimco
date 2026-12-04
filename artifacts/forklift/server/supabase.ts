import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface PublicConfig {
  url: string;
  publishableKey: string;
}

export function publicConfig(): PublicConfig | null {
  const url = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && publishableKey ? { url, publishableKey } : null;
}

/**
 * A Supabase client that acts as the caller, using the caller's own access token and the publishable key.
 * Database permission rules apply to everything it does. The service role key is never used here (defect D5).
 */
export function clientForCaller(cfg: PublicConfig, accessToken: string): SupabaseClient {
  return createClient(cfg.url, cfg.publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function bearerToken(header: string | undefined): string | null {
  const m = header?.match(/^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/);
  return m ? m[1]! : null;
}

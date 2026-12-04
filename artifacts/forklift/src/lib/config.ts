export interface AppConfig {
  supabaseUrl: string;
  publishableKey: string;
}

/** The public address and publishable key. Built-in values first, then the server. Null means "not connected yet". */
export async function loadConfig(): Promise<AppConfig | null> {
  const builtUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const builtKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (builtUrl && builtKey) return { supabaseUrl: builtUrl, publishableKey: builtKey };
  try {
    const res = await fetch("/api/config", { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { connected?: boolean; supabaseUrl?: string; publishableKey?: string };
    return body.connected && body.supabaseUrl && body.publishableKey
      ? { supabaseUrl: body.supabaseUrl, publishableKey: body.publishableKey }
      : null;
  } catch {
    return null;
  }
}

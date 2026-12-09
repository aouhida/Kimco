import { supabase } from "@/lib/supabase";

export interface BullhornCandidate {
  eid: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  bullhorn_status?: string | null;
}

export type CandidateLookupResult =
  | { status: "not_connected" }
  | { status: "found"; candidate: BullhornCandidate }
  | { status: "not_found" }
  | { status: "error"; message: string };

export type CandidateSearchResult =
  | { status: "not_connected" }
  | { status: "ok"; candidates: BullhornCandidate[] }
  | { status: "error"; message: string };

export interface BullhornStatus {
  configured: boolean;
  missingKeys: string[];
  sessionActive: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function lookupCandidate(eid: string): Promise<CandidateLookupResult> {
  try {
    const clean = eid.trim();
    if (!/^\d+$/.test(clean)) return { status: "error", message: "Enter a numeric Bullhorn EID." };
    const r = await fetch(`/api/bullhorn/candidate/${encodeURIComponent(clean)}`, {
      headers: await authHeaders(),
    });
    const body = (await r.json().catch(() => null)) as CandidateLookupResult & { error?: string } | null;
    if (!r.ok) return { status: "error", message: body?.error ?? "Bullhorn lookup failed." };
    return body ?? { status: "error", message: "Bullhorn lookup failed." };
  } catch {
    return { status: "error", message: "Could not reach the server for Bullhorn lookup." };
  }
}

export async function searchCandidates(name: string): Promise<CandidateSearchResult> {
  try {
    const r = await fetch(`/api/bullhorn/search?name=${encodeURIComponent(name.trim())}`, {
      headers: await authHeaders(),
    });
    const body = (await r.json().catch(() => null)) as CandidateSearchResult & { error?: string } | null;
    if (!r.ok) return { status: "error", message: body?.error ?? "Bullhorn search failed." };
    return body ?? { status: "error", message: "Bullhorn search failed." };
  } catch {
    return { status: "error", message: "Could not reach the server for Bullhorn search." };
  }
}

export async function getBullhornStatus(): Promise<BullhornStatus> {
  const r = await fetch("/api/bullhorn/status", { headers: await authHeaders() });
  const body = (await r.json().catch(() => null)) as BullhornStatus & { error?: string } | null;
  if (!r.ok || !body) throw new Error(body?.error ?? "Could not check Bullhorn status.");
  return body;
}

export async function testBullhornConnection(eid?: string): Promise<{ ok: boolean; message?: string; error?: string; candidate?: BullhornCandidate | null }> {
  const r = await fetch("/api/bullhorn/test", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify(eid?.trim() ? { eid: eid.trim() } : {}),
  });
  const body = (await r.json().catch(() => null)) as { ok: boolean; message?: string; error?: string; candidate?: BullhornCandidate | null } | null;
  return body ?? { ok: false, error: "Could not reach the server." };
}

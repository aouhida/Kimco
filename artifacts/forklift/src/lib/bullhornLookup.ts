import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";

export interface BullhornCandidate {
  eid: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  bullhorn_status?: string | null;
  onboarding_status?: string | null;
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

export interface EmployeeContactRow {
  employee_id: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  bullhorn_status: string | null;
  bullhorn_modified_at: string | null;
  custom: Record<string, unknown>;
  synced_at: string;
  sync_note: string | null;
}

export interface ImportCheckIssue {
  eid: number;
  kind: "not_found" | "name_mismatch";
  detail: string;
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
    const r = await fetch(`/api/bullhorn/candidate/${encodeURIComponent(clean)}`, { headers: await authHeaders() });
    const body = (await r.json().catch(() => null)) as CandidateLookupResult & { error?: string } | null;
    if (!r.ok) return { status: "error", message: body?.error ?? "Bullhorn lookup failed." };
    return body ?? { status: "error", message: "Bullhorn lookup failed." };
  } catch {
    return { status: "error", message: "Could not reach the server for Bullhorn lookup." };
  }
}

export async function searchCandidates(name: string): Promise<CandidateSearchResult> {
  try {
    const r = await fetch(`/api/bullhorn/search?name=${encodeURIComponent(name.trim())}`, { headers: await authHeaders() });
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

export async function populateNewEmployeeFromBullhorn(employeeId: string): Promise<{ found: boolean }> {
  try {
    const r = await fetch(`/api/bullhorn/populate-new/${encodeURIComponent(employeeId)}`, {
      method: "POST",
      headers: await authHeaders(),
    });
    if (!r.ok) return { found: false };
    const body = (await r.json().catch(() => null)) as { found?: boolean } | null;
    return { found: Boolean(body?.found) };
  } catch {
    return { found: false };
  }
}

export async function refreshEmployeeFromBullhorn(employeeId: string): Promise<{
  found: boolean; changed?: boolean; message?: string; firstName?: string; lastName?: string; bullhornStatus?: string | null; needsReview?: boolean;
}> {
  const r = await fetch(`/api/bullhorn/refresh/${encodeURIComponent(employeeId)}`, {
    method: "POST",
    headers: await authHeaders(),
  });
  const body = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok) throw new Error((body?.error as string) ?? "Could not refresh from Bullhorn.");
  return body as { found: boolean; changed?: boolean; message?: string; firstName?: string; lastName?: string; bullhornStatus?: string | null; needsReview?: boolean };
}

export async function runBullhornSyncNow(): Promise<{ status?: string; pulled?: number; updated?: number; skipped?: number; failed?: number; error?: string }> {
  const r = await fetch("/api/bullhorn/sync", { method: "POST", headers: await authHeaders() });
  const body = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok) throw new Error((body?.error as string) ?? "Bullhorn sync failed.");
  return body as { status?: string; pulled?: number; updated?: number; skipped?: number; failed?: number; error?: string };
}

export async function checkImportWithBullhorn(rows: { eid: number; firstName: string; lastName: string }[]): Promise<{ connected: boolean; issues: ImportCheckIssue[] }> {
  try {
    const r = await fetch("/api/bullhorn/check-import", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeaders()) },
      body: JSON.stringify({ rows }),
    });
    if (!r.ok) return { connected: false, issues: [] };
    return (await r.json()) as { connected: boolean; issues: ImportCheckIssue[] };
  } catch {
    return { connected: false, issues: [] };
  }
}

export const bullhornDb = {
  employeeContact: async (employeeId: string) => {
    const rows = unwrap<EmployeeContactRow[]>("select employee_contacts",
      await supabase().from("employee_contacts").select("employee_id,email,phone,mobile,bullhorn_status,bullhorn_modified_at,custom,synced_at,sync_note").eq("employee_id", employeeId));
    return rows[0] ?? null;
  },
  dismissReview: async (employeeId: string) => unwrap("dismiss review",
    await supabase().from("employees").update({ needs_review: false, review_reason: null }).eq("id", employeeId)),
};

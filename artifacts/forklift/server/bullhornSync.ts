import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { bullhornGet, bullhornSecretStatus, extractOnboardingStatus } from "./bullhorn.js";
import { logError, logInfo } from "./log.js";
import { publicConfig } from "./supabase.js";

export interface CustomFieldDef {
  field: string;
  label: string;
  show: boolean;
}

export interface ImportCheckRow {
  eid: number;
  firstName: string;
  lastName: string;
}

export interface ImportCheckIssue {
  eid: number;
  kind: "not_found" | "name_mismatch";
  detail: string;
}

const INACTIVE_STATUS_RE = /\b(inactive|terminated|do not use|dnu|archived|dns|not eligible|deceased)\b/i;

/** Pure helper: determines if a Bullhorn candidate status should trigger a staff review flag (R-348). */
export function isInactiveBullhornStatus(status: string | null | undefined): boolean {
  if (!status || !status.trim()) return false;
  return INACTIVE_STATUS_RE.test(status.trim());
}

/** Pure helper: extracts only configured safe custom field keys from a raw Bullhorn candidate record. */
export function extractCustomFields(
  raw: Record<string, unknown>,
  defs: CustomFieldDef[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const d of defs) {
    if (!d.field || !/^[a-zA-Z0-9_]+$/.test(d.field)) continue;
    const val = raw[d.field];
    if (val !== undefined && val !== null && val !== "") {
      out[d.field] = val;
    }
  }
  return out;
}

/** Pure helper: compares import preview rows against fetched Bullhorn candidates (R-349). */
export function compareImportToBullhorn(
  rows: ImportCheckRow[],
  byEid: Map<number, { firstName: string; lastName: string }>
): ImportCheckIssue[] {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const issues: ImportCheckIssue[] = [];
  for (const r of rows) {
    const bh = byEid.get(r.eid);
    if (!bh) {
      issues.push({ eid: r.eid, kind: "not_found", detail: "EID not found in Bullhorn" });
      continue;
    }
    if (norm(r.firstName) !== norm(bh.firstName) || norm(r.lastName) !== norm(bh.lastName)) {
      issues.push({
        eid: r.eid,
        kind: "name_mismatch",
        detail: `Bullhorn name is ${bh.firstName} ${bh.lastName}`,
      });
    }
  }
  return issues;
}

function serviceClient(): SupabaseClient {
  const cfg = publicConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!cfg || !key) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are required for Bullhorn sync.");
  return createClient(cfg.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function buildFieldsParam(customFields: CustomFieldDef[]): string {
  const base = ["id", "firstName", "lastName", "email", "phone", "mobile", "status", "onboardingStatus", "dateLastModified"];
  for (const f of customFields) {
    if (f.field && /^[a-zA-Z0-9_]+$/.test(f.field) && !base.includes(f.field)) {
      base.push(f.field);
    }
  }
  return base.join(",");
}

async function loadSettings(sb: SupabaseClient) {
  const { data } = await sb
    .from("bullhorn_settings")
    .select("enabled,require_match,custom_fields")
    .eq("id", 1)
    .maybeSingle();
  const customFields: CustomFieldDef[] = Array.isArray(data?.custom_fields)
    ? (data.custom_fields as CustomFieldDef[]).filter((x) => x && typeof x.field === "string")
    : [];
  return {
    enabled: data?.enabled !== false,
    requireMatch: data?.require_match === true,
    customFields,
  };
}

/** R-345: Refresh one employee from Bullhorn and record under 'Bullhorn sync' audit attribution. */
export async function refreshOneEmployee(employeeId: string, syncNote = "Individual refresh") {
  if (!bullhornSecretStatus().configured) {
    throw new Error("Bullhorn secrets are not configured on the server.");
  }
  const sb = serviceClient();
  const settings = await loadSettings(sb);
  const { data: emp, error: empErr } = await sb
    .from("employees")
    .select("id,bullhorn_id,first_name,last_name")
    .eq("id", employeeId)
    .maybeSingle();
  if (empErr || !emp) throw new Error("Employee not found.");

  const fields = buildFieldsParam(settings.customFields);
  const res = await bullhornGet(`entity/Candidate/${emp.bullhorn_id}?fields=${encodeURIComponent(fields)}`);
  const body = res.data as { data?: Record<string, unknown> } | null;
  if (res.status === 404 || !body?.data) {
    return { found: false as const, message: `Candidate #${emp.bullhorn_id} was not found in Bullhorn.` };
  }
  if (res.status !== 200) {
    throw new Error(`Bullhorn returned HTTP ${res.status}.`);
  }

  const raw = body.data;
  const statusStr = typeof raw.status === "string" ? raw.status.trim() : null;
  const onboardingStatus = extractOnboardingStatus(raw);
  const needsReview = isInactiveBullhornStatus(statusStr);
  const reviewReason = needsReview ? `Bullhorn status: ${statusStr}` : null;
  const modMs = typeof raw.dateLastModified === "number" ? raw.dateLastModified : null;
  const custom = extractCustomFields(raw, settings.customFields);
  if (onboardingStatus) custom.onboardingStatus = onboardingStatus;

  const { data: changed, error: applyErr } = await sb.rpc("bullhorn_sync_apply", {
    p_employee_id: emp.id,
    p_first_name: typeof raw.firstName === "string" ? raw.firstName : emp.first_name,
    p_last_name: typeof raw.lastName === "string" ? raw.lastName : emp.last_name,
    p_email: typeof raw.email === "string" ? raw.email : null,
    p_phone: typeof raw.phone === "string" ? raw.phone : null,
    p_mobile: typeof raw.mobile === "string" ? raw.mobile : null,
    p_bullhorn_status: statusStr,
    p_bullhorn_modified_at: modMs ? new Date(modMs).toISOString() : null,
    p_custom: custom,
    p_needs_review: needsReview,
    p_review_reason: reviewReason,
    p_sync_note: syncNote,
  });
  if (applyErr) throw new Error(`Could not save Bullhorn refresh: ${applyErr.message}`);

  return {
    found: true as const,
    changed: Boolean(changed),
    firstName: typeof raw.firstName === "string" ? raw.firstName : emp.first_name,
    lastName: typeof raw.lastName === "string" ? raw.lastName : emp.last_name,
    bullhornStatus: statusStr,
    onboardingStatus,
    needsReview,
    reviewReason,
  };
}

/** R-346: Nightly or manual read-only refresh of active employees from Bullhorn. */
export async function runBullhornSync(opts: {
  triggerType: "schedule" | "manual";
  triggeredBy?: string | null;
  dryRun?: boolean;
}) {
  if (!bullhornSecretStatus().configured) {
    return { skipped: true, reason: "Bullhorn secrets are not configured." };
  }
  const sb = serviceClient();
  const settings = await loadSettings(sb);
  if (!settings.enabled && opts.triggerType === "schedule") {
    return { skipped: true, reason: "Bullhorn sync is disabled in bullhorn_settings." };
  }

  const { data: stateRow } = await sb
    .from("sync_state")
    .select("last_good_at")
    .eq("direction", "pull_candidates")
    .maybeSingle();
  const sinceIso = (stateRow?.last_good_at as string | null) ?? null;

  if (opts.dryRun) {
    const { count } = await sb
      .from("employees")
      .select("id", { count: "exact", head: true })
      .eq("status", "active");
    return { skipped: false, dryRun: true, activeEmployees: count ?? 0, since: sinceIso };
  }

  const { data: runRow, error: runErr } = await sb
    .from("sync_runs")
    .insert({
      direction: "pull_candidates",
      trigger_type: opts.triggerType,
      triggered_by: opts.triggeredBy ?? null,
      since: sinceIso,
      status: "running",
    })
    .select("id")
    .single();
  if (runErr || !runRow) {
    throw new Error(runErr?.message ?? "Could not start sync run (another run may already be active).");
  }
  const runId = runRow.id as string;

  let pulled = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  let fatalError: string | null = null;

  try {
    const { data: emps, error: empsErr } = await sb
      .from("employees")
      .select("id,bullhorn_id,first_name,last_name")
      .eq("status", "active")
      .order("bullhorn_id")
      .limit(5000);
    if (empsErr) throw new Error(empsErr.message);

    const fields = buildFieldsParam(settings.customFields);
    const list = emps ?? [];
    const BATCH = 25;

    for (let i = 0; i < list.length; i += BATCH) {
      const chunk = list.slice(i, i + BATCH);
      const ids = chunk.map((e) => e.bullhorn_id).join(",");
      const res = await bullhornGet(`entity/Candidate/${ids}?fields=${encodeURIComponent(fields)}`);
      if (res.status !== 200) {
        for (const emp of chunk) {
          failed++;
          await sb.from("sync_errors").insert({
            run_id: runId,
            record_type: "candidate",
            external_id: String(emp.bullhorn_id),
            message: `Bullhorn batch fetch returned HTTP ${res.status}`,
          });
        }
        continue;
      }

      const rawData = (res.data as { data?: Record<string, unknown> | Record<string, unknown>[] } | null)?.data;
      const arr = Array.isArray(rawData) ? rawData : rawData ? [rawData] : [];
      const byEid = new Map<number, Record<string, unknown>>();
      for (const item of arr) {
        const id = Number(item.id);
        if (Number.isFinite(id) && id > 0) byEid.set(id, item);
      }

      for (const emp of chunk) {
        const raw = byEid.get(Number(emp.bullhorn_id));
        if (!raw) {
          skipped++;
          continue;
        }
        pulled++;
        try {
          const statusStr = typeof raw.status === "string" ? raw.status.trim() : null;
          const onboardingStatus = extractOnboardingStatus(raw);
          const needsReview = isInactiveBullhornStatus(statusStr);
          const reviewReason = needsReview ? `Bullhorn status: ${statusStr}` : null;
          const modMs = typeof raw.dateLastModified === "number" ? raw.dateLastModified : null;
          const custom = extractCustomFields(raw, settings.customFields);
          if (onboardingStatus) custom.onboardingStatus = onboardingStatus;

          const { data: changed, error: applyErr } = await sb.rpc("bullhorn_sync_apply", {
            p_employee_id: emp.id,
            p_first_name: typeof raw.firstName === "string" ? raw.firstName : emp.first_name,
            p_last_name: typeof raw.lastName === "string" ? raw.lastName : emp.last_name,
            p_email: typeof raw.email === "string" ? raw.email : null,
            p_phone: typeof raw.phone === "string" ? raw.phone : null,
            p_mobile: typeof raw.mobile === "string" ? raw.mobile : null,
            p_bullhorn_status: statusStr,
            p_bullhorn_modified_at: modMs ? new Date(modMs).toISOString() : null,
            p_custom: custom,
            p_needs_review: needsReview,
            p_review_reason: reviewReason,
            p_sync_note: opts.triggerType === "manual" ? "Manual sync" : "Nightly sync",
          });
          if (applyErr) throw new Error(applyErr.message);
          if (changed) updated++;
          else skipped++;
        } catch (err) {
          failed++;
          await sb.from("sync_errors").insert({
            run_id: runId,
            record_type: "candidate",
            external_id: String(emp.bullhorn_id),
            message: err instanceof Error ? err.message : "Failed to apply candidate refresh",
          });
        }
      }
    }
  } catch (err) {
    fatalError = err instanceof Error ? err.message : "Sync failed unexpectedly.";
    logError("bullhorn.sync", fatalError);
  }

  const finalStatus = fatalError ? "failed" : failed > 0 ? "partial" : "success";
  const nowIso = new Date().toISOString();
  await sb
    .from("sync_runs")
    .update({ finished_at: nowIso, status: finalStatus, pulled, updated, skipped, failed, error: fatalError })
    .eq("id", runId);

  if (finalStatus === "success" || finalStatus === "partial") {
    await sb.from("sync_state").upsert({
      direction: "pull_candidates",
      last_good_at: nowIso,
      last_run_id: runId,
      updated_at: nowIso,
    });
  }

  logInfo("bullhorn.sync", `run=${runId.slice(0, 8)} status=${finalStatus} pulled=${pulled} updated=${updated} skipped=${skipped} failed=${failed}`);
  return { runId, status: finalStatus, pulled, updated, skipped, failed, error: fatalError };
}

/** R-349: Read-only batch check of roster import preview rows against Bullhorn. */
export async function checkImportBatch(rows: ImportCheckRow[]): Promise<{ connected: boolean; issues: ImportCheckIssue[] }> {
  if (!bullhornSecretStatus().configured) return { connected: false, issues: [] };
  const validRows = rows.filter((r) => Number.isFinite(r.eid) && r.eid > 0).slice(0, 200);
  if (validRows.length === 0) return { connected: true, issues: [] };

  const byEid = new Map<number, { firstName: string; lastName: string }>();
  const BATCH = 25;
  for (let i = 0; i < validRows.length; i += BATCH) {
    const chunk = validRows.slice(i, i + BATCH);
    const ids = [...new Set(chunk.map((r) => r.eid))].join(",");
    const res = await bullhornGet(`entity/Candidate/${ids}?fields=id,firstName,lastName`);
    if (res.status !== 200) continue;
    const rawData = (res.data as { data?: Record<string, unknown> | Record<string, unknown>[] } | null)?.data;
    const arr = Array.isArray(rawData) ? rawData : rawData ? [rawData] : [];
    for (const item of arr) {
      const id = Number(item.id);
      if (Number.isFinite(id) && id > 0) {
        byEid.set(id, {
          firstName: typeof item.firstName === "string" ? item.firstName : "",
          lastName: typeof item.lastName === "string" ? item.lastName : "",
        });
      }
    }
  }
  return { connected: true, issues: compareImportToBullhorn(validRows, byEid) };
}

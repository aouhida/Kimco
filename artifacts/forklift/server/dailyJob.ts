import { createClient } from "@supabase/supabase-js";
import { logError, logInfo } from "./log.js";
import { runBullhornSync } from "./bullhornSync.js";

/**
 * Daily unattended maintenance job (permitted service-role usage #3 of 3):
 * 1. Reports overdue scan-later training records.
 * 2. Purges ONLY explicitly removed files whose retention window (purge_after) has passed.
 * Never deletes business records, tables, or active files.
 */
async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    logError("daily-job", "SUPABASE_URL and SUPABASE_SECRET_KEY are required.");
    process.exit(1);
  }
  const dryRun = process.argv.includes("--dry-run");
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const nowIso = new Date().toISOString();

  // 1. Overdue scan-later records
  const overdue = await sb
    .from("written_tests")
    .select("id, employee_id, test_date, scan_due_at", { count: "exact" })
    .eq("scan_pending", true)
    .lt("scan_due_at", nowIso);
  if (overdue.error) throw overdue.error;
  logInfo("daily-job", `overdue_scans=${overdue.count ?? 0}`);

  // 2. Retention purge of explicitly removed files only
  const due = await sb
    .from("removed_files")
    .select("id, bucket, held_path, purge_after")
    .is("purged_at", null)
    .is("restored_at", null)
    .lte("purge_after", nowIso);
  if (due.error) throw due.error;

  const files = due.data ?? [];
  logInfo("daily-job", `removed_files_due_for_purge=${files.length}${dryRun ? " (dry-run)" : ""}`);

  let purged = 0;
  for (const f of files) {
    if (dryRun) continue;
    const rm = await sb.storage.from(f.bucket).remove([f.held_path]);
    if (rm.error) {
      logError("daily-job", `storage remove failed for ${f.id}: ${rm.error.message}`);
      continue;
    }
    const upd = await sb.from("removed_files").update({ purged_at: new Date().toISOString() }).eq("id", f.id);
    if (upd.error) {
      logError("daily-job", `db update failed for ${f.id}: ${upd.error.message}`);
      continue;
    }
    purged++;
  }
  logInfo("daily-job", `purged=${purged}`);
}

main().catch((err) => {
  logError("daily-job", err);
  process.exit(1);
});

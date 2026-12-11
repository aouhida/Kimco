# Kimco Forklift Certification App — Operating Guide

## 1. Architecture & Stack
- **Frontend:** React, TypeScript, Vite (`artifacts/forklift/src`), Tailwind CSS, TanStack Query, SheetJS (`xlsx`).
- **Server:** Express + TypeScript (`artifacts/forklift/server`), serving the built static bundle and privileged API routes.
- **Database & Auth:** Supabase Postgres (with Row Level Security), Supabase Auth (with Admin TOTP MFA), Supabase Realtime (`appointments`), and private Supabase Storage buckets (`employee-photos`, `training-records`, `app-assets`). No ORM is used.
- **Standalone Project:** Runs against Supabase project `scxpmywzmqbgdficwwji` under your workspace. Does not touch the legacy app or database.

### Key Application Modules (`artifacts/forklift`)
- **Dashboard (`src/pages/DashboardPage.tsx`, `src/dashboard/dashboardLogic.ts`):** Built to `docs/10_Dashboard_Spec_and_Prompt.md` (DASH-01–DASH-82) with KPI summary, Account breakdown, Recert coming up, Waiting on me, Evaluator results, My day, and direct URL filter handoff to Reports.
- **Eval Calendar (`src/pages/CalendarPage.tsx`, `src/components/calendar/*`, `src/calendar/calendarLogic.ts`):** Built to `docs/07_Eval_Calendar_Spec_and_Prompt.md` (CAL-01–CAL-133) with Day/Week/Month views, narrow-screen DayList, MiniMonth, NeedsAnswerList, Realtime + 60s poll, shared `EvalDetails`, shared `ScheduleEvalDialog` with `EquipmentConfigPicker`, and printable `InstructorRosterModal`.
- **Employee Roster & Profile (`src/pages/EmployeesPage.tsx`, `src/components/employees/*`):** Full roster toolbar/table, cross-app `EidLink` deep links, printable employee summary (`printEmployee.ts`), `CertificateModal`, simultaneous multi-account assignments, `HomeLocationSection`, `LocationHistory`, `StatusSection`, Super Admin-only Bullhorn `ContactSection` (contact info, inactive review banner + dismiss, and Refresh from Bullhorn), `EditDetailsForm`, `CertificationsSection`, `EvalsSection`, `RecordsSection` (multi-select `MachinePicker`), `AppointmentsSection`, and `PhotoCropDialog` / `RemovePhotoDialog`.
- **Guided Add Employee (`src/pages/AddEmployeePage.tsx`, `src/components/addEmployee/*`):** Streamlined 3-step wizard (`Details` with live read-only `BullhornLookup` by EID or Name → `Photo` → `Done`) using shared `LocationPicker`, `PhotoCapture`, and 4:5 `PhotoCropper` (`shared/photoCropMath.ts`).
- **Operations & Admin:** `ImportPage` (with Super Admin read-only Bullhorn preview verification), `PhotosPage`, `RecordsPage` (multi-select `MachinePicker`, Admin `RemovedFilesPanel`), `EvalsPage`, `OverridesPage`, `BadgesPage` (4-up US Letter fold print layout), `ReportsPage` (Excel exports including merged-header Driver matrix), `ActivityPage`, `AccountsPage`, `ListsPage`, `UsersPage`, `SettingsPage`, and Super Admin `BullhornPage` (connection test + Run sync now).

---

## 2. Setup, Secrets & Deployment

### Required Secrets (Set in Replit Project Secrets)
| Secret | Scope | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Server + browser via `/api/config` | Public Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Server + browser via `/api/config` | Public anon/publishable key |
| `SUPABASE_SECRET_KEY` | **Server only** | Service-role key for the 3 permitted server jobs below |
| `BULLHORN_AUTH_URL` | **Server only** | Bullhorn OAuth base URL (trailing `/authorize` normalized automatically) |
| `BULLHORN_REST_URL` | **Server only** | Bullhorn REST login base URL (trailing `/login` normalized automatically) |
| `BULLHORN_CLIENT_ID` | **Server only** | Bullhorn OAuth client ID |
| `BULLHORN_CLIENT_SECRET` | **Server only** | Bullhorn OAuth client secret |
| `BULLHORN_USERNAME` | **Server only** | Dedicated read-only Bullhorn API user (requires server outbound IP whitelisting in Bullhorn) |
| `BULLHORN_PASSWORD` | **Server only** | Dedicated read-only Bullhorn API password |

> Never put `SUPABASE_SECRET_KEY` or any `BULLHORN_*` secret in a `VITE_*` variable or browser bundle. The `/api/config` endpoint returns only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.

### Local / Replit Run Commands (from `artifacts/forklift`)
- **Typecheck:** `pnpm typecheck`
- **Unit tests:** `pnpm test` (36 tests: Bullhorn read-only & sync logic, Dashboard logic, Calendar logic, Password rules, Photo crop math)
- **Build:** `pnpm build` (builds Vite frontend to `dist/public` and Express server to `dist/server.mjs`)
- **Start:** `pnpm start` (listens on `PORT`, default `5000`)
- **Daily maintenance job:** `pnpm job:daily` (supports `--dry-run`)

### Publishing
Public deployment is paused until you approve it. When ready, publish from the Replit workspace Deployments tab using `pnpm build` as the build command and `pnpm start` as the run command, with all secrets above configured in Production secrets and the production container outbound IP whitelisted for the Bullhorn API user.

---

## 3. Manual SQL Execution Order
All database scripts are reviewed and run manually in the Supabase SQL Editor for project `scxpmywzmqbgdficwwji`:
1. `database/fl_setup.sql` (base schema, policies, functions, views)
2. `database/R1_small_fixes.sql` (D6 activity log events, D9 dashboard permission defaults)
3. `database/R2_multi_client_structure.sql` (D1/D2 location-ID keys, D10 remove B28/defaults, D11 per-account settings)
4. `database/R3_client_isolation.sql` (D3 client record isolation + simultaneous multi-account assignments)
5. `database/R4_bullhorn.sql` (read-only Bullhorn tables `employee_contacts`, `sync_runs`, `sync_errors`, `sync_state`, `bullhorn_tokens`, `bullhorn_settings`, `employees` review columns, and `bullhorn_sync_apply()` RPC)
6. `database/R5_test_data.sql` (isolated fictional test data, EIDs 99000001+)
7. Permission verification: `database/role_tests.sql` (29 original permission tests + 10 cross-account tests + simultaneous-assignment tests — all passed; R4 RLS verified live: `employee_contacts` blocked for Clients, `bullhorn_tokens` 403 for all browser roles).

---

## 4. Service-Role Key Audit (D5)
The Supabase service-role key (`SUPABASE_SECRET_KEY`) is restricted to **three** server-side purposes only. Every other read and write uses the signed-in user's own JWT so Postgres RLS applies.

| # | Purpose | Location | Caller verification |
| --- | --- | --- | --- |
| 1 | Admin user login creation | `artifacts/forklift/server/adminUsers.ts` | Verifies caller JWT, confirms `admin` role and `aal2` MFA |
| 2 | Daily unattended maintenance | `artifacts/forklift/server/dailyJob.ts` | CLI/cron process only (never exposed over HTTP) |
| 3 | Read-only Bullhorn sync & refresh | `artifacts/forklift/server/bullhornSync.ts` | HTTP routes require caller JWT with Super Admin (`role === "admin"`); nightly run invoked by `server/dailyJob.ts` |

Verified clean:
- `rg -l "SUPABASE_SECRET_KEY" src server` matches only `server/adminUsers.ts`, `server/bullhornSync.ts`, and `server/dailyJob.ts`.
- Built bundle inspection (`dist/public/`) confirms zero secret names or values are present.

---

## 5. Bullhorn Integration (Strictly Read-Only)
All Bullhorn API calls are strictly read-only (`GET` against `entity/Candidate` and `search/Candidate` after OAuth session login). The app never writes to Bullhorn, never edits Bullhorn records, never auto-creates or auto-terminates employees, and never moves employees between locations.

- **Add Employee lookup (deployed):** EID lookup and candidate name search auto-populate First Name and Last Name (contacts stripped for Client logins).
- **Super Admin (`role === "admin"`) only features:**
  1. **Individual Refresh from Bullhorn** on Employee Profile (`POST /api/bullhorn/refresh/:employeeId`) — refreshes name, contacts, status, and stamps `"Bullhorn sync"` in Activity Log.
  2. **Contact Details & Staff Review Flags** on Employee Profile (`ContactSection.tsx`) — displays email, phone, mobile, Bullhorn status, verified timestamp, and amber **Needs review** banner with **Dismiss** when Bullhorn reports an inactive/terminated status.
  3. **Nightly & On-Demand Read-Only Sync** — `server/dailyJob.ts` runs batches of 25 active employees with 429 backoff and logs to `sync_runs` / `sync_errors`; Super Admins can also trigger **Run sync now** (`POST /api/bullhorn/sync`) from **Setup → Bullhorn**.
  4. **Roster Import Verification** (`POST /api/bullhorn/check-import`) — on Import Roster preview, checks EIDs against Bullhorn and flags unmatched EIDs or name mismatches before commit.

---

## 6. Daily Maintenance Job
Run once daily (for example via a Replit Scheduled Deployment or cron):

```bash
cd artifacts/forklift && pnpm job:daily
```

What it does:
1. Counts and logs overdue scan-later records (`written_tests` where `scan_pending = true` and `scan_due_at < now()`).
2. Purges **only** explicitly removed files in `removed_files` where `purged_at IS NULL AND restored_at IS NULL AND purge_after <= now()`. Never deletes business records, tables, or active files.
3. Runs the read-only Bullhorn nightly candidate refresh (`runBullhornSync`) when Bullhorn secrets are configured.
4. Supports `--dry-run` to inspect counts without removing any files or mutating sync state.

---

## 7. Deviations & Owner Decisions
- **Streamlined Add Employee wizard:** Per owner decision, Add Employee uses 3 steps (`Details → Photo → Done`) with Training Record removed and the redundant Location search box removed.
- **Training Records & Schedule Eval pickers:** Training Records use multi-select `MachinePicker` backed by `equipment_types` (`written_tests.config_ids`); Schedule Eval uses `EquipmentConfigPicker` showing all active equipment grouped by type.
- **Bullhorn Admin management UI omitted:** Per owner decision, **Setup → Bullhorn** omits the settings toggles, custom-field editor/metadata checker, sync runs table, and sync errors panel, keeping only Connection Status, Test Lookup/Connection, and **Run sync now**. Refresh, Contacts/Review flags, On-Demand Sync, and Import Verification are restricted to Super Admin (`role === "admin"`).
- **Interactive spot-checks:** Physical badge print-to-PDF margins, Instructor Roster Sheet print output, and phone layout on Certifier screens (`/calendar`, `/evals`, `/inbox`) are ready for interactive review in the main project preview.

---

## 8. Defect Fix-to-Test Mapping (D1–D11)

| Defect | Summary | Where Fixed | Verification / Evidence |
| --- | --- | --- | --- |
| **D1** | Badge cards looked up location by code alone | `database/R2_multi_client_structure.sql` (`badge_cards`, `v_certifications`), `src/pages/BadgesPage.tsx` | Verified in SQL permission/isolation suite and live RPC `badge_cards` returning `FL-99000001-MAE-B18` with `building_id` & `client_code`. |
| **D2** | Other views/functions keyed on location code | `database/R2_multi_client_structure.sql`, `src/calendar/calendarLogic.ts`, `src/dashboard/dashboardLogic.ts`, `src/components/calendar/ScheduleEvalDialog.tsx`, `src/pages/ReportsPage.tsx` | Verified by unit tests (`calendarLogic.test.ts`, `dashboardLogic.test.ts` D2 same-code/different-ID checks) and live REST reads. |
| **D3** | Client login could see another account's records for a shared person | `database/R3_client_isolation.sql` (simultaneous assignments + account-scoped RLS) | All 29 original permission tests, 10 cross-account tests, and simultaneous-assignment tests passed in Supabase; R4 RLS verified live (`employee_contacts` empty for Client). |
| **D4** | Password content rules checked only in browser | `artifacts/forklift/server/account.ts`, `artifacts/forklift/shared/passwordRules.ts` | 7/7 automated unit tests pass (`pnpm test`). |
| **D5** | `perm()` grants full access when nobody is signed in | `server/adminUsers.ts`, `server/bullhornSync.ts`, `server/dailyJob.ts` | Codebase grep and built-bundle secret audit passed; service-role strictly isolated to 3 server files. |
| **D6** | Two activity log events silently dropped | `database/R1_small_fixes.sql` (`log_event` allowlist), `server/index.ts` (`/api/client-log`) | Applied in R1; client logging errors forwarded to server logs. |
| **D7** | 30-day file purge only ran when Admin opens app | `artifacts/forklift/server/dailyJob.ts` (`pnpm job:daily`) | Verified live with `pnpm job:daily --dry-run` against `scxpmywzmqbgdficwwji`. |
| **D8** | Adding a user required two systems | `artifacts/forklift/server/adminUsers.ts`, `src/pages/UsersPage.tsx` | Live-verified: Admin created a real Staff login in one step and the new Staff login signed in. |
| **D9** | Dashboard card permissions not stored in DB | `database/R1_small_fixes.sql`, `src/pages/SettingsPage.tsx`, `src/pages/DashboardPage.tsx` | Applied in R1; Dashboard reads live role permissions and Settings edits `app_settings.role_perms`. |
| **D10** | Account-specific values hard-coded (`B28`, Maersk, state/TZ defaults) | `database/R2_multi_client_structure.sql` (`import_roster` updated), `artifacts/forklift/src/` | Codebase grep confirmed zero `maersk` or `B28` strings in `src/`, `server/`, and `shared/`. |
| **D11** | One certification term and badge statement for all accounts | `database/R2_multi_client_structure.sql` (`clients` override columns + `client_setting()`), `src/pages/AccountsPage.tsx`, `src/pages/SettingsPage.tsx`, `src/pages/BadgesPage.tsx` | Applied in R2; Accounts screen edits per-account overrides and `badge_cards` resolves them per location. |

# Kimco Forklift Certification App — Operating Guide

## 1. Architecture & Stack
- **Frontend:** React, TypeScript, Vite (`artifacts/forklift/src`), Tailwind CSS, TanStack Query, SheetJS (`xlsx`).
- **Server:** Express + TypeScript (`artifacts/forklift/server`), serving the built static bundle and privileged API routes.
- **Database & Auth:** Supabase Postgres (with Row Level Security), Supabase Auth (with Admin TOTP MFA), Supabase Realtime (`appointments`), and private Supabase Storage buckets (`employee-photos`, `training-records`, `app-assets`). No ORM is used.
- **Standalone Project:** Runs against Supabase project `scxpmywzmqbgdficwwji` under your workspace. Does not touch the legacy app or database.

### Key Application Modules (`artifacts/forklift`)
- **Eval Calendar (`src/pages/CalendarPage.tsx`, `src/components/calendar/*`, `src/calendar/calendarLogic.ts`):** Built to `docs/07_Eval_Calendar_Spec_and_Prompt.md` (CAL-01–CAL-133) with Day/Week/Month views, narrow-screen DayList, MiniMonth, NeedsAnswerList, Realtime + 60s poll, shared `EvalDetails` reading pane (reused in `InboxPage`), and shared `ScheduleEvalDialog` (reused in `EmployeesPage` and `ReportsPage`).
- **Employee Roster & Profile (`src/pages/EmployeesPage.tsx`, `src/components/employees/*`):** Full roster toolbar/table, cross-app `EidLink` deep links, printable employee summary (`printEmployee.ts`), `CertificateModal`, simultaneous multi-account assignments, `HomeLocationSection`, `LocationHistory`, `StatusSection`, `ContactSection`, `EditDetailsForm`, `CertificationsSection`, `EvalsSection`, `RecordsSection`, `AppointmentsSection`, and `PhotoCropDialog` / `RemovePhotoDialog`.
- **Guided Add Employee (`src/pages/AddEmployeePage.tsx`, `src/components/addEmployee/*`):** Multi-step wizard (`StepBar`, `DetailsStep` with `BullhornLookup` slot in `src/lib/bullhornLookup.ts`, `PhotoStep`, `TrainingRecordStep`, `DoneStep`) using shared `LocationPicker`, `PhotoCapture`, and 4:5 `PhotoCropper` (`shared/photoCropMath.ts`).
- **Operations & Admin:** `ImportPage`, `PhotosPage`, `RecordsPage` (with Admin `RemovedFilesPanel`), `EvalsPage`, `OverridesPage`, `BadgesPage` (4-up US Letter fold print layout), `DashboardPage`, `ReportsPage` (Excel exports including merged-header Driver matrix), `ActivityPage`, `AccountsPage`, `ListsPage`, `UsersPage`, `SettingsPage`, and `BullhornPage`.

---

## 2. Setup, Secrets & Deployment

### Required Secrets (Set in Replit Project Secrets)
| Secret | Scope | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Server + browser via `/api/config` | Public Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Server + browser via `/api/config` | Public anon/publishable key |
| `SUPABASE_SECRET_KEY` | **Server only** | Service-role key for the 3 permitted server jobs below |

> Never put `SUPABASE_SECRET_KEY` in any `VITE_*` variable or browser bundle. The `/api/config` endpoint returns only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.

### Local / Replit Run Commands (from `artifacts/forklift`)
- **Typecheck:** `pnpm typecheck`
- **Unit tests:** `pnpm test` (22 tests: 7 password-rule tests, 9 calendar-logic tests, 6 photo-crop math tests)
- **Build:** `pnpm build` (builds Vite frontend to `dist/public` and Express server to `dist/server.mjs`)
- **Start:** `pnpm start` (listens on `PORT`, default `5000`)
- **Daily maintenance job:** `pnpm job:daily` (supports `--dry-run`)

### Publishing
Public deployment is paused until you approve it. When ready, publish from the Replit workspace Deployments tab using `pnpm build` as the build command and `pnpm start` as the run command, with the three secrets above configured in Production secrets.

---

## 3. Manual SQL Execution Order
All database scripts are reviewed and run manually in the Supabase SQL Editor for project `scxpmywzmqbgdficwwji`:
1. `database/fl_setup.sql` (base schema, policies, functions, views)
2. `database/R1_small_fixes.sql` (D6 activity log events, D9 dashboard permission defaults)
3. `database/R2_multi_client_structure.sql` (D1/D2 location-ID keys, D10 remove B28/defaults, D11 per-account settings)
4. `database/R3_client_isolation.sql` (D3 client record isolation + simultaneous multi-account assignments)
5. `database/R5_test_data.sql` (isolated fictional test data, EIDs 99000001+)
6. Permission verification: `database/role_tests.sql` (29 original permission tests + 10 cross-account tests + simultaneous-assignment tests — all passed)
7. **Deferred:** Script `R4` (Bullhorn sync tables) is held until you are ready to enable Bullhorn integration.

---

## 4. Service-Role Key Audit (D5)
The Supabase service-role key (`SUPABASE_SECRET_KEY`) is restricted to **three** server-side purposes only. Every other read and write uses the signed-in user's own JWT so Postgres RLS applies.

| # | Purpose | Location | Caller verification |
| --- | --- | --- | --- |
| 1 | Admin user login creation | `artifacts/forklift/server/adminUsers.ts` | Verifies caller JWT, confirms `admin` role and `aal2` MFA |
| 2 | Daily unattended maintenance | `artifacts/forklift/server/dailyJob.ts` | CLI/cron process only (never exposed over HTTP) |
| 3 | Read-only Bullhorn sync | *(On hold per owner request; UI slot in `src/lib/bullhornLookup.ts` returns `not_connected`)* | Will run server-side only when enabled |

Verified clean:
- `grep` across `src/` and `shared/` finds zero references to `SUPABASE_SECRET_KEY` or service-role keys.
- Built bundle inspection (`dist/public/`) confirms the secret value and name are absent.

---

## 5. Daily Maintenance Job
Run once daily (for example via a Replit Scheduled Deployment or cron):

```bash
cd artifacts/forklift && pnpm job:daily
```

What it does:
1. Counts and logs overdue scan-later records (`written_tests` where `scan_pending = true` and `scan_due_at < now()`).
2. Purges **only** explicitly removed files in `removed_files` where `purged_at IS NULL AND restored_at IS NULL AND purge_after <= now()`. It removes the held storage object and stamps `purged_at`. It never deletes business records, tables, or active files.
3. Supports `--dry-run` to inspect counts without removing any files.

---

## 6. Deviations & Items On Hold
- **Bullhorn integration (on hold):** Per your instruction, Script R4, Bullhorn credentials, custom-field verification, and production Bullhorn reads are paused until core testing is finished. `/setup/bullhorn` displays a holding status, and `src/lib/bullhornLookup.ts` cleanly returns `not_connected` so Add Employee works in manual mode without layout changes.
- **Admin UI live browser verification:** Admin-only actions (`review_override`, `file_removed`, `RemovedFilesPanel` restore/purge, `SettingsPage`, `ListsPage`) require an `aal2` MFA session and should be spot-checked in your signed-in Admin browser session.
- **Physical badge print-to-PDF check:** The 4-up US Letter fold layout (`BadgesPage.tsx`, `src/index.css`) is built and verified against live `badge_cards` data (`FL-99000001-MAE-B18`), and should be print-tested to PDF in your browser to confirm printer margins.
- **Phone layout check:** All pages use responsive grids and 44px tap targets; confirm Certifier screens (`/calendar`, `/evals`, `/inbox`) on a phone in your run.

---

## 7. Defect Fix-to-Test Mapping (D1–D11)

| Defect | Summary | Where Fixed | Verification / Evidence |
| --- | --- | --- | --- |
| **D1** | Badge cards looked up location by code alone | `database/R2_multi_client_structure.sql` (`badge_cards`, `v_certifications`), `src/pages/BadgesPage.tsx` | Verified in SQL permission/isolation suite and live RPC `badge_cards` returning `FL-99000001-MAE-B18` with `building_id` & `client_code`. |
| **D2** | Other views/functions keyed on location code | `database/R2_multi_client_structure.sql` (`appointment_conflicts`, `v_certifications`, `v_person_status`), `src/calendar/calendarLogic.ts`, `src/components/calendar/ScheduleEvalDialog.tsx`, `src/pages/ReportsPage.tsx` | Verified by unit tests (`calendarLogic.test.ts` D2 same-code/different-ID conflict check) and live REST reads. |
| **D3** | Client login could see another account's records for a shared person | `database/R3_client_isolation.sql` (simultaneous assignments + account-scoped RLS on certs, evals, records, badges, files) | All 29 original permission tests, 10 cross-account tests, and simultaneous-assignment tests passed in Supabase; live REST checks confirmed Lara (Client) sees only Northwind data and 0 rows in `v_appointments`. |
| **D4** | Password content rules checked only in browser | `artifacts/forklift/server/account.ts`, `artifacts/forklift/shared/passwordRules.ts` | 7/7 automated unit tests pass (`pnpm test`) covering length, character classes, name, email, account name, and common words. |
| **D5** | `perm()` grants full access when nobody is signed in | `server/adminUsers.ts`, `server/dailyJob.ts` (service-role restricted to authorized server paths; all user calls use caller JWT) | Codebase grep and built-bundle secret audit passed; `sam.northwind` refused on `save_evals`. |
| **D6** | Two activity log events silently dropped | `database/R1_small_fixes.sql` (`log_event` allowlist), `server/index.ts` (`/api/client-log`) | Applied in R1; client logging errors are forwarded to server logs instead of swallowed. |
| **D7** | 30-day file purge only ran when Admin opens app | `artifacts/forklift/server/dailyJob.ts` (`pnpm job:daily`) | Verified live with `pnpm job:daily --dry-run` against `scxpmywzmqbgdficwwji`. |
| **D8** | Adding a user required two systems | `artifacts/forklift/server/adminUsers.ts`, `src/pages/UsersPage.tsx` | Live-verified: Admin created a real Staff login in one step and the new Staff login signed in successfully. |
| **D9** | Dashboard card permissions not stored in DB | `database/R1_small_fixes.sql` (seeded defaults), `src/pages/SettingsPage.tsx`, `src/pages/DashboardPage.tsx` | Applied in R1; Dashboard reads live role permissions and Settings edits `app_settings.role_perms`. |
| **D10** | Account-specific values hard-coded (`B28`, Maersk, state/TZ defaults) | `database/R2_multi_client_structure.sql` (`import_roster` updated), `artifacts/forklift/src/` | Codebase grep confirmed zero `maersk` or `B28` strings in `src/`, `server/`, and `shared/`. |
| **D11** | One certification term and badge statement for all accounts | `database/R2_multi_client_structure.sql` (`clients` override columns + `client_setting()`), `src/pages/AccountsPage.tsx`, `src/pages/SettingsPage.tsx`, `src/pages/BadgesPage.tsx` | Applied in R2; Accounts screen edits per-account overrides and `badge_cards` resolves them per location. |

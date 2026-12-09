# Kimco Forklift Certification App

Standalone multi-account forklift certification, scheduling, badge printing, and compliance tracking application backed by Supabase Auth, Postgres RLS, Realtime, and private Storage.

## Run & Operate (from `artifacts/forklift`)

- `pnpm typecheck` — TypeScript check
- `pnpm test` — Unit tests (`passwordRules`, `calendarLogic`, `photoCropMath` — 22 tests)
- `pnpm build` — Build Vite frontend (`dist/public`) and Express server (`dist/server.mjs`)
- `pnpm start` — Run production server (port `PORT`, default 5000)
- `pnpm job:daily` — Daily maintenance job (overdue scan report + retention purge of removed files; supports `--dry-run`)

Required secrets: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (server only).

## Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, TanStack Query, SheetJS (`xlsx`)
- **Server:** Express + TypeScript (`artifacts/forklift/server/`)
- **Database:** Supabase Postgres with Row Level Security (no ORM), Auth + Admin TOTP MFA, Realtime, private Storage buckets (`employee-photos`, `training-records`, `app-assets`)

## Where things live

- `artifacts/forklift/src/pages/` — Top-level pages (`DashboardPage`, `EmployeesPage`, `AddEmployeePage`, `ImportPage`, `PhotosPage`, `RecordsPage`, `SchedulePage`, `CalendarPage`, `InboxPage`, `EvalsPage`, `OverridesPage`, `BadgesPage`, `ReportsPage`, `ActivityPage`, `AccountsPage`, `ListsPage`, `UsersPage`, `SettingsPage`, `BullhornPage`)
- `artifacts/forklift/src/components/calendar/` — Eval Calendar (`CalendarToolbar`, `CalendarLegend`, `TimeGrid`, `DayList`, `MonthGrid`, `EvalBlock`, `MiniMonth`, `NeedsAnswerList`, `RecertTag`, shared `EvalDetails`, shared `ScheduleEvalDialog`)
- `artifacts/forklift/src/components/employees/` — Employee profile & roster (`EmployeeProfile`, `RosterToolbar`, `RosterTable`, `ProfileHeader`, `ProfileActions`, `CertificateModal`, `PhotoCropDialog`, `RemovePhotoDialog`, `printEmployee.ts`, `EidLink`)
- `artifacts/forklift/src/components/addEmployee/` — Guided Add Employee wizard (`StepBar`, `DetailsStep`, `BullhornLookup`, `PhotoStep`, `TrainingRecordStep`, `DoneStep`)
- `artifacts/forklift/src/components/shared/` — Shared `PhotoCropper`, `PhotoCapture`, `LocationPicker`
- `artifacts/forklift/shared/` — Shared pure modules (`passwordRules.ts`, `photoCropMath.ts`)
- `artifacts/forklift/server/` — Express server (`index.ts`, `security.ts`, `account.ts`, `adminUsers.ts`, `dailyJob.ts`)
- `database/` — Reviewed manual SQL scripts (`fl_setup.sql`, `R1`–`R3`, `R5`, `role_tests.sql`)
- `docs/` — Requirements, data model, calendar spec (`07_Eval_Calendar_Spec_and_Prompt.md`), defect list (`06_Known_Defects_and_Fixes.md`), and `OPERATING_GUIDE.md`

## Architecture decisions

- **Location IDs everywhere:** Compare and key locations strictly by `building_id`, never by display code (`D1`/`D2`).
- **Simultaneous multi-account assignments:** Clients see actively assigned employees and only their own account's records, badges, and files (`D3`).
- **Service-role key isolation:** `SUPABASE_SECRET_KEY` is restricted to `server/adminUsers.ts` (Admin MFA user creation), `server/dailyJob.ts` (unattended maintenance), and future Bullhorn sync (`D5`). All browser traffic uses caller JWTs.
- **Bullhorn on hold:** `src/lib/bullhornLookup.ts` returns `not_connected` and `/setup/bullhorn` shows a holding status until core testing is complete and Bullhorn credentials/metadata are approved.

# Kimco Forklift Certification App

Standalone multi-account forklift certification, scheduling, badge printing, compliance tracking, and read-only Bullhorn integration backed by Supabase Auth, Postgres RLS, Realtime, and private Storage.

## Run & Operate (from `artifacts/forklift`)

- `pnpm typecheck` — TypeScript check
- `pnpm test` — Unit tests (`accountsLogic`, `bullhorn`, `calendarLogic`, `dashboardLogic`, `docRulesLogic`, `equipmentLogic`, `passwordRules`, `photoCropMath`, `recordsLogic` — 59 tests)
- `pnpm build` — Build Vite frontend (`dist/public`) and Express server (`dist/server.mjs`)
- `pnpm start` — Run production server (port `PORT`, default 5000)
- `pnpm job:daily` — Daily maintenance job (overdue scan report + retention purge of removed files + read-only Bullhorn nightly sync; supports `--dry-run`)

Required secrets: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (server only), plus `BULLHORN_AUTH_URL`, `BULLHORN_REST_URL`, `BULLHORN_CLIENT_ID`, `BULLHORN_CLIENT_SECRET`, `BULLHORN_USERNAME`, `BULLHORN_PASSWORD` (server only).

## Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, TanStack Query, SheetJS (`xlsx`), Tabler Icons
- **Server:** Express + TypeScript (`artifacts/forklift/server/`)
- **Database:** Supabase Postgres with Row Level Security (no ORM), Auth + Admin TOTP MFA, Realtime, private Storage buckets (`employee-photos`, `training-records`, `app-assets`)

## Where things live

- `artifacts/forklift/src/pages/` — Top-level pages (`DashboardPage`, `EmployeesPage`, `AddEmployeePage`, `ImportPage`, `PhotosPage`, `RecordsPage`, `SchedulePage`, `CalendarPage`, `InboxPage`, `EvalsPage`, `OverridesPage`, `BadgesPage`, `ReportsPage`, `ActivityPage`, `AccountsPage`, `EquipmentListsPage`, `EquipmentCombosPage`, `EquipmentByLocationPage`, `CertifiersPage`, `DocumentationTypesPage`, `CertificationTypesPage`, `ReasonListsPage`, `ListsPage` [Agencies], `UsersPage`, `SettingsPage`, `BullhornPage`)
- `artifacts/forklift/src/components/setup/` — Accounts & Locations components (`AccountDetailPanel` slide-over drawer, `LocationRowForm` with contextual prefill and move-impact preview). `AccountsPage` also supports grouped 6-column / flat 9-column views, KPI strip, Excel export/import, and drag-and-drop reorganization (branches → divisions, groups → branches, locations → groups)
- `artifacts/forklift/src/setup/` — Pure setup logic (`accountsLogic.ts`, `docRulesLogic.ts`)
- `artifacts/forklift/src/components/records/` & `src/records/` — Redesigned Training Records (`EmployeePicker`, `RequiredTestChips`, `FileCapture`, `RecordForm`, `RecordList`, `BulkUpload`, `AllRecordsTable`, `recordsLogic.ts`)
- `artifacts/forklift/src/components/equipment/` & `src/equipment/` — Redesigned Equipment setup (`ListEditor`, `equipmentLogic.ts`)
- `artifacts/forklift/src/components/calendar/` — Eval Calendar (`CalendarToolbar`, `CalendarLegend`, `TimeGrid`, `DayList`, `MonthGrid`, `EvalBlock`, `MiniMonth`, `NeedsAnswerList`, `RecertTag`, `InstructorRosterModal`, `EquipmentConfigPicker`, shared `EvalDetails`, shared `ScheduleEvalDialog`)
- `artifacts/forklift/src/components/employees/` — Employee profile & roster (`EmployeeProfile`, `RosterToolbar`, `RosterTable`, `ProfileHeader`, `ProfileActions`, `ContactSection` [Super Admin Bullhorn], `RecordsSection`, `CertificateModal`, `PhotoCropDialog`, `RemovePhotoDialog`, `printEmployee.ts`, `EidLink`)
- `artifacts/forklift/src/components/addEmployee/` — 3-step Add Employee wizard (`StepBar`, `DetailsStep`, `BullhornLookup`, `PhotoStep`, `DoneStep`)
- `artifacts/forklift/src/components/shared/` — Shared `PhotoCropper`, `PhotoCapture`, `LocationPicker`, `MachinePicker`
- `artifacts/forklift/shared/` — Shared pure modules (`passwordRules.ts`, `photoCropMath.ts`)
- `artifacts/forklift/server/` — Express server (`index.ts`, `security.ts`, `account.ts`, `adminUsers.ts`, `bullhorn.ts`, `bullhornSync.ts`, `dailyJob.ts`)
- `database/` — Reviewed manual SQL scripts (`fl_setup.sql`, `R1`–`R8`, `role_tests.sql`)
- `docs/` — Requirements, data model, specs (`07`, `10`–`14`), defect list (`06_Known_Defects_and_Fixes.md` including D15–D16), and `OPERATING_GUIDE.md`

## Architecture decisions

- **Location IDs everywhere:** Compare and key locations strictly by `building_id`, never by display code (`D1`/`D2`).
- **Simultaneous multi-account assignments:** Clients see actively assigned employees and only their own account's records, badges, and files (`D3`).
- **Unified document rules:** `doc_rules` + `docRule(type, location)` in `src/setup/docRulesLogic.ts` is the single source of truth across Training Records, Employee Profile, Add Employee, and Setup (location override → account rule → optional).
- **Super Admin isolation (`R6`):** `app_users.is_super_admin` protects Super Admin accounts from regular Admin edits/resets and restricts Bullhorn sync/lookup/refresh tools strictly to Super Admins.
- **Service-role key isolation:** `SUPABASE_SECRET_KEY` is restricted to `server/adminUsers.ts` (Admin MFA user creation), `server/dailyJob.ts` (unattended maintenance), and `server/bullhornSync.ts` (read-only Bullhorn sync/refresh) (`D5`). All browser traffic uses caller JWTs.
- **Strictly read-only Bullhorn integration:** All Bullhorn REST calls are `GET`-only. Individual Refresh, Contact/Review flags, Onboarding status, On-Demand Sync (`Setup → Bullhorn`), and Roster Import Verification are restricted to Super Admins.

# Replit Build Prompts

Version 1.3. Stack decided: **Replit front end and server, new Kimco-owned Supabase project for the database, sign-in, files and live updates.**

How to use this file:

1. Download the current repo from GitHub (`jcarrion1/kimco-fl-cert`, main). It must include database scripts through `46`. The zip this package was first written from stops at `44`. Then do the setup in `05_Setup_and_Environment.md` (new Supabase project, run every original script, load test data).
2. Create a new Repl in the Kimco Team Workspace.
3. Upload this package into a `docs/` folder. Upload the original repo's `database/` and `testdata/` folders unchanged.
4. Paste **Prompt 0** into Replit Agent. Review the result before moving on.
5. Paste Prompts 1 to 10 one at a time. After each one, run the matching checks in `04_Acceptance_Tests.md`.

Build in phases. The app has about 30 screens and 80 database functions. One giant prompt will produce a shallow copy that misses the rules.

`06_Known_Defects_and_Fixes.md` lists 14 defects and gaps in the current app, numbered D1 to D14. The prompts below say which ones each phase must fix. The rebuild is not a copy: it must not carry these over.

Three things are different from the current app, and the prompts are built around them:

- **Many clients.** Prompt 1 changes the database for this before any screen is built, so no screen is built on Maersk-only assumptions.
- **Fresh layout.** The agent designs new screens. It must keep every rule and function.
- **Bullhorn.** Prompt 9 adds a read-only pull of candidate information.

---

## Prompt 0: Foundation

```
You are rebuilding an existing internal web app called "Forklift Certification and Badge App" for Kimco Staffing, a staffing company. A working version exists. Rebuild it with the same rules and functions, a fresh layout, support for many client companies, and a read-only Bullhorn connection.

Read these files first, in this order, before writing any code:
1. docs/01_Requirements.md  (what the app does; requirement IDs like R-060; sections 9 and 10 are new)
2. docs/02_Data_Model_and_API.md  (tables, access rules, server functions; section 9 lists database changes to write)
3. docs/06_Known_Defects_and_Fixes.md  (defects D1 to D14 in the current app; each phase must fix the ones assigned to it)
4. docs/05_Setup_and_Environment.md  (environment, secrets, build order)
5. database/fl_setup.sql and every numbered script after it, 34_*.sql through 46_*.sql  (the real database as it is today; source of truth)
6. app/app.js and app/index.html from the current repo, for reference only. Read them to confirm a rule or a screen's behavior. Do not copy their structure or layout.

STACK
- Front end: React + TypeScript + Vite, React Router, TanStack Query, Tailwind CSS.
- Backend: an existing Supabase project (Postgres, Auth, Storage, Realtime) that already has the schema loaded. Use @supabase/supabase-js. Do not use an ORM. Do not auto-generate or auto-run migrations.
- Server: a small Express (TypeScript) server that serves the built front end, sets security headers, and exposes /api/health. Later phases add admin endpoints, the Bullhorn connection and a daily job.
- Excel: SheetJS (xlsx) from npm. No CDN scripts, fonts or icons. Bundle everything. Icons: Tabler via npm. Font: Inter via fontsource.

HARD RULES (every phase)
1. Security is enforced by the database. Never rely on hiding a button. Every write goes through Postgres functions (RPC) or tables protected by row-level security.
2. The browser only ever gets SUPABASE_URL and the publishable key. The service role key and all Bullhorn credentials are used only inside the Express server and are never sent to the browser or logged. The service role key bypasses every permission check in this database (defect D5), so it is allowed in exactly three places: creating a login (Prompt 2), the Bullhorn sync (Prompt 9) and the daily job (Prompt 10). Each of those first verifies the caller's own Supabase session and role. Every other server request uses the caller's own session so the database rules apply.
3. Never delete business data. Employees are terminated, certifications voided, evals corrected, list items turned off. No delete buttons, no delete calls.
4. The Employee ID (EID, column employees.bullhorn_id) can never be edited after creation.
5. Database changes: you do not run SQL against the database. When a change is needed, write a new file under database/ named R1_, R2_ and so on (the R prefix keeps the rebuild's scripts apart from the original numbered ones), safe to run more than once, with a plain-words comment block at the top saying what it changes and what it does not. Never drop a table or column and never delete rows. I review and run each script by hand, then tell you to continue. Only write the scripts described in section 9 of docs/02_Data_Model_and_API.md unless I approve another.
6. Nothing in code, seed data, labels or messages may name a specific client, state, building or time zone. Those come from the database.
7. Test data only: fictional people with EIDs 99000001 and up. Never invent realistic personal data.
8. Screen terms: Division, Branch, Account (table clients), Group (table campuses), Location (table buildings), Certifier (role stored as evaluator). See section 2A of docs/01_Requirements.md.
9. Plain wording on every screen. Short sentences. No jargon.
10. A location is identified by its ID everywhere: comparisons, keys, filters, joins, URLs. Location codes repeat across groups (defects D1, D2). Show the code to people, with the group beside it whenever the user can see more than one group that uses that code.
11. Do not build on the leftovers listed under D14.
12. Never swallow an error silently. Show the user a plain message and write the detail to the server log (D6).

WHAT TO BUILD IN THIS PHASE
A. Project skeleton. Environment variables from Replit Secrets: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (exposed to the browser as VITE_ variables), SUPABASE_SERVICE_ROLE_KEY (server only). If the two public values are missing, show a clear "App is not connected yet" page.
B. Express security headers on every response (R-210): Content-Security-Policy allowing only self plus the Supabase host for connect-src (https and wss) and img-src (plus data: and blob:), no inline scripts, object-src none, frame-ancestors none; Strict-Transport-Security; X-Frame-Options DENY; X-Content-Type-Options nosniff; Referrer-Policy strict-origin-when-cross-origin; Permissions-Policy camera=(self), microphone=(), geolocation=(); X-Robots-Tag noindex, nofollow. robots.txt disallowing everything.
C. Sign-in flow, R-020 to R-031:
   - Email + password sign-in.
   - Load the user's row from app_users. No row or inactive: sign out with a clear message.
   - Admin: require a verified TOTP factor (Supabase MFA). Enroll with QR code on first use, then challenge and verify on every sign-in. No data loads until the session is aal2.
   - Call rpc password_status. If must_change or expired, force the set-password screen first.
   - Set-password screen with the live rule checklist in R-024. The rules must also be enforced on the server (defect D4): the screen posts the new password to POST /api/account/password with the user's session; the server checks every rule in R-024 (length, character types, no name, no email name, no company or account name from the clients table, no common words), calls rpc password_reuse_ok as that user, and only then changes the password and calls rpc password_changed, all with a Supabase client created from the caller's own access token. Do not use the service role key here. The app's own screens never call supabase.auth.updateUser for a password directly. Length and character types are also enforced by the Supabase password policy, which I set in the dashboard.
   - Forgot password and the recovery link landing screen.
   - Change password dialog for signed-in users.
   - Idle sign-out after 30 minutes with a 1-minute warning, shared across tabs.
   - Log events with rpc log_event.
D. App shell, R-050 to R-055, with a fresh layout of your own design: navigation grouped by job (Overview, Roster, Certification, Setup, Program), page title and breadcrumb, user name and role, inbox bell placeholder, change password, sign out. A client picker slot in the top bar (built in Prompt 2). Responsive.
E. Permissions layer: load app_settings (single row id = 1) and expose can(key) returning 0, 1 or 2 from role_perms for the user's role. Admin is always 2. For keys missing from the saved grid, use the defaults in section 5.1 of docs/01_Requirements.md. Build navigation from a route table where each route has a permission check. Routes the user cannot use are not shown and not reachable.
F. Typed data layer: TypeScript types generated from the database, and one small module per area (employees, records, evals, appointments, badges, reports, admin) wrapping the table reads and RPC calls in docs/02_Data_Model_and_API.md. Translate database errors to plain messages (duplicate, in use, no access).
G. Placeholder pages for every navigation item.

Do not build feature screens yet. Stop when A to G work. Give me a short list of what you built and anything you were unsure about.

DESIGN
You have freedom on layout. Aim for a modern, calm, businesslike product a warehouse supervisor can use without training. Keep Kimco navy (#1d3d6e) as the primary color. Clear status colors (green ok, amber warning, red problem, gray off) always paired with a text label. Certifier screens are used on a phone or tablet on a warehouse floor: large tap targets, few steps, readable in bright light. Meet WCAG AA contrast. Do not copy the old app's layout.
```

## Prompt 1: Database changes for many clients

```
Write the database scripts described in section 9 of docs/02_Data_Model_and_API.md, one file each, in this order: R1 (small fixes), R2 (multi-client structure), R3 (client isolation), R5 (test data for a second account). Leave R4 (Bullhorn) for a later phase.

Requirements they implement: R-300 to R-327 and R-011 in docs/01_Requirements.md.

Defects these scripts must fix (docs/06_Known_Defects_and_Fixes.md):
- R1: D6 (add the two missing log event names), D9 (seed the dashboard card permissions).
- R2: D1 (badge_cards groups and joins by location ID; card number unique across accounts), D2 (appointment_conflicts, v_certifications, v_person_status and anything else that compares or keys on a location code: add and use the location ID), D10 (remove the B28 rule from import_roster; no account, state or time zone in defaults), D11 (per-account term and badge settings).
- R3: D3 (Client logins limited to their own account's locations on certifications, evals, training records, badges, badge cards, report views and document files).

The database already has divisions, branches, access by level (user_access) and delete-when-unused for setup rows. Section 10 of docs/02_Data_Model_and_API.md lists what was seen. Start from what the current scripts actually do. Do not redo work that is already done, and tell me where section 9 of that file is out of date.

Before writing R2 and R3, search every function, view, trigger and policy in database/ for: lookups of a building or campus by code or name, use of app_settings values that become per-client, use of CURRENT_DATE or the America/Los_Angeles setting, and read policies on employee-linked tables. List what you found in a short report, then write the scripts. I expect the list to include at least badge_cards, import_roster, appointment_conflicts, v_certifications, v_person_status, tg_eval_issue_cert, override_eval, save_appointment, reschedule_group, respond_appointment, respond_group_some, save_evals, correct_eval and record_paper_test.

Rules for these scripts:
- Safe to run more than once. No dropped tables or columns. No deleted rows.
- Existing data must keep working: the current client keeps its campuses, buildings, codes, badge text and 3-year term with no manual fix-up. Backfill new required columns.
- Keep row-level security on for every table. Keep the anonymous role at no access. Re-apply the grants pattern used in fl_setup.sql for any new function (revoke from public, grant execute to authenticated only when the browser calls it).
- Keep the existing 29 permission tests in database/role_tests.sql passing with their current expected numbers.
- Add new permission tests to database/role_tests.sql for the cases in Part 3 of docs/04_Acceptance_Tests.md, in the same style (set the JWT claims, run one statement, roll back).

Stop after writing the scripts and the report. I will review and run them, then run the tests, before you build any screens.
```

## Prompt 2: Setup screens and client onboarding

```
Build the Admin setup area, R-180 to R-188 and R-320 to R-327.

1. One reusable list editor: add, inline edit with save, on/off toggle, search, "show turned off", count. No delete.
2. Accounts and locations page, R-360 to R-364: one row per location with division, branch, account, group and address; collapsible sections with subtotals; add row that finds or creates each level; rename at every level; delete only where rpc setup_usage says nothing uses the row (rpc admin_delete_setup), otherwise turn off; Excel export and import with a preview before anything saves. Add the time zone to the group.
   Use the list editor for: Equipment types, Brands, Attachments, Power trains, Agencies, Evaluators (shown as Certifiers; name, optional campus, linked login), Certification types, Documentation types, Reason lists.
3. Account detail page: code, on/off, per-client overrides (certification term, alert days, badge title, authorization statement, logo, max lines per card, written test upload rule, allow overrides). Show the Kimco default next to each override, with "use default".
4. Add account wizard (R-323).
5. Equipment combos, Equipment by location (R-368: copy from another location, Excel export and import), and location gate rules (R-104).
6. Users and access (R-187, R-365, R-366, R-370; fixes defect D8, no trip to the Supabase dashboard): list, add, edit with rpc admin_save_user_access (arguments: email, full name, role, active, all accounts flag, access list of {level, id}, client id; levels are division, branch, customer, campus, location); access picked from a tree of division, branch, group and location, plus whole accounts and "all accounts"; a live count of the locations the picks cover; Send reset link and Require new password. Add one server endpoint POST /api/admin/users that creates the login in Supabase Auth with the service role key and a temporary password, then saves the app user. The endpoint must verify that the caller's Supabase session belongs to an active admin at aal2 before doing anything, and must do nothing else.
7. Settings (R-188): Kimco-wide defaults, password rules, and the roles and permissions grid from section 5.1.
8. The picker in the top bar (R-320, R-367): account, branch, group, location. Hidden when the user can only see one account. Remembered per user. Every list built from now on respects it.
```

## Prompt 3: Roster

```
Build Employees (R-060 to R-066), Add employee (R-070 to R-072), Import roster (R-080 to R-083, R-322), Upload photos (R-090, R-091).

- Load employees in pages of 1,000.
- The employee profile is the hub of the app. Build it as its own component with sections that show or hide by permission, and clear slots for the appointment, eval, badge and Bullhorn actions that come later.
- Move building = insert into transfers. Terminate and rehire = update employees.status. The database does the rest.
- Import: pick the client first, parse the file in the browser with SheetJS, call rpc import_roster with commit false for the preview, then true to save. Show each row's action and message as returned.
- Photos: resize in the browser, upload to employee-photos at {EID}/..., then rpc set_employee_photo.
- Shared table tools (R-052): column filters, sort, EID or name search, and "rows as shown" for export and print. Shared print layout (logo, title, filters used, printed-by and timestamp footer). Log prints with rpc log_print.
```

## Prompt 4: Training records

```
Build Training and certification records, R-100 to R-108.

- One record form shared by the employee profile and the Training records page.
- Views: one employee, bulk upload (files named by EID), all records (from v_records).
- Required-test chips per person and building from doc_types and doc_gate_rules.
- Upload to employee-documents at {EID}/written-test-{timestamp}.{ext}. Open files with short-lived signed URLs.
- Scan missing and Scan overdue tags. Upload limited by the client's test upload rule.
- Admin remove or replace file: storage move to _removed/{uuid}/{filename}, then rpc file_removed. If the rpc fails, move the file back. Restore with rpc file_restored. Removed files page from v_removed_files.
```

## Prompt 5: Scheduling, calendar and inbox

```
Build eval scheduling (R-110 to R-119), the calendar (R-120), the inbox (R-121 to R-123), messages and kudos (R-124, R-125).

- Schedule and Change use rpc save_appointment, save_group_appointment, reschedule_group, appointment_conflicts, evaluators_for_employees.
- Appointment detail with the right actions per role and status: rpc respond_appointment, respond_group, respond_group_some, cancel_appointment. Reasons come from reason_codes through a shared reason picker (value format is in docs/02_Data_Model_and_API.md).
- The double-booking check compares location IDs, not codes (defect D2).
- Calendar: day, week, month, from v_appointments. Times are shown in the campus time zone, labeled when it differs from the viewer's.
- Inbox: folders in R-121. Read notifications (own rows) and rpc my_sent. Mark read, unread, flagged by updating read_at and flagged_at.
- Live updates with Supabase Realtime on notifications (filtered to the user), appointments and appointment_messages, plus a 60-second poll. Never refresh a view while a dialog is open.
- None of this is ever shown to Client logins.
```

## Prompt 6: Evals and certifications

```
Build Record eval (R-130 to R-136), Today's evals (R-137, R-138), certification displays (R-140 to R-142), the Overrides page (R-189) and Correct eval.

- Record eval saves with rpc save_evals. Items are [{config_id, passed}].
- When required tests are missing for the eval date, offer the three paths: add the record now, scan later (rpc record_paper_test with password, only if the client's rule allows), or override (rpc override_eval with reason and password, only when allowed for that client).
- Today's evals: one row per appointment for the Certifier and date, attendance, Pass or Fail per machine, submit all. Rows stay locked until the appointment's start time in the campus time zone.
- Correct eval with rpc correct_eval and a required reason.
- Overrides page with rpc review_override.
- Certification status always comes from v_certifications. Never compute it in the browser.
```

## Prompt 7: Badges

```
Build Badges and the certificate view, R-142 and R-150 to R-157, R-303, R-312.

- Cards come from rpc badge_cards. Printing calls rpc issue_badges first, then opens the print layout.
- Each card uses the title, statement, logo and line limit of the account that owns the card's location.
- One card per location ID (defect D1). Prove it with the R5 test data: a person certified at two locations that share a code gets two cards with two addresses and two card numbers.
- Layout: front and back side by side so the card folds. 4 cards per US letter page at 100% scale, solid cut lines, dashed fold line. Use print CSS with exact physical sizes. Test the PDF output.
- Verification copy for Client logins with the diagonal watermark "VERIFICATION COPY · NOT VALID AS A LICENSE".
- Badges page: who can be printed, why not (not active, no photo, no active certs), last printed, times printed, multi-select print.
```

## Prompt 8: Dashboard, reports, activity log

```
Build the Dashboard (R-160 to R-163), Reports (R-170 to R-174) and the Activity log (R-191).

- Everything respects the client picker. With "All clients" selected, group or label rows by client.
- Tiles and lists from v_person_status and v_certifications. Each tile and card shows only if its permission key is on for the role.
- Report columns, rows and filters are keyed by location ID (defect D2). Two locations with the same code are two columns, labeled with their groups.
- Reports export to Excel with SheetJS and print with the shared layout. Driver matrix export uses merged header cells for buildings. Export file names include the client code.
- Activity log from v_activity: filter by area, person, date, client. Show changed fields as "Field: old to new" with IDs turned into names.
```

## Prompt 9: Bullhorn connection

```
Build the read-only Bullhorn connection, R-340 to R-353. First write database/R4_bullhorn.sql as described in section 9 of docs/02_Data_Model_and_API.md and stop for me to run it.

SERVER (Express, never the browser)
- Secrets: BULLHORN_CLIENT_ID, BULLHORN_CLIENT_SECRET, BULLHORN_USERNAME, BULLHORN_PASSWORD. If any are missing, the feature shows as "not connected" and the rest of the app works.
- Sign-in sequence, as documented at bullhorn.github.io:
  1. GET https://rest.bullhornstaffing.com/rest-services/loginInfo?username=... to discover this account's oauthUrl and restUrl. Do not hard-code a data center host.
  2. OAuth authorization code flow against that oauthUrl (authorize with action=Login and the API user's credentials, read the code from the redirect Location header without following it).
  3. POST to the token endpoint for an access token and refresh token.
  4. GET {restUrl}login?version=*&access_token=... for a BhRestToken and the session restUrl.
- The refresh token is replaced on every use. Save the new one to bullhorn_tokens every time, inside the same step, or the next run will fail. Use the refresh token first, and fall back to username and password only if it is rejected.
- On a 401 from a data call, sign in again once and retry. On a 429, back off and retry. Use at most 3 parallel calls. Always pass an explicit fields list. Page with count and start.
- Before the first pull, call meta/Candidate and confirm the field names exist. Standard fields expected: id, firstName, lastName, email, phone, mobile, status, dateLastModified. Custom fields come from bullhorn_settings.
- Never log tokens, passwords or full candidate payloads.

ENDPOINTS (each verifies the caller's Supabase session, role and permission first)
- GET /api/bullhorn/candidate/:id  -> lookup by Bullhorn ID for Add employee (needs add_employee).
- GET /api/bullhorn/search?name=  -> name search, max 20 results (needs add_employee).
- POST /api/bullhorn/refresh/:employeeId  -> refresh one person (needs employees = 2 and access to that person).
- POST /api/bullhorn/test and POST /api/bullhorn/run  -> Admin only.

NIGHTLY JOB
- Pull candidates changed since sync_state.last_good_at whose IDs are active employees. Update names on employees and the row in employee_contacts. Record a sync_runs row with counts. Write row failures to sync_errors. Only one run at a time.
- Never terminate, move or create an employee. If the Bullhorn status suggests the person is no longer active, set needs_review with a reason.

SCREENS
- Add employee: type the Bullhorn ID or search by name, show what Bullhorn returned, confirm. Follow the require_match setting.
- Employee profile: contact details section (hidden from Client logins), "Verified in Bullhorn" date, Refresh button, review flag with a clear action.
- Import roster preview: flag EIDs not found in Bullhorn and name mismatches.
- Admin page "Bullhorn connection": status, last run, counts, open errors with "mark fixed", Test connection, Run now, custom field list editor.

Build and test against the sandbox or test credentials I put in Secrets. Tell me exactly which Bullhorn fields you read so I can confirm the API user's permissions.
```

## Prompt 10: Hardening and jobs

```
1. Automated tests for every item in docs/04_Acceptance_Tests.md that can be automated, run against the test Supabase project. The database permission tests (Parts 1 and 3) are required.
2. Daily job on the server (defect D7): purge held files past purge_after (storage remove, then mark purged) and list overdue scans for Admin. It runs with nobody signed in. Remove any purge-on-page-load behavior.
2a. Service key audit (defect D5): list every place the service role key is used. There must be exactly three: the user endpoint from Prompt 2, the Bullhorn sync, this job. Show me the list.
3. Review every screen at phone width.
4. Search the built front end bundle for the service role key and any Bullhorn secret. There must be none.
5. Search the code and seed data for any hard-coded client name, building code, state or time zone. There must be none.
6. Write a README: setup, secrets, deploy, running the tests, running database scripts.
7. List every place the rebuild behaves differently from docs/01_Requirements.md.
8. Go through docs/06_Known_Defects_and_Fixes.md one defect at a time and tell me, for each of D1 to D11, where it is fixed (script or file) and which test proves it. Anything not fixed, say so plainly.
```

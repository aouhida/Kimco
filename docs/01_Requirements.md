# Forklift Certification and Badge App: Requirements

Version 1.3, December 4, 2026. Written from a full review of the existing app: the repo zip `kimco-fl-cert`, the IT Handoff Packet dated Dec 1, 2026, the live Supabase project, a walk through the live test site on Dec 4, and the current GitHub repo (commit `97fd401`, database scripts through 46).

**The first zip was out of date.** Section 2A describes what scripts 45 and 46 and the current site added. Known defects in the current app, and the fixes the rebuild must include, are in `06_Known_Defects_and_Fixes.md`.

Sections 1 to 8 describe what the current app does. That behavior must carry over. Sections 9 and 10 are **new requirements** that the current app does not meet: use across many clients, and a Bullhorn connection. Screens get a fresh layout. The rules and functions stay.

Decisions made (Dec 3, 2026):

- Rebuild on Replit (front end and server) with a new Kimco-owned Supabase project behind it.
- The app serves Maersk and many other clients.
- Fresh layout is fine as long as rules and functionality remain.
- Pull basic candidate information from the Bullhorn API.

Requirement IDs (R-xxx) are used by the build prompts and the acceptance tests.

---

## 1. Purpose

Track forklift training, written tests, hands-on evaluations, certifications and badge printing for Kimco associates working at client sites. Today the only client is Maersk, at Redlands, Hesperia and Mira Loma (Victorville is set up with no people). The rebuild must work for many clients at once (section 9).

The app answers four questions at any moment:

1. Who is certified, on what equipment, at which building, until when?
2. Who is due for recertification, or missing a test, a photo or a badge?
3. Which evals are scheduled, with which Certifier, and what happened?
4. Who changed what, and when?

## 2. Users and roles

| Role | Stored as | What they do | Limits |
|---|---|---|---|
| Admin | `admin` | Everything: setup lists, users, settings, permissions, overrides, file removal, activity log | Must pass two-step sign-in (authenticator app) before any data loads |
| Staff | `staff` | Roster, training records, scheduling, badges, reports | Only their assigned campuses |
| Certifier | `evaluator` | Answers eval requests, records evals and tests, sees own calendar | Only their assigned campuses. A traveling Certifier gets several campuses |
| Client | `client` | Read-only dashboard, roster, certificates and reports | Tied to one client and only that client's campuses. Never sees appointments, inbox, messages or other users |

The screen label is "Certifier" in newer screens and "Evaluator" in older ones. The database value is `evaluator`. The rebuild should use **Certifier** on every screen and keep `evaluator` as the stored value.

An **evaluator record** (a person who gives evals, whose name prints on the badge) is separate from an **app login**. An evaluator can exist with no login. Linking the two lets that person see their appointments.

## 2A. Structure and terms in the live app (seen Dec 4)

The live test site has moved from "Client, Campus, Building" to a five-level structure. The rebuild uses these terms on screen.

| Level | Example | Database table | Notes |
|---|---|---|---|
| Division | On-Site, KOIS | `divisions` (new) | Top level of Kimco's own organization |
| Branch | 82, 86, 88 | `branches` (new), belongs to a division | A Kimco branch number |
| Account | Maersk, Cambro, Hot Topic | `clients` | The client company. Accounts can span branches |
| Group | 82 Maersk | `campuses` | One account at one branch. The name fills in as Branch + Account. This is what older screens and this document call a campus |
| Location | B18, B204 | `buildings` | A site with an address. This is what older screens and this document call a building |

Wherever sections 3 to 8 say client, campus or building, read account, group and location.

- **R-360 Accounts and locations page** (Admin). One row per location with division, branch, account, location, group, address, how many certifications use it, and on or off. Rows can be split into collapsible sections by division, branch and group, with subtotals and a grand total. Search, filter by branch, show turned off.
- **R-361** Adding a row finds or creates the division, branch, account and group, then the location. Divisions, branches, groups and accounts with no locations still show so they can be renamed or removed.
- **R-362** Rename is available at every level.
- **R-363 Delete only when unused.** A division, branch, account, group or location that nothing uses can be deleted by Admin. Anything in use can only be turned off. This is a narrow exception to R-004 for setup rows. The server decides what counts as in use.
- **R-364** Export the list to Excel, edit it, import it back. Nothing saves until the user reviews a preview and clicks Apply.
- **R-365 Access by level** (enforced in the database; the stored level names are `division`, `branch`, `customer`, `campus`, `location`, plus an all-accounts flag on the user). A user's access is a set of picks, each at one level: all accounts, a division, a branch, a whole account (every branch), a group, or a single location. Checking a level also covers anything added under it later. Only the highest checked level on each path is saved. The screen shows a live "What this person sees" count of locations.
- **R-366** A Client login can only be given its own account, or groups and locations inside it.
- **R-367** Filters across the app are Branch, then Group, then Location (the live site labels them "All branches, All groups, All locations").
- **R-368 Equipment by location:** pick a location, check the equipment there, filter by type, "only checked", **Copy from another location**, export and import Excel.
- **R-369** Roster import columns: EID, First Name, Last Name, Location, Agency, plus a Group column only when a location name is used in more than one group.
- **R-370** Users and access has a **Require new password** action per user, next to Send reset link.
- **R-371** In the permission grid, each item is marked **Locked** (enforced by the database) or not (screen only). Driver matrix has its own switch.

The live site still calls the role "Evaluator" in most places and "Certifier" in a few. The rebuild uses Certifier throughout.

## 3. Rules that must never be broken

These are the core of the app. Every one must be enforced on the server or in the database, never only by hiding a button.

- **R-001 Server-side security.** Every read and write is checked against the user's role, permission level and campus access on the server side. The browser is never trusted.
- **R-002 Campus scoping.** Staff, Certifiers and Clients only see employees whose home building is in a campus assigned to them. A Client also only sees campuses that belong to its own client. Admin sees all.
- **R-003 Admin two-step.** An Admin session without a verified authenticator code sees no data at all.
- **R-004 Archive, never delete.** Employees are terminated, certifications voided, evals corrected with a new row plus a reason, list items turned off. No one, including Admin, can delete employees, evals, records or certifications. The one exception is an unused setup row (R-363).
- **R-005 Employee ID is permanent.** The Employee ID (EID) is the Bullhorn Candidate ID: numbers only, 1 to 12 digits, positive, required, unique, and cannot be changed after creation by anyone.
- **R-006 Locked activity log.** Every insert and update on business tables is logged automatically with who, role, when, old values and new values. The log cannot be edited, deleted or wiped by anyone. Only Admin can read it.
- **R-007 No anonymous access.** A visitor who is not signed in can read nothing.
- **R-008 No secrets in the browser.** Only a public key reaches the browser. Service keys and database passwords stay on the server.
- **R-009 Candidate notes belong in Bullhorn.** Free-text notes and messages are off by default. Reasons come from pick lists. Where text is allowed it is short (limits in section 6).
- **R-010 Test data only until pilot.** 50 fake people, EIDs 99000001 to 99000050. No real names, IDs, photos or addresses in the code or database before the pilot.
- **R-011 "Today" is local time at the site.** Date checks (not in the past, not in the future) use the campus time zone, not UTC. The current app assumes America/Los_Angeles everywhere. See R-306.

## 4. Sign-in and account security

- **R-020** Email and password sign-in. Wrong credentials show "Email or password is not right."
- **R-021** A login with no app user record, or an inactive one, is signed out with a clear message.
- **R-022** Admin: enroll an authenticator app (TOTP) on first sign-in with a QR code and a manual key, then enter a 6-digit code on every sign-in.
- **R-023** First sign-in forces a password change. The new password cannot equal the temporary one.
- **R-024** Password rules: 12 or more characters, uppercase, lowercase, number, symbol, and none of: the person's name, their email name, "kimco", "maersk", "forklift", or a short list of common words. A live checklist shows which rules pass.
- **R-025** Password history: the last N passwords are blocked (default 5, range 1 to 24). Checked on the server. Limited to 15 checks per hour per user.
- **R-026** Password expiry: default 180 days (0 turns it off, max 730). A banner warns N days ahead (default 14). An expired password blocks all data until changed.
- **R-027** Forgot password sends a reset link by email. The message never reveals whether the email has an account.
- **R-028** Signed-in users can change their password (current password required).
- **R-029** Idle sign-out after 30 minutes with a 1-minute warning, shared across browser tabs.
- **R-030** Sign in, sign out, two-step sign-in, idle sign-out, password reset sent and password changed are written to the activity log.
- **R-031** Sensitive confirmations (scan-later test, eval override) require the user to re-enter their own password, limited to 15 tries per hour.

## 5. Permissions

### 5.1 Permission grid

Admin always has full access. For the other three roles, each feature has a level: **0 = off, 1 = view or on, 2 = edit**. Admin edits the grid in Settings. It is stored as one JSON value and checked on the server on every call.

Default grid:

| Key | What it controls | Type | Staff | Certifier | Client |
|---|---|---|---|---|---|
| dashboard | Dashboard page | on/off | 1 | 1 | 1 |
| employees | Roster. 1 = view, 2 = edit details, move, terminate, rehire | off/view/edit | 2 | 1 | 1 |
| add_employee | Add one employee | on/off | 1 | 1 | 0 |
| import | Import roster from Excel | on/off | 1 | 0 | 0 |
| photo_upload | Bulk photo upload and camera | on/off | 1 | 1 | 0 |
| photos | See employee photos | on/off | 1 | 1 | 1 |
| tests | Training records. 1 = view, 2 = add and edit | off/view/edit | 2 | 2 | 1 |
| test_scans | Open training record files | on/off | 1 | 1 | 1 |
| schedule | Create, change, cancel eval appointments | on/off | 1 | 0 | 0 |
| calendar | Eval calendar for their campuses | on/off | 1 | 1 | 0 |
| evals | Record evals | on/off | 0 | 1 | 0 |
| eval_correct | Correct a saved eval | on/off | 0 | 0 | 0 |
| badges | Badges. 1 = list and preview, 2 = print | off/view/edit | 2 | 2 | 0 |
| certificate | View certificate | on/off | 1 | 1 | 1 |
| certificate_print | Print certificate (verification copy) | on/off | 0 | 0 | 0 |
| combos_view | See equipment combos (read only) | on/off | 1 | 1 | 0 |
| messages | Post appointment messages | on/off | 0 | 0 | 0 |
| appt_notes | Type a note when scheduling | on/off | 0 | 0 | 0 |
| eval_feedback | Pick eval feedback from a list | on/off | 0 | 1 | 0 |
| kudos | Emoji reactions | on/off | 1 | 1 | 0 |
| dash_kpi_active, _current, _due, _nocert, _expired | Dashboard tiles | on/off | 1 | 1 | 1 |
| dash_kpi_test, _photo, _print | Dashboard tiles | on/off | 1 | 1 | 0 |
| dash_recert_list | Recert coming up list | on/off | 1 | 1 | 1 |
| dash_activity | Last 30 days activity | on/off | 1 | 1 | 0 |
| dash_schedule | Eval schedule card | on/off | 1 | 1 | 0 |
| dash_my_day | My day card | on/off | 0 | 1 | 0 |
| dash_waiting | Waiting on me card | on/off | 1 | 1 | 0 |
| dash_ready | Ready to schedule card | on/off | 1 | 0 | 0 |
| dash_eval_results | Evaluator results card | on/off | 0 | 0 | 0 |
| dash_followups | Follow-ups card | on/off | 1 | 1 | 0 |
| report_certified | Certified operators and Driver matrix | on/off | 1 | 1 | 1 |
| report_due | Recert due and expired | on/off | 1 | 1 | 1 |
| report_gaps | Gaps | on/off | 1 | 1 | 0 |
| report_activity | Eval activity and eval history | on/off | 1 | 1 | 0 |

- **R-040** Scheduling, calendar, inbox, messages, kudos and notifications are never available to Client logins, whatever the grid says.
- **R-041** A Certifier always sees appointments assigned to them, even with `calendar` off.
- **R-042** A login with no pages turned on sees a plain message telling them to ask an Admin.
- **R-043** Menu sections and pages only appear when the user is allowed to use them.

### 5.2 Admin-only areas

Campuses, Buildings, Equipment lists, Equipment combos (edit), Equipment by building, Evaluators, Clients, Documentation types and building rules, Certification types, Reason lists, Agencies, Users and access, Settings, Overrides, Removed files, Activity log.

## 6. Modules and screens

### 6.1 App shell

- **R-050** Left menu grouped as: Overview (Dashboard, Reports, Inbox), Roster (Employees, Add employee, Import roster, Upload photos), Certification (Training records, Eval calendar, Today's evals, Record eval, Badges), Locations, Equipment, People, Program. Collapsible, and a slide-in menu on phones.
- **R-051** Top bar: page title with a Back button and breadcrumb trail (browser Back works the same way), signed-in name and role, inbox bell with unread count, change password, sign out.
- **R-052** Every data table gets a filter row under the header, click-to-sort columns and an "EID or name" search. Exports and prints include only the rows showing.
- **R-053** Any EID shown anywhere is a link that opens that person on the Employees page (plain text if the user cannot see Employees).
- **R-054** Works on phone, tablet and desktop. Certifier screens are used on a phone or tablet on the warehouse floor.
- **R-055** Short confirmations and errors appear as toasts. Database errors are translated to plain words (duplicate, in use, no access).

### 6.2 Employees

- **R-060** List of everyone the user can see: EID, name, building, campus, photo yes or missing, required test on file or missing, status. Filters: search, campus and building checkboxes, status (Active, Terminated, All), missing photo, missing required test. Counts line.
- **R-061** Clicking a row opens a side panel with: photo, status, action buttons, training records with required-test chips, certifications (current, with a switch to show replaced, void and corrected history), home building with Move, terminate or rehire, eval appointments, eval history, building history, link to this person's activity log (Admin).
- **R-062** Edit details: first name, last name, agency. EID is never editable.
- **R-063** Move to another building creates a transfer record and keeps all certifications valid. Staff can only move people to buildings in their own campuses.
- **R-064** Mark terminated asks for a second click, sets the status date, and voids every active certification with reason "Terminated".
- **R-065** Reactivate (rehire) sets the person active. Old certifications stay void. A new eval is required.
- **R-066** Print record: a clean printout with details, records, current certs, history and evals, limited to the sections the viewer is allowed to see. The print is logged.

### 6.3 Add employee (new hire wizard)

- **R-070** Steps: Details (EID, first name, last name, building, agency, defaulting to KIMCO), Photo (camera or file, with a crop tool), Training record (optional, camera or file), Finish.
- **R-071** A duplicate EID is refused with a message that names the existing person when the user can see them, and a generic message when they cannot.
- **R-072** Photo crop: drag to move, pinch or slide to zoom, saved as a 480 by 600 JPEG (4:5, the badge shape).

### 6.4 Import roster

- **R-080** Upload .xlsx, .xls or .csv, or drag and drop. Download a template. Columns: EID, First Name, Last Name, Building, Agency. Header names are matched loosely (for example "Employee ID", "Bldg"). Extra columns are ignored.
- **R-081** Nothing is saved until the user reviews a preview and clicks Import. Each row gets an action: New, Building change, Name or agency update, No change, Skipped, Error, with a plain message.
- **R-082** Row rules: EID must be a number. The same EID on different names is an error. A repeated row uses the last one. Unknown or inactive building or agency is an error. A building at a campus the user cannot access is an error. A terminated employee is skipped, never changed. Re-uploading the same file is safe.
- **R-083** Building changes from an import create a transfer record noted "Roster import".

### 6.5 Upload photos

- **R-090** Select or drag many photos at once. Each file is matched to an employee by the EID in the file name (for example `99000001.jpg`). Shows Ready, No matching EID, or Terminated employee before upload.
- **R-091** Photos are resized in the browser before upload. A new photo replaces the old one. JPEG or PNG, 2 MB max.

### 6.6 Training and certification records

- **R-100** A record has: employee, date (today or earlier), documentation type, certification type, building, optional equipment, pass or fail and optional score (tests only), proctor, optional file (PDF, JPEG, PNG, 10 MB max).
- **R-101** Three views: One employee, Bulk upload, All records.
- **R-102** Bulk upload: files named by EID, one documentation type and certification type for the batch, optional proctor and fill-in date. Each record goes to the person's home building.
- **R-103** Documentation types are set up by Admin. Each one is marked as a test or not, can belong to one client or all, and has a default gate: none, before the eval, or before scheduling. Seeded types: Kimco forklift test, Client written test (gates the eval), Training sign-in sheet, Eval form, Other.
- **R-104** Per-building gate rules override the default for a documentation type: **Before scheduling** (a pass must be on file before the eval can be booked), **Same visit** (the eval can be booked anytime, the test must be passed on or before the eval date), **Tracking only** (nothing is blocked).
- **R-105** Chips on the employee show each required test as "on file" or "missing" for their building.
- **R-106** Per-client test upload rule: **Required at the eval** (default, no scan-later), **Certifier can scan later** (only that Certifier or an Admin can upload the scan), **Certifier or staff later**.
- **R-107** Scan later: the Certifier confirms a paper test with their password. The record shows "Scan missing" until the file is uploaded and "Scan overdue" after N days (default 1, range 0 to 30).
- **R-108** Remove or replace a wrong file (Admin only): needs a reason from a pick list. The file is hidden at once and held 30 days in a locked folder, then purged. "Delete it now" is available for another person's personal information. Admin can restore a held file from the Removed files page. The same flow removes a badge photo.

### 6.7 Eval scheduling, calendar and inbox

- **R-110** Staff schedule an eval from an employee record, the Recert due report or the dashboard: building, Certifier, date, time, length (30 minutes to 4 hours, default 60), certification type, optional equipment (only equipment set up at that building), optional note if notes are on.
- **R-111** The form suggests Recertification when the person holds an expiring or expired cert at that building, and pre-checks the equipment they already hold there.
- **R-112** Only active employees can be scheduled. A new appointment cannot be in the past. Tests gated "before scheduling" must be passed first.
- **R-113** Only Certifiers with access to the person's campus can be picked. Certifiers with no login yet are allowed.
- **R-114** If the Certifier already has an eval at a different building around that time, show a warning and require a second click ("Schedule anyway"). Overlap at the same building is fine.
- **R-115** Appointment statuses: Requested, Accepted, Declined, New time proposed, Completed, Canceled, No-show.
- **R-116** The Certifier can Accept, Decline (reason required from a list) or Propose a new time (reason optional). Staff accept a proposed time or change the appointment. Changing the Certifier, date or time sends the appointment back to Requested.
- **R-117** Staff cancel with a reason from a list. Closed appointments (Completed, Canceled, No-show) cannot be changed.
- **R-118** No-show: the assigned Certifier or an Admin, on or after the eval date.
- **R-119 Group evals.** 2 to 12 people in one eval, same building, Certifier, date and time. Each person keeps their own appointment, certification type, equipment and result. All checks run per person. If one fails, nothing is saved and the message names that person. The Certifier answers once for the whole group, or picks some people to decline or move (they leave the group, and the rest can be accepted in the same step). Staff can move the whole group in one step. One inbox notice per group.
- **R-120 Calendar.** Day, week and month views. The day view has a column per campus. Shows the user's own evals with an outline, group evals as one block, double-booking warnings, recert-due markers, a mini month to jump around, a "needs your answer" list, and a reading pane where the Certifier can accept, propose, decline or run the eval.
- **R-121 Inbox.** Three panes like an email client: folders, list, reading pane. Folders: Inbox, Needs action, Unread, Flagged, Eval results, Sent, Awaiting reply. Search, sort by date received, eval date or sender. Mark read or unread, flag for follow-up.
- **R-122** Notices are created automatically for: new request, request changed, accepted, declined, new time proposed, canceled or no-show, moved to another Certifier, message, eval results (pass and fail counts, flagged when any fail), kudos, override needs approval, override approved or rejected. A user never gets a notice for their own action.
- **R-123** Live updates: the bell count, inbox and calendar refresh when data changes, with a one-minute poll as a fallback. Nothing repaints under an open form.
- **R-124** Appointment messages (when on): 500 characters max, visible to the scheduler, the Certifier and Admin. Appointment notes: 300 characters max.
- **R-125** Kudos: four reactions (thumbs up, nice work, got it, thanks) on eval results and messages. The recipient gets an inbox item. A person cannot react to their own item.

### 6.8 Recording evals

- **R-130 Record eval.** Pick the employee, building, Certifier, eval date (today or earlier), certification type, then mark Pass or Fail on each piece of equipment set up at that building. Optional feedback from a pick list. If the person has an open appointment it is linked and closed as Completed.
- **R-131** Each pass creates a certification for that equipment at that building, good for the certification term (default 3 years). It replaces (supersedes) the older active cert for the same equipment at the same building.
- **R-132** **Each fail voids the person's current certification on that equipment at every building, right away.**
- **R-133** Evals are only for active employees and only on equipment set up at the building.
- **R-134** Required tests must show a pass dated on or before the eval date. If not, the screen lets the Certifier add the test on the spot, use scan-later if the client allows it, or request an override.
- **R-135 Override.** Off by default. When on: reason of 10 to 300 characters plus the Certifier's password. The eval is saved and any pass creates a certification that is **Pending approval** (no badge) until an Admin approves it. Rejecting voids it with the reason. Admins get an inbox item, and the requester is told the outcome.
- **R-136** Saved evals cannot be edited. **Correct eval** (permission `eval_correct`) creates a new eval that replaces the old one, with a required reason. It can change building, equipment, Certifier, date or result. The old eval's effect on certifications is undone first. Both rows stay visible in history.
- **R-137 Today's evals.** One row per person on the Certifier's appointments for a day. Mark who showed up, tap Pass or Fail per machine, confirm the test is on file, submit everyone at once. Results cannot be entered before the eval's start time. An earlier date can be picked to catch up. Admin can view all Certifiers.
- **R-138** Results go to the staff member who scheduled the eval. If there was no appointment, they go to staff at that campus who have calendar access.

### 6.9 Certifications

- **R-140** Status is computed, never stored: Pending approval, Void, Superseded, Expired (expiry date is today or earlier), Expiring (within the alert window, default 30 days), Active.
- **R-141** Person-level status: No active certs, Recert due (earliest expiry within the alert window), Current.
- **R-142** Certificate view: a preview of the person's cards. Clients see it watermarked "VERIFICATION COPY · NOT VALID AS A LICENSE". Printing the verification copy is a separate permission.

### 6.10 Badges

- **R-150** One card per building where the person holds active certs, showing that building's address. If a building has more lines than fit (default 8, range 1 to 12), it splits into card 1 of 2, and so on.
- **R-151** Card number: `FL-{EID}-{building}` with `-{part}` when split.
- **R-152** Front: logo, card title, photo, name, EID, agency, location, issued date, expiry date, card number, operator signature line, instructor (the Certifier on the most recent eval). Back: authorization statement, equipment table (type, brand, attachment, power, eval date, building), footer "Valid only with active employment".
- **R-153** Every card for a person shows the same dates: issued = oldest active eval, expires = earliest active expiry. (Changes to per client under R-303.)
- **R-154** A badge can print only if the person is active, has a photo and has at least one active cert.
- **R-155** Prints 4 folded cards per letter page at 100% scale: cut on the solid line, fold on the dashed line, laminate.
- **R-156** Every print is recorded with a reprint number per card. The Badges page shows last printed and times printed.
- **R-157** Card title, authorization statement, issuing authority and logo are editable in Settings.

### 6.11 Dashboard

- **R-160** Tiles, each with a one-line explanation, each switchable per role: Active employees, Current, Recert due, No active certs, Expired equipment, Missing required test, Missing photo, Badge never printed. Clicking a tile opens the matching list.
- **R-161** Campus and building filter. Recert coming up list with a selectable window. Last 30 days activity.
- **R-162** Eval cards, each switchable per role: My day, Waiting on me, Ready to schedule, Evaluator results, Eval schedule, Follow-ups (missing photo, missing test, scan owed, badge not printed, traced to the Certifier on the person's most recent eval).
- **R-163** Print dashboard (logged).

### 6.12 Reports

All reports follow campus access, filter by campus and building, export to Excel and print.

- **R-170 Certified operators.** Summary grid of equipment type by building with counts, plus every active certification.
- **R-171 Driver matrix.** People down the left, buildings across the top with equipment types under each. A check where certified (amber = expiring soon, red = expired). "Show dates" shows expiry dates. Excel export matches the layout with merged building headers.
- **R-172 Recert due and expired.** People by card expiry with days left, or expired equipment lines. Schedulers get a Schedule button on each row.
- **R-173 Gaps.** Required test, photo, active certs and badge printed, per person.
- **R-174 Eval activity.** Every eval with date, person, building, equipment, result, Certifier and notes.

### 6.13 Admin setup

- **R-180** One reusable list editor for every setup list: add, edit inline, turn on or off, search, show turned off. Never delete.
- **R-181** Locations: Clients, Campuses (each belongs to a client), Buildings (code, campus, street, city, state, zip. The address prints on the badge).
- **R-182** Equipment: types (with a sort order that controls badge line order), brands, attachments, power trains. A **combo** is one real machine setup: type + brand + attachment + power. Combos are assigned to buildings. Non-admins can get a read-only combos page.
- **R-183** Evaluators: name, optional campus, linked login.
- **R-184** Certification types with icon and color. Seeded: New Certification, Recertification, Post-Incident Certification, Equipment Add-On, Site-Specific Certification.
- **R-185** Reason lists: decline, cancel, propose, eval feedback, file remove. Each choice can be marked "asks for detail", which shows a short text box (200 characters max).
- **R-186** Agencies (the name prints on the badge).
- **R-187 Users and access.** Add or edit a user: name, email, role, active, campuses, and client for Client logins. Send a reset link. An Admin cannot remove their own admin access. A Client login can only be given campuses of its own client.
- **R-188 Settings.** Certification term (1 to 10 years), expiration alert days (1 to 365), max lines per card, issuing authority, scan-later overdue days, allow overrides, password rules, badge text and logo, roles and permissions grid.
- **R-189 Overrides.** List with approve and reject (reject needs a note).
- **R-190 Removed files.** Held, due for purge, purged, restored. Restore and purge.
- **R-191 Activity log.** Search and filter by area, person and date. Each entry shows the changed fields in plain words (old value to new value), with IDs translated to names.

## 7. Files

- **R-200** Three private buckets: employee photos (JPEG or PNG, 2 MB), employee documents (PDF, JPEG or PNG, 10 MB), app assets such as the logo (2 MB).
- **R-201** Files are stored in a folder named by EID. A user can open a file only if they can see that employee and have the matching permission.
- **R-202** Files are opened through short-lived signed links, never public URLs.
- **R-203** Removed files move to a `_removed/` folder only Admin can read.

## 8. Non-functional requirements

- **R-210** Security headers on every response: strict Content-Security-Policy (self plus the backend host only, no inline scripts), HSTS, no framing, nosniff, strict referrer policy, camera allowed for self only, noindex.
- **R-211** No public CDNs. Libraries are bundled with the app.
- **R-212** Works for a roster of several thousand employees (lists page in batches of 1,000).
- **R-213** Changes go through a pull request with a preview deployment. Production publishes on purpose, not by accident.
- **R-214** Database changes are numbered scripts that are safe to run more than once.
- **R-215** Every permission rule has an automated test (see `04_Acceptance_Tests.md`).
- **R-217** The rebuild fixes every defect D1 to D11 in `06_Known_Defects_and_Fixes.md` and has a passing test for each.
- **R-218** A location is identified by its ID in every comparison, key, filter and join. Codes are for display.
- **R-216** Daily backups before real data is loaded.

## 9. New: many clients

The app is one Kimco system that serves many client companies. Kimco staff work across clients. Each client's own logins see only that client. This is not a product for other staffing companies, so there is one Kimco organization, not separate tenants.

The current database already has the bones for this: accounts own groups, groups own locations, documentation types and the test upload rule can be set per account, and Client logins are tied to one account. The live site adds divisions, branches and access by level (section 2A), and four more accounts are already staged in the test data.

Status of the items below against the current repo and live site:

| Item | Live site |
|---|---|
| R-300 to R-303 client isolation | **Open. Confirmed in the repo** (defect D3). Required |
| R-304 group names unique per account | Not done. Still unique across the system. Low risk, since names are Branch + Account |
| R-305 location codes unique per account | Done in the database, per group. **But the badge function still looks locations up by code alone**, which will break when two groups share a code. Fix as part of this build |
| R-306 time zone per group | Not seen |
| R-307 account code | Not seen |
| R-310 to R-315 per-account settings | Not done. Settings is still one global page, and the badge statement is one text |
| R-320 picker | Done as Branch, Group, Location filters. No Account filter |
| R-321 grant a whole account | Done (R-365) |
| R-322 import per account | Done differently, with a Group column (R-369) |
| R-323 add account wizard | Not done. The Accounts and locations page covers the structure only |
| R-326 nothing hard-coded | Not checked in the newer code |

### 9.1 Client isolation

- **R-300 A Client login sees only its own client's data, line by line.** Today a Client login sees every certification, eval and training record of any employee whose home building is theirs, including records earned at another client's buildings. With more than one client that leaks one client's information to another. Required: for Client logins, certifications, evals, training records, badge cards, certificates, report rows and files are limited to buildings that belong to their client. Staff, Certifiers and Admin keep seeing the full history of people they can see.
- **R-301** When an employee moves from one client's building to another's, the old client stops seeing them and the new client sees only what was earned at its own buildings.
- **R-302** Contact details pulled from Bullhorn (email, phone) are never visible to Client logins.
- **R-303** A badge card never lists equipment from another client's building, and its issued and expiry dates come only from that client's certifications. Today cards are one per building, but every card for a person shares one expiry taken from all of their certifications. Change that to one shared expiry per client.

### 9.2 Names and codes

- **R-304 Campus names are unique per client**, not across the whole system. Two clients can each have a "Redlands" campus. Screens show the client next to the campus wherever both could appear.
- **R-305 Building codes are unique per client**, not across the whole system. Today the code is unique system-wide and several functions look a building up by code alone (badge cards, roster import, the scheduling conflict check). Those must use the building ID, or the client plus the code. The badge card number becomes unique across clients (for example by adding a short client code).
- **R-306 Time zone per campus.** Each campus has a time zone, default America/Los_Angeles. Every "today" check uses the time zone of the campus involved. State is required on buildings with no default.
- **R-307** Each client has a short code (for example `MAE`) used in card numbers, exports and file names.

### 9.3 Per-client settings

Global settings stay as Kimco-wide defaults. A client can override:

- **R-310** Certification term in years.
- **R-311** Expiration alert days.
- **R-312** Badge: card title, authorization statement, logo, max lines per card. The current statement names Maersk's training program, so every client needs its own text. A card uses the settings of the client that owns the card's building.
- **R-313** Written test upload rule (already per client).
- **R-314** Documentation types and gate rules (already per client and per building).
- **R-315** Whether overrides are allowed.

A blank override means "use the Kimco default". A certification's expiry is set from the term in force for that client on the day of the eval, and later changes to the term do not rewrite existing certifications.

### 9.4 Working across clients

- **R-320 Client picker.** Every list, dashboard and report can be filtered by client, then campus, then building. A user with access to one client never sees the picker. The last choice is remembered per user.
- **R-321** Admin can give a Staff or Certifier login all campuses of a client in one click. New campuses added to that client later are not granted automatically.
- **R-322 Roster import is per client.** The user picks the client first (or the file has a Client column). Building codes are resolved inside that client. The B28 special case in the current import is removed.
- **R-323 Add client wizard** for Admin: client name and code, campuses with time zones, buildings with addresses, equipment at each building (with "copy from another building"), required tests and gate rules, badge text and logo, test upload rule, then the first Client logins. A client is not selectable for scheduling until it has at least one building with equipment.
- **R-324** Turning a client off hides it from pickers and blocks new appointments and evals there. History stays.
- **R-325** Equipment types, brands, attachments, power trains, combos, certification types, reason lists and agencies stay shared across all clients.
- **R-326** Nothing in the code, default data or messages names a specific client, state or building.
- **R-327** The blocked-word list for passwords includes every active client name, read from the database.

### 9.5 Open design question

An employee has one home building, and that decides who can see them. An associate assigned to two clients at the same time can hold certifications at both, but only one client's logins will see them. If dual assignments are common, replace the single home building with a list of active assignments. Not included in this build. Decide before the second client goes live.

## 10. New: Bullhorn connection

Bullhorn is the system of record for candidates. The app pulls basic candidate information so staff do not retype it. This build is **read only**: the app never writes to Bullhorn.

- **R-340 Server only.** All Bullhorn calls run on the Replit server. Bullhorn credentials and tokens never reach the browser.
- **R-341 Dedicated API user.** The connection signs in as a named Bullhorn API user with read access to only what is needed.
- **R-342 Fields pulled:** Candidate ID (the EID), first name, last name, email, phone, mobile, candidate status, last modified date, plus forklift-specific custom fields. The custom field list is a setting Admin can edit (Bullhorn field name, label, show or hide), so fields can be added without a code change.
- **R-343 Lookup when adding an employee.** The user types the Bullhorn ID. The app shows the name, email and phone from Bullhorn, and the user confirms. If Bullhorn has no such candidate, the app says so. A setting decides whether a manual add is still allowed when Bullhorn has no match or cannot be reached (default: allowed, and flagged "Not verified in Bullhorn").
- **R-344 Search by name.** In Add employee, the user can also search Bullhorn by name and pick the right candidate.
- **R-345 Refresh one person** from the employee panel (permission to edit employees required).
- **R-346 Nightly refresh** of active employees changed in Bullhorn since the last good run. Updates name, email, phone and custom fields. Every run is recorded with counts. Row-level failures go to an error list Admin can review and mark fixed.
- **R-347 Names from Bullhorn win.** A name change in Bullhorn updates the app and is written to the activity log as a Bullhorn change. The EID never changes.
- **R-348 Never automatic:** terminating someone (it voids every certification), moving someone to another building, or creating an employee. If Bullhorn shows a candidate as no longer active, the app flags the person for staff review.
- **R-349 Roster import check.** When Bullhorn is connected, the import preview flags EIDs not found in Bullhorn and name mismatches.
- **R-350 Contact details are restricted.** Email and phone show to Admin, Staff and Certifiers who can see the person. Never to Client logins (R-302). They are not printed on badges or certificates.
- **R-351 Admin page: Bullhorn connection.** Status, last run, counts, open errors, "Test connection", "Run now", and the custom field list.
- **R-352 Fail soft.** If Bullhorn is down or credentials expire, the rest of the app keeps working. Admin sees a clear banner.
- **R-353 Respect limits.** Request only the fields needed, page results, a small number of parallel calls, back off when Bullhorn says slow down.

Later, not in this build: suggest new employees from Bullhorn placements at mapped client locations (the location map table exists), and push certifications back to Bullhorn (a view shaped for it exists).

## 11. Other planned work

1. **Daily job.** Purge held files after 30 days and list overdue scans. Today the purge only runs when an Admin opens the app. Included in this build.
2. **Outbound email from a Kimco address** for sign-in and password emails.
3. Let Admin reorder dashboard cards.

## 12. Out of scope

- Employees (associates) do not sign in.
- No payroll, timekeeping or placement data.
- No native mobile app.
- No free-text candidate notes.
- No writing to Bullhorn.
- No separate tenants for other staffing companies.

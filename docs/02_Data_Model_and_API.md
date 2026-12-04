# Data Model and Server Functions

Source of truth: `database/fl_setup.sql` plus the numbered scripts `34` to `44` in the original repo. This file is a map of that SQL so a builder knows what exists and why. Where this file and the SQL disagree, the SQL wins.

Checked against the live Supabase project on Dec 3, 2026: 37 tables, 15 views, 83 functions, 3 storage buckets, no Edge Functions, with scripts 34 to 44 applied.

**Rechecked Dec 4: the live database now has 40 tables.** Scripts 45 and 46 added three after the first zip was made. See section 10. Sections 1 to 8 describe the database through script 44.

All IDs are UUIDs unless noted. Most tables have `active`, `created_at`, `updated_at`.

---

## 1. Tables (37)

### Locations

| Table | Key columns | Notes |
|---|---|---|
| `clients` | name (unique), `test_upload` (`at_eval`, `certifier_later`, `anyone_later`; default `at_eval`) | `test_upload` added by script 38 |
| `campuses` | name (unique), client_id, client_name | A trigger keeps client_name in step with client_id |
| `buildings` | code (unique, for example B204), campus_id, street, city, state (default CA), zip | Address prints on the badge |
| `agencies` | name (unique) | KIMCO is the default |

### People

| Table | Key columns | Notes |
|---|---|---|
| `employees` | `bullhorn_id` bigint (unique, > 0, locked), first_name, last_name, agency_id, home_building_id, photo_path, status (`active`, `terminated`), status_date, source (`manual`, `import`, `api`, `migration`) | `bullhorn_id` is the EID |
| `transfers` | employee_id, from_building_id (filled by trigger), to_building_id, effective_date, notes | Inserting a transfer updates the employee's home building |
| `evaluators` | full_name, campus_id (optional), user_id (optional, unique) | The Certifier record |
| `kudos` | target_type (`eval`, `message`), target_id, user_id, emoji (`thumbs`, `clap`, `check`, `smile`) | Unique per user, target and emoji |

### Equipment

| Table | Key columns |
|---|---|
| `equipment_types` | name, sort_order |
| `brands`, `attachments`, `power_trains` | name |
| `equipment_configs` | type_id, brand_id, attachment_id, power_train_id (unique together). This is a "combo" |
| `building_equipment` | building_id + config_id (primary key), active |

### Training and certification

| Table | Key columns | Notes |
|---|---|---|
| `doc_types` | name, code, client_id (optional), is_test, gates_eval, gates_schedule, sort_order | Codes in use: `kimco_test`, `client_written`, `other` |
| `doc_gate_rules` | doc_type_id + building_id (unique), timing (`none`, `eval`, `schedule`) | Per-building override |
| `cert_types` | name, code, sort_order, icon, color | Codes: `new`, `recert`, `post_incident`, `add_on`, `site_specific` |
| `written_tests` | employee_id, test_date (≤ today), doc_type_id, cert_type_id, building_id, config_ids uuid[], passed, score numeric(5,2), proctor, file_path, notes, source, auto_labeled, scan_pending, scan_due_at, attested_by, attested_at, file_removed_at, file_removed_reason | Holds every training record, not only tests |
| `evals` | employee_id, building_id, config_id, evaluator_id, eval_date (≤ today), passed, written_test_id, notes, source, cert_type_id, override_id, corrects, replaced_by, corrected_at, corrected_by, correction_reason | One row per person per machine |
| `eval_overrides` | employee_id, building_id, evaluator_id, eval_date, appointment_id, missing text[], reason (10 to 300 chars), requested_by, status (`pending`, `approved`, `rejected`), reviewed_by, reviewed_at, review_note | |
| `certifications` | employee_id, eval_id (unique), config_id, building_id, issued_on, expires_on, superseded_by, voided_at, void_reason, voided_by_eval, override_id, bullhorn_cert_id, bullhorn_synced_at | Created only by the eval trigger |

### Scheduling

| Table | Key columns | Notes |
|---|---|---|
| `appointments` | employee_id, building_id, evaluator_id, appt_date, appt_time, duration_min (15 to 480, default 60), config_ids uuid[], cert_type_id, notes, status, status_note, status_changed_at, status_changed_by, requested_by, proposed_date, proposed_time, group_id | `group_id` added by script 39 |
| `appointment_messages` | appointment_id, user_id, user_name, body | |
| `notifications` | user_id, kind, appointment_id, employee_id, title, body, data jsonb, actor_id, actor_name, read_at, flagged_at | `flagged_at` added by script 43. Users may update only `read_at` and `flagged_at` on their own rows |

Notification kinds: `request`, `updated`, `accepted`, `declined`, `proposed`, `canceled`, `message`, `completed`, `kudos`, `override`, `override_approved`, `override_rejected`.

### Badges and files

| Table | Key columns |
|---|---|
| `badges` | employee_id, card_no, issued_on, expires_on, lines jsonb, reprint_number, printed_by, printed_at |
| `removed_files` | kind (`record`, `photo`), bucket, original_path, held_path, record_id, employee_id, reason, removed_by, removed_at, purge_after (default now + 30 days), purged_at, purged_by, restored_at, restored_by |

`attachments` in the handoff packet's "Badges and files" group is really the forklift attachment list (Clamp, Forks, Slip Sheet). It belongs under Equipment.

### Users and access

| Table | Key columns | Notes |
|---|---|---|
| `app_users` | id (= auth user id), full_name, email, role, active, must_change_password (default true), password_changed_at, client_id | |
| `user_campuses` | user_id + campus_id | The only table besides `doc_gate_rules` where the app deletes rows |
| `app_settings` | single row, id = 1: cert_term_years, alert_days, max_card_lines, card_title, card_legal_text, issuing_authority, logo_path, role_perms jsonb, client_view jsonb (legacy), pw_expire_days, pw_warn_days, pw_history, scan_due_days, override_enabled | |
| `password_history` | user_id, hash, changed_at | Filled by a trigger on the auth users table |
| `password_checks` | user_id, checked_at | Rate limit counter |

### Lists and audit

| Table | Key columns |
|---|---|
| `reason_codes` | list (`decline`, `cancel`, `propose`, `eval_feedback`, `file_remove`), label (no `;` or `:`), needs_text, sort_order |
| `audit_log` | bigint id, table_name, row_id, row_key, action, changed_by, changed_at, old_row jsonb, new_row jsonb, user_email, user_role, employee_id, note |

A saved reason is stored as text: labels joined with `; `, and `Label: detail` for choices that ask for detail.

### Bullhorn sync (empty today)

`sync_runs`, `sync_errors`, `sync_state`, `bullhorn_location_map`. Only a server-side job writes the first three. Admin can read all four and edit the location map. No deletes.

## 2. Views (15)

All run with the caller's rights, so row-level rules apply.

| View | Used for |
|---|---|
| `v_equipment` | Combo with type, brand, attachment and power names |
| `v_building_equipment` | Combos available per building |
| `v_certifications` | Certification with names, days_left and computed status |
| `v_person_status` | One row per employee: photo, test, first eval, expiry, counts, cert_status, last printed |
| `v_written_test_status` | Required test on file or missing, per employee |
| `v_records` | Training records with names and scan status |
| `v_eval_log` | Eval history (gated by `report_activity`) |
| `v_appointments` | Appointments with names, `due_at_visit`, message count, group_id. Hidden from clients |
| `v_overrides` | Overrides with names (Admin, or the requester's own) |
| `v_removed_files` | Removed files with status: Held, Due for purge, Purged, Restored (Admin) |
| `v_activity` | Activity log joined to the employee (Admin) |
| `v_badge_last_print` | Last printed and times printed |
| `v_bullhorn_cert_export` | Shaped for the future push to Bullhorn |
| `v_attention`, `v_badge_card` | Legacy. Not used by current screens |

## 3. How access is decided

These helpers are the heart of the security model. Keep them, or reproduce them exactly.

| Function | Rule |
|---|---|
| `app_role()` | The user's role, or null if: no app user, inactive, must change password, password expired, or Admin without a two-step session (`aal2`). Null means no data |
| `is_admin()` | `app_role() = 'admin'` |
| `perm(key)` | 2 for Admin, 0 when `app_role()` is null, otherwise the grid value for the role. **Returns 2 when there is no signed-in user at all** (SQL editor, service key) |
| `my_building_ids()` | All buildings for Admin. Otherwise buildings in the user's campuses, and for clients only campuses of their client |
| `my_employee_ids()` | Employees whose home building is in `my_building_ids()` |
| `my_evaluator_ids()` | Evaluator records linked to this login |
| `can_see_campus / building / employee` | Single-item versions of the above |
| `can_see_eid_folder(path)` | File access: the first folder in the path is an EID the user can see |
| `evaluator_can_see(evaluator, employee)` | The Certifier's login has the person's campus, or is Admin, or the Certifier has no login |

Row-level policies in short:

- Setup lists: any signed-in app user reads, Admin writes.
- `employees`: read by home building. Insert with `employees = 2`, `import` or `add_employee`. Update with `employees = 2` at a building they can see.
- `written_tests`: read by employee access. Insert and update with `tests = 2`.
- `evals`: read by employee access. Insert with `evals >= 1`. Update Admin only, and a trigger blocks changing the core fields.
- `certifications`, `badges`, `transfers`: read by employee access.
- `appointments`, `appointment_messages`, `notifications`, `kudos`: never for clients. No direct writes. Everything goes through functions.
- `app_users`, `user_campuses`: own row only, Admin all.
- `audit_log`, `removed_files`, sync tables: Admin read only.
- Delete rights are revoked on everything except `user_campuses` and `doc_gate_rules`.
- The anonymous role has no rights on any table or function.

## 4. Server functions the app calls

These are the write paths. Each one re-checks permission and campus access inside the function.

| Function | What it does |
|---|---|
| `add_employee(eid, first, last, building, agency)` | Validates and inserts one employee |
| `import_roster(rows, commit)` | Dry run or commit of a roster file. Returns one result per row |
| `set_employee_photo(eid, path)` | Saves the photo path. Path must start with the EID folder |
| `save_appointment(id, employee, building, evaluator, date, time, duration, configs, notes, cert_type)` | Create or change one appointment |
| `save_group_appointment(people, building, evaluator, date, time, duration, notes)` | Create a group eval. All or nothing |
| `reschedule_group(group, evaluator, date, time, duration)` | Move a whole group |
| `respond_appointment(id, action, note, date, time)` | `accept`, `decline`, `propose`, `no_show` |
| `respond_group(group, action, note, date, time)` | Same, for the whole group |
| `respond_group_some(group, appts, action, note, date, time, accept_rest)` | Decline or move some people out of a group |
| `cancel_appointment(id, reason)` | Staff cancel |
| `appointment_conflicts(evaluator, date, time, duration, ignore)` | Overlapping open appointments for a Certifier |
| `evaluators_for_employees(employees[])` | Certifiers who can see all of these people |
| `post_appt_message(id, body)` | Post a message and notify |
| `toggle_kudos(type, target, emoji)` | Add or remove a reaction |
| `save_evals(employee, building, evaluator, date, items, notes, cert_type, appt)` | Record results. Runs with the caller's rights. Calls `eval_completed` |
| `eval_completed(...)` | Closes the appointment and sends results. Only for evals the caller saved in the last 10 minutes |
| `record_paper_test(employee, doc_type, cert_type, building, date, passed, score, password)` | Scan-later test |
| `override_eval(..., reason, password)` | Save evals without a required test, pending approval |
| `review_override(id, approve, note)` | Admin approve or reject |
| `correct_eval(eval, building, config, evaluator, date, passed, reason)` | Replace an eval and unwind its certification effect |
| `badge_cards(employee)` | The cards to show or print |
| `issue_badges(employee)` | Records a print of every card. Requires `badges = 2` |
| `file_removed`, `file_restored`, `file_purged` | Admin file removal flow |
| `admin_save_user(email, name, role, active, campus_ids, client_id)` | Create or update an app user for an existing login |
| `password_status()`, `password_reuse_ok(new)`, `password_changed()`, `verify_my_password(pw)` | Password policy |
| `log_event(action, note)`, `log_print(what, employee, note)` | Activity log entries from the app |
| `my_sent(limit)` | The user's Sent folder |
| `eval_options()`, `my_login_state()`, `missing_gates(...)`, `gate_timing(...)`, `test_upload_mode(building)` | Read helpers |
| `resolve_sync_error(id)` | Admin marks a sync error fixed |

Lookups and simple list edits use direct table reads and writes under the row-level rules.

## 5. Triggers that carry business rules

| Trigger | Rule |
|---|---|
| `eval_validate` (before insert on evals) | Active employee only. Equipment must be set up at the building. Required tests must be passed on or before the eval date unless a valid override is in play. Links the most recent qualifying test |
| `eval_issue_cert` (after insert on evals) | Pass: create the certification with expiry = eval date + term, and supersede the older cert for the same equipment and building. Pass under override: create it as void with reason "Pending approval". Fail: void the active cert for that equipment at every building |
| `eval_lock` | Blocks editing employee, building, equipment, evaluator, date or result on a saved eval |
| `eval_feedback` | Keeps eval notes to pick-list values, or clears them if the user lacks `eval_feedback` |
| `eid_locked` | Blocks changing the EID |
| `employee_terminated` | Voids all active certs on termination |
| `employee_status_date` | Stamps the status date |
| `transfer_before / after` | Fills the from-building, blocks a move to the same building, updates the home building |
| `record_defaults` | Defaults for training records. Tests need pass or fail. Non-tests have no result |
| `scan_uploaded` | Clears "scan pending" on upload, and limits who may upload per the client's rule |
| `appt_evaluator_campus` | The Certifier must have access to the person's campus |
| `appt_notes` | Enforces the notes permission and the 300-character limit |
| `appt_notify` | Creates inbox notices on appointment changes. Silent during group operations |
| `client_user_check`, `client_campus_check` | Client logins need a client, and only that client's campuses |
| `audit_*` on every business table | Writes the activity log. Skips saves that changed nothing |
| `audit_locked`, `audit_no_truncate` | Activity log cannot be changed or wiped |
| `on_password_changed` (on the auth users table) | Saves the old hash to history, stamps the change date, clears "must change" |
| `sync_*_no_delete` | Sync history cannot be deleted |

## 6. Storage

| Bucket | Limit | Types | Path |
|---|---|---|---|
| `employee-photos` | 2 MB | JPEG, PNG | `{EID}/...` |
| `employee-documents` | 10 MB | PDF, JPEG, PNG | `{EID}/written-test-{timestamp}.{ext}` |
| `app-assets` | 2 MB | JPEG, PNG | Logo |

All private. Read needs employee access plus the `photos` or `test_scans` permission. Photo upload needs `photo_upload`. Document upload needs `tests = 2`. Admin can read, add and move anything, and can delete only inside `_removed/`.

## 7. Live updates

Realtime is on for `notifications`, `appointments` and `appointment_messages`.

## 8. Seed data

Built into the setup script: 1 settings row, 5 certification types, 5 documentation types, 27 reason choices, the default permission grid.

Test data (`dc_test_data_A.sql`, `dc_test_data_B.sql`): 1 client (Maersk), 4 campuses, 14 buildings, 10 equipment types, 13 brands, 3 attachments, 2 power trains, 42 combos, 117 building assignments, 4 evaluators, 50 employees with records and evals, 4 eval corrections, scheduled appointments, and 4 test logins. `testdata/DC_Test_Photos.zip` holds 43 placeholder photos named by EID.

Default badge text:

- Title: `FORKLIFT OPERATOR'S LICENSE`
- Issuing authority: `Kimco Staffing`
- Authorization statement: "This employee has successfully fulfilled all the theoretical and practical training and evaluation requirements of the Maersk powered industrial trucks training program and is hereby authorized to operate the equipment listed below. The Maersk training program meets the requirements of OSHA and CA Code of Regulations Title 8, Section 3668. Certificate expires upon termination of employment."

## 9. Database changes for this build

Sections 1 to 8 describe the database as it is today. The multi-client and Bullhorn requirements (sections 9 and 10 of `01_Requirements.md`) need the changes below. None of this SQL exists yet. The builder writes each script, it is reviewed, and an owner runs it by hand, followed by the permission tests. Every script must be safe to run more than once and must not delete data.

### Script R1: small fixes

- `log_event`: accept "Two-step sign-in" and "Signed out after 30 minutes idle".
- `app_settings.role_perms`: add the six dashboard card keys with the defaults in the permission grid.

### Script R2: multi-client structure

| Change | Detail |
|---|---|
| `clients.code` | Short unique code, required |
| `clients` overrides | `cert_term_years`, `alert_days`, `max_card_lines`, `card_title`, `card_legal_text`, `logo_path`, `override_enabled`. All nullable. Null means use `app_settings` |
| `campuses.timezone` | Text, required, default `America/Los_Angeles` |
| `campuses.client_id` | Make required. Drop the `client_name` default of "Maersk". Keep the column filled by the existing trigger |
| `campuses` uniqueness | Replace unique(name) with unique(client_id, name) |
| `buildings.client_id` | New, filled from the campus by trigger, so uniqueness can be enforced |
| `buildings` uniqueness | Replace unique(code) with unique(client_id, code). Drop the state default |
| Helper functions | `client_of_building(building)`, `client_setting(building, key)` returning the client's value or the global default, `today_at(building)` returning the local date for the campus time zone |

Functions and views that look a building up **by code** and must change to ID or client + code: `badge_cards` (joins buildings on code), `import_roster` (looks up by code, has the B28 rule), `appointment_conflicts` (returns a code the browser compares), `v_certifications` and views built on it (expose `cert_building` as a code, so add `cert_building_id` and `cert_client_id`). Check every other function for the same pattern before running.

Functions that read global settings and must read the client's value instead: `tg_eval_issue_cert` (term), `v_certifications` and `v_person_status` (alert days), `badge_cards` (max lines), `override_eval` (override allowed).

Functions that use the Pacific time zone setting from script 42 and must use `today_at(building)` instead: `save_appointment`, `reschedule_group`, `respond_appointment`, `respond_group_some`, `save_evals`, `correct_eval`, `record_paper_test`. The check constraints `eval_date <= CURRENT_DATE` and `test_date <= CURRENT_DATE` use the database clock (UTC), which is ahead of every US time zone, so they stay as a loose backstop.

### Script R3: client isolation (R-300 to R-303)

- New helper `can_see_building_rows(building)`: true for non-client roles, and for a Client login only when the building belongs to its client.
- Add that check to the read policies on `certifications`, `evals`, `written_tests` and `badges` (badges need a building reference per card).
- `badge_cards` and `v_person_status`: compute dates and counts per client.
- Storage read policies: a Client login can open a document only if its training record is at one of its client's buildings.
- `import_roster(rows, commit, client)`: new client argument.

### Script R4: Bullhorn

| Object | Purpose |
|---|---|
| `employee_contacts` | employee_id (primary key), email, phone, mobile, bullhorn_status, bullhorn_modified_at, custom jsonb, synced_at, sync_note. Separate table so Client logins can be denied by policy. Read: non-client roles who can see the employee. Write: server only |
| `employees.bullhorn_verified_at`, `employees.needs_review`, `employees.review_reason` | Verified flag and the review flag from R-348 |
| `bullhorn_settings` | Single row: enabled, require_match, custom field list jsonb, last test result. Admin read and write |
| `bullhorn_tokens` | Single row: refresh token and data-center URLs. No access for any browser role. Server only |
| `sync_runs`, `sync_errors`, `sync_state` | Already exist. Use direction `pull_candidates` |
| `employees.source` | Already allows `api` |
| Audit | Server writes must be attributed as "Bullhorn sync" in the activity log, not "SQL editor / system" |

Because `perm()` returns full access when no user is signed in, the server's service-key connection bypasses the permission grid. Keep the server's writes to these tables and to name fields on `employees`, and nothing else.

### Script R5: test data for a second client

A second fake client with two campuses in a different time zone, a building whose code duplicates a Maersk building code, a campus whose name duplicates a Maersk campus name, its own badge text and a 2-year term, about 15 fake people (EIDs 99000051 and up, fictional names), one person who has moved from Maersk to this client with certifications at both, plus one Client login and one Staff login for it. The acceptance tests in Part 3 depend on this.

## 10. Scripts 45 and 46: what the current database has that the first zip did not

Sources: `45_access_levels.sql` and `46_divisions_groups.sql` in the GitHub repo at commit `97fd401` (Dec 3, 2026), and the live Supabase project, which has both applied (40 tables, 90 functions). I read script 45 almost in full and script 46 by its comments and its list of changed objects, and I read six function definitions in the live database.

Script 46 replaces these: `tg_audit`, `tg_user_access_check`, `user_building_ids`, `tg_client_user_check`, `setup_usage`, `admin_delete_setup`, `import_roster`. It adds policies for `divisions` only. It changes no view, no policy on certifications, evals or training records, and not `badge_cards`.

### New and changed objects

| Object | What it is |
|---|---|
| `divisions` | id, name, active, created_at, updated_at. Name is unique |
| `branches` | id, name, active, created_at, updated_at, division_id. Name is unique |
| `user_access` | user_id, level, target_id, created_at. Primary key is all three. Levels: `division`, `branch`, `customer` (an account), `campus` (a group), `location` |
| `app_users.all_customers` | New flag: this user sees every account, including new ones |
| `campuses` | New columns `branch_id` and `standalone`. One group per branch and account (unique on branch_id + client_id). At most one standalone group per account. Group name is still unique across the system |
| `clients` | New column `branch_id`. Name still unique |
| `buildings` | No new columns. **The location code is now unique per group**, not across the system (index `buildings_group_code` on campus_id + code) |

### New functions

**`user_building_ids(user)`** is the new core of access. A user gets a location when:

- they are Admin, or have `all_customers`, or have a `user_access` row that matches the location, its group, its account, its branch, or its division, and
- if they are a Client login, the location's group belongs to their account.

A group's branch is its own `branch_id`, or its account's `branch_id` when the group has none.

**`my_building_ids()`** now returns every location for Admin, otherwise `user_building_ids(auth.uid())` when the user has an active role. **`my_employee_ids()`** is unchanged: employees whose home location is in `my_building_ids()`.

**`setup_usage()`** (Admin) returns, per location, active certification count, employee count, and whether anything references it: certifications, employees, evals, appointments, overrides, training records, transfers or a location-level access pick.

**`admin_delete_setup(level, id)`** deletes one unused row at level `location`, `campus`, `customer`, `branch` or `division`. It refuses with a plain message when anything is tied to the row (for an account: groups, logins, documentation types or access picks).

**`admin_save_user_access(email, full_name, role, active, all, access, client_id)`** (Admin) saves a user and their access picks in one step. `access` is a list like `[{"level":"campus","id":"..."}]`. It requires the login to exist already in Supabase Authentication, refuses to let an Admin remove their own admin access, clears the user's old picks, and saves the new ones. `all` is ignored for Client logins. The old `admin_save_user` still exists and saves group-level access.

On its first run, script 45 copied everyone's old campus access into `user_access`. `user_campuses` is kept but no longer read.

`evaluator_can_see` and the eval results notice also read the new access list.

**Trigger `tg_user_access_check`** checks that the target of a pick exists, that a Client login is never given a branch or division, and that it is only given its own account, or groups and locations inside it. **Trigger `tg_client_standalone_name`** was not read.

**`import_roster`** now accepts an optional group on each row and requires it when a location name exists in more than one group. It still contains the B28 rule.

### What this settles, and what it does not

| Question | Answer |
|---|---|
| Is access by level enforced in the database? | Yes. `user_access` plus `user_building_ids` |
| Are location codes unique per account? | Per group, which is tighter. Done |
| Are group names unique per account? | No. Still unique across the system. In practice names are Branch + Account, so clashes are unlikely |
| Is `user_campuses` still used? | No. Script 45 says it is kept but no longer used. Do not drop it |
| Can a Client login see another account's records for a shared person (R-300)? | **Yes, still open.** `my_employee_ids()` is unchanged, and neither script touches the read policies on certifications, evals, training records or badges. Defect D3 |
| Do functions still look locations up by code alone? | **Yes.** Defects D1 and D2. See below |

### A live defect to fix: badge cards join on location code

`badge_cards` still groups a person's certifications by location code and joins `buildings` on `code` alone. That was safe while codes were unique across the system. Now that two groups can use the same code, a person certified at a location whose code exists in two groups would get duplicate cards with the wrong address, and a person certified at both would have the two merged onto one card. It will not show up until a second account reuses a code. `import_roster` was updated for this. `appointment_conflicts`, `v_certifications` and `v_person_status` were not: they still carry a location as a code. See D1 and D2 in `06_Known_Defects_and_Fixes.md`.

### Effect on the planned scripts in section 9

- **R1** stands.
- **R2** shrinks. Codes per group is done. Keep: account code, time zone on the group, per-account settings, and replacing every code-only lookup with the location ID.
- **R3** stands in full.
- **R4** stands.
- **R5** changes shape: the second test account goes under a different branch, and reuses a location code on purpose.

`role_tests.sql` in the current repo has 29 tests and uses `user_access`. Use that version, not the one in the first zip.

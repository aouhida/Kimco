# Known Defects and Required Fixes

Every defect and gap found in the current app, with the fix the rebuild must include, the prompt that covers it, and the test that proves it. The build prompts point here. Nothing on this list is optional unless marked.

"Confirmed" means I read the code or database object that shows it. Sources: the repo on GitHub at commit `97fd401` (Dec 3, 2026), the live Supabase project, and the live test site.

## Security and data

### D1. Badge cards find a location by its code alone

- **Status:** Confirmed in the live database. Script 46 made location codes unique per group instead of system-wide, and did not update `badge_cards`.
- **What goes wrong:** `badge_cards` groups a person's certifications by location code and joins `buildings` on `code`. When two groups share a code, a person certified at one gets duplicate cards or the wrong address, and a person certified at both gets them merged onto one card. The card number `FL-{EID}-{code}` also stops being unique.
- **Fix:** Group and join by location ID. Carry the location ID through `v_certifications` (`cert_building_id`). Make the card number unique, for example `FL-{EID}-{account code}-{location code}`.
- **Prompt:** 1 (script R2), 7. **Test:** Part 3, "badge with a reused code".

### D2. Other places that treat a location code as unique

- **Status:** Confirmed in the repo for the items named here. None were changed by scripts 45 or 46.
- **Where:** `appointment_conflicts` returns a code and the browser compares codes to decide "same location, no warning". `v_certifications` exposes `cert_building` as a code. `v_person_status.cert_buildings` is a list of codes. The Certified operators grid and the Driver matrix use the code as the column key. Eval result notices store the code.
- **What goes wrong:** Two locations with the same code are treated as one: a double-booking warning is skipped, report columns merge, and filters by location pick up both.
- **Fix:** Use the location ID for every comparison, key and filter. Show the code to people, with the group next to it whenever the user can see more than one group with that code.
- **Prompt:** 1 (script R2), 5, 8. **Test:** Part 3, "reused code in scheduling and reports".

### D3. A Client login can see another account's records for a shared person

- **Status:** Confirmed open. Access is decided per employee by home location (`my_employee_ids`, unchanged). The read policies on certifications, evals, training records and badges only check the employee. Scripts 45 and 46 did not touch them.
- **What goes wrong:** Once an account can see a person, it sees every certification, eval and test record for that person, including ones from another account's locations. It needs a person who has worked at two accounts, so it has not shown up with one account.
- **Fix:** Requirements R-300 to R-303. For Client logins, limit those tables, badge cards, report rows and files to locations in their own account.
- **Prompt:** 1 (script R3). **Test:** Part 3, tests 32 to 34.

### D4. Password content rules are only checked in the browser

- **Status:** Confirmed in the repo. Reuse is checked on the server. Length and character types depend on the Supabase Authentication settings, which I have not seen. The "no name, no email name, no company or account name, no common words" rule runs only in the browser.
- **Fix:** Two layers. First, set the Supabase password policy to 12 or more characters with all four character types. Supabase enforces that on every password change, however it is sent. Second, the set-password and change-password screens send the new password to a server endpoint that checks the word rules and reuse, then changes the password using the caller's own session (not the service key).
- **What is left:** A signed-in user who skips the app and calls the Supabase sign-in service directly is still held to length, character types and nothing else. They could set a strong password that contains their own name. Closing that fully needs a Supabase feature that checks a password before it is changed, and I do not know of one. Low risk. Listed so nobody assumes it is airtight.
- **Prompt:** 0 (sign-in), 10. **Test:** Part 2, Sign-in: "weak password rejected".

### D5. `perm()` grants full access when nobody is signed in

- **Status:** Confirmed, and intentional, so that scripts run from the SQL Editor work. The anonymous role cannot call it.
- **Why it matters now:** The rebuild adds a server that uses the service key. That connection has no signed-in user, so it passes every permission check.
- **Fix:** Keep the function as is. The server uses the service key in exactly three places: creating a login, the Bullhorn sync, and the daily job. Each endpoint first verifies the caller's own session and role. Every other request uses the caller's own session so the database rules apply. List every service-key use in the README.
- **Prompt:** 0 (hard rule 2), 2, 9, 10. **Test:** Part 2, Security.

### D15. Training record edit rules are only in the screen

- **Status:** Confirmed in the repo (`fl_setup.sql`, policies on `written_tests`; `38_test_upload_setting.sql`). Added December 14, 2026.
- **What goes wrong:** The screen shows Edit to Admin only. The database lets any user with `tests` = edit change any field of any record they can see: result, date, type, location. It also does not check that a record's location is one the user can see, or that its documentation type belongs to that location's account.
- **Fix:** In the database, a non-admin update may only attach a file to a record that is waiting for one. On insert and update, check the location is visible to the caller and the documentation type fits the location's account.
- **Prompt:** 1 (script R1), 4. **Test:** file 11, Part C, "Database rules".

### D16. Equipment assignments are readable across accounts

- **Status:** Confirmed in the repo (`fl_setup.sql`, policy "building_equipment read"). Added December 14, 2026. Low risk: the rows hold IDs only.
- **What goes wrong:** Every signed-in user, including a Client, can read which equipment is checked at every location in every account.
- **Fix:** Limit reads to locations the caller can see. In the read-only combos view, show only locations the user can see.
- **Prompt:** 1 (script R3), 2. **Test:** file 12, Part C, "Database".

## Behavior

### D6. Two activity log events are silently dropped

- **Status:** Confirmed in the repo. The app logs "Two-step sign-in" and "Signed out after 30 minutes idle". `log_event` only accepts four names and rejects the rest. The app hides the error. Not rechecked in the live function.
- **Fix:** Add both names to the allowed list. Do not swallow logging errors silently in the new app: report them to the server log.
- **Prompt:** 1 (script R1). **Test:** Part 2, Sign-in: both events appear in the activity log.

### D7. The 30-day file purge only runs when an Admin opens the app

- **Status:** Confirmed in the repo. There is no scheduled job.
- **Fix:** Daily job on the server.
- **Prompt:** 10. **Test:** Part 2, Training records: "held file is purged by the job with no one signed in".

### D8. Adding a user takes two systems

- **Status:** Confirmed on the live site. The Admin must create the login in the Supabase dashboard first.
- **Fix:** One server endpoint creates the login and saves the user and access together.
- **Prompt:** 2. **Test:** Part 2, Admin: "add a user without leaving the app".

### D9. Dashboard card permissions are not stored in the database

- **Status:** Confirmed in the repo. Six card switches fall back to defaults in the browser code until an Admin saves the grid. Display only, no security effect.
- **Fix:** Seed the defaults.
- **Prompt:** 1 (script R1).

## Hard-coded for one account

### D10. Account-specific values in code and defaults

- **Status:** Confirmed in the repo.
- **Where:** The roster import still rejects location code `B28` with a Redlands-specific message (still present in script 46). New groups default to client name "Maersk". The blocked password words include "maersk". The badge statement names Maersk's training program. Locations default to state CA. Every date check uses Pacific time.
- **Fix:** Requirements R-306, R-312, R-326, R-327. Remove the B28 rule. No account, state or time zone in code or defaults.
- **Prompt:** 1 (script R2), 10 (search for leftovers). **Test:** Part 3, "no hard-coded account".

### D11. One certification term and one badge statement for every account

- **Status:** Confirmed on the live Settings page.
- **Fix:** Requirements R-310 to R-315, per-account overrides.
- **Prompt:** 1 (script R2), 2, 7.

### D12. Group names are unique across the whole system

- **Status:** Confirmed in the live index list. Low risk, since a group is named Branch + Account and there is one group per branch and account.
- **Fix:** Optional. Leave as is unless it gets in the way.

## Housekeeping

### D13. Test data outside the agreed range

- **Status:** Seen on the live site. One person has EID 123456. The rule is 99000001 and up.
- **Fix:** Not a rebuild item. Tell the developer. The rebuild starts from the repo's test data, which is clean.

### D14. Leftovers not to build on

- **Status:** Confirmed in the repo.
- **What:** `issue_badge` and `v_badge_card` (older single-card design), `v_attention`, `app_settings.client_view`, `written_tests.expires_on`, the old `user_campuses` table and `admin_save_user` (kept by script 45, no longer used), a "Documents" area in the activity log filter for a table that was removed, and checks in the old front end for database versions that no longer exist.
- **Fix:** Leave the database objects in place. Build no screens on them.
- **Prompt:** 0 (hard rules).

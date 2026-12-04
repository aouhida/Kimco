# Audit report for scripts R1, R2, R3 and R5

Written before the scripts, as prompt 1 asked. Sources: `database/fl_setup.sql` and scripts 34 to 46 (the latest definition of every function and view was extracted and read). Nothing was changed in the existing app, its database, or the `jcarrion1` repository.

## What I found

### Location looked up by code alone (D1, D2)

| Object | Problem | Fix in |
|---|---|---|
| `badge_cards` | Groups and joins `buildings` on code. Card number `FL-{EID}-{code}` | R2: groups by location ID. Number is `FL-{EID}-{account code}-{location code}[-part]` |
| `appointment_conflicts` | Returns a code the browser compares | R2: also returns `building_id` and group name |
| `v_certifications` | `cert_building` is a code only | R2: adds `cert_building_id`, `cert_campus_id`, `cert_client_id`, `home_building_id` |
| `v_person_status` | `count(DISTINCT cert_building)` counts codes | R2: counts IDs, adds `cert_building_ids` |
| `import_roster` | Looks up by code. Has the B28 rule (script 46, about line 268) | R2: B28 removed. New optional account argument and an optional Account column |
| `v_appointments`, `v_eval_log`, `v_records`, `v_building_equipment` | Already carry `building_id` | None needed |
| `v_overrides` | No `building_id` | R2: added |

### Settings that must become per account

`tg_eval_issue_cert` (term), `v_certifications` and `v_person_status` (alert days), `badge_cards` (max lines, title, statement, logo), `override_eval` (override allowed). All now read `client_setting(location, key)`: the account's value, or the Kimco-wide value when the account has none.

### Today's date and the Pacific time zone

`save_appointment`, `reschedule_group`, `respond_appointment` (two places), `save_evals`, `correct_eval`, `record_paper_test` and `tg_employee_status` used `current_date`. Scripts 42 and 44 set `timezone America/Los_Angeles` on eight functions. R2 removes that setting (`ALTER FUNCTION ... RESET timezone`) and uses `today_at(location)`, which uses the time zone of the location's group.

### Defaults tied to one account

`campuses.client_name DEFAULT 'Maersk'` and `buildings.state DEFAULT 'CA'` are dropped by R2.

### Read policies on employee-linked tables

`certifications`, `evals`, `written_tests`, `transfers`, `badges` all used only `employee_id IN my_employee_ids()`. `employees read` used the home location. R3 changes all of them. `badges` had no location column, so R3 adds `building_id`.

### Storage

`documents read` checked only the person. R3 adds: a Client login can open a file only if a training record at one of its locations points to it. `photos read` follows person visibility, unchanged.

## Where document 02, section 9 is out of date

- **Script R2 uniqueness table.** It says to replace unique(code) with unique(client_id, code) on `buildings`. Script 46 already made codes unique per group (and a group belongs to one account), so no change is needed. R2 keeps that rule.
- **`campuses` uniqueness.** Script 46 added a unique index on (branch, account). R2 still replaces unique(name) with unique(account, name), as the document says.
- **R2 function list.** The list is right but incomplete: `tg_employee_status` and `v_overrides` also needed changes, and `v_person_status` needed its alert-day logic rewritten, not only a column.
- **`my_building_ids` and `user_building_ids`** now come from script 45 and 46 (levels: division, branch, customer, campus, location). Section 9 predates them. R3 builds on them and does not change them.
- **R3 is larger than section 9 says** because of the simultaneous-assignment model that was added to the scope: new table `employee_assignments`, `set_assignment()`, and assignment-aware visibility.
- **Roster import** was listed under R3 in section 9 and under R2 in prompt 1. It is in R2.

## Decisions to review

1. **Home plus assignments.** A person keeps one home location. Extra assignments add visibility. The home counts automatically. Setting an assignment inactive removes the account's access to the person but keeps the history.
2. **Staff and Certifiers also see assigned people** at locations they hold. This is a deviation from the old "home location only" rule.
3. **Client logins see records only at their own account's locations**, even for a person they can see. Staff, Certifiers and Admin are not limited this way.
4. **Home location is hidden from a Client login** when the person's home is not in that Client login's own account (in `v_certifications` and `v_person_status`).
5. **Old badges** are matched to a location only when the code in the card number is unique in the whole system. The rest stay empty and are hidden from Client logins. Nothing is deleted.
6. **Password expiry** (`password_status`) still counts days in Pacific time, because a login has no location. Listed as a deviation.
7. **Check constraints** `eval_date <= CURRENT_DATE` and `test_date <= CURRENT_DATE` stay as a loose UTC backstop.
8. **Existing account codes.** R2 makes an account code from the first 3 letters of the name (Maersk becomes `MAE`). The code only affects new card numbers. Rename it before first use if you want something else.

## What was verified, and what was not

Verified on a throwaway local PostgreSQL copy: `fl_setup.sql`, the DC test data and scripts 34 to 46 loaded without errors; R1, R2 and R3 ran without errors and ran twice without errors; all 29 original permission tests passed before and after; R5 loaded twice without errors; 27 new tests (30 to 55) passed.

Not verified: a real Supabase project. The local copy used stand-ins for the `auth` and `storage` schemas, so storage file policies were reviewed by reading, not run. Please run everything in a new Supabase project of your own and tell me the results.

## How to run

In the SQL Editor of your NEW Supabase project, in this order: `fl_setup.sql`, `dc_test_data_A.sql`, create the 4 test logins, `dc_test_data_B.sql`, scripts 34 to 46 in number order, then `R1_small_fixes.sql`, `R2_multi_client_structure.sql`, `R3_assignments_and_isolation.sql`. Run tests 1 to 29 in `role_tests.sql`. Then create the 2 Northwind logins, run `R5_test_data_second_account.sql`, and run tests 30 and up.

`dc_test_data_A.sql` must run before R2 (it uses a campus-name rule R2 changes).

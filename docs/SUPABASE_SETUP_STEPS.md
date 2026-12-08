# Setting up the NEW Supabase project by hand (about 30 minutes)

Project: https://supabase.com/dashboard/project/scxpmywzmqbgdficwwji (your own new project; never run these in the existing Kimco database).

Where: left menu **SQL Editor > New query**. Open each file from `database/` in GitHub (aouhida/Kimco), copy ALL of it, paste, click **Run**. Every file must finish with "Success" before you run the next. If one shows an error, stop and send me the red text.

## A. Base setup (run in this order)
1. `fl_setup.sql`
2. `dc_test_data_A.sql`
3. **Authentication > Users > Add user > Create new user** (tick "Auto Confirm User"), password `Temp#Pass2026!` for all:
   amanda.waller@example.com, lois.lane@example.com, alfred.pennyworth@example.com, maxwell.lord@example.com,
   lara.northwind@example.com, sam.northwind@example.com
4. `dc_test_data_B.sql`
5. `34_...` through `46_...`, in number order (34, 35, 36 ... 46)

## B. Multi-account scripts
6. `R1_small_fixes.sql`
7. `R2_multi_client_structure.sql`
8. `R3_assignments_and_isolation.sql`

## C. Tests 1 to 29, then Northwind, then tests 30 and up
9. Run each block of `role_tests.sql` for tests 1 to 29 ONE at a time. Each block starts with "-- Test N" and states its expected result. Counts only hold before step 10.
10. `R5_test_data_second_account.sql` (needs the two Northwind logins from step 3)
11. Run tests 30 and up the same way.

Note: the test logins must sign in once and change their password before some tests see data. If tests 1 to 21 show 0 rows, run once in the SQL Editor: `update app_users set must_change_password = false;`  (test-only shortcut).

## D. Send me (via the Replit Secrets or Integrations screen, never in chat)
Project Settings > API: Project URL and the **publishable** key. Later: the service-role key and the Bullhorn keys.

Tell me "scripts done" and paste any test whose result differs from "Expected".

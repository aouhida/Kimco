# Setup, Environment and Cutover

Stack decided: Replit for the front end and server, a new Kimco-owned Supabase project behind it.

## 1. What runs where

| Piece | Today | Rebuild |
|---|---|---|
| Front end | Plain JavaScript, one 4,200-line file, hosted on Netlify | React + TypeScript on Replit |
| Server | None | Small Express server on Replit: serves the app, sets security headers, admin user creation, Bullhorn connection, daily jobs |
| Bullhorn | Not connected | Read-only pull of candidate information through the server |
| Database, sign-in, files, live updates | Supabase project in Joe Carrion's organization | New Supabase project in a Kimco-owned organization |
| Code | GitHub `jcarrion1/kimco-fl-cert` (personal, private) | Replit Team Workspace, connected to a Kimco GitHub repo |

## 2. Secrets and settings

Set these in Replit Secrets. Never commit them.

| Name | Where it is used | Secret? |
|---|---|---|
| `SUPABASE_URL` | Browser and server | No. Public by design |
| `SUPABASE_PUBLISHABLE_KEY` | Browser and server | No. Public by design. Row-level security protects the data |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only: admin user creation and the daily job | **Yes.** Never in the browser bundle, logs or code |
| `APP_URL` | Password reset redirect | No |
| `BULLHORN_CLIENT_ID` | Server only | **Yes** |
| `BULLHORN_CLIENT_SECRET` | Server only | **Yes** |
| `BULLHORN_USERNAME` | Server only. The dedicated API user | **Yes** |
| `BULLHORN_PASSWORD` | Server only | **Yes** |

Kept outside Replit, in Kimco's password manager: the Supabase database password, and each Admin's authenticator setup.

Supabase dashboard settings to match the current project:

- Authentication: email + password on. Public sign-ups off. Two-step (TOTP) on. Password minimum 12 characters with upper, lower, number and symbol. Site URL and redirect URL set to the Replit app address.
- SMTP: connect a Kimco mail sender so sign-in and reset emails come from a Kimco address. Until then the built-in sender has a low hourly limit.
- Realtime: on for `notifications`, `appointments`, `appointment_messages` (the setup script does this).
- Plan: Pro before any real data, for daily backups and no auto-pause.

I could not confirm the current project's Authentication settings from the code. Compare them on screen when you create the new project.

## 3. Bullhorn: what to line up

- **A client ID and client secret** for the Bullhorn REST API. These are issued by Bullhorn (through your account team or support), not created in the Bullhorn screens. Ask for a redirect URL to be registered. The server reads the sign-in code from the redirect itself, so the URL does not need to be a working page.
- **A dedicated API user** (for example `svc.forkliftcert`), not a recruiter's login. Give it read access to Candidate and the specific custom fields, and nothing else for this phase.
- **The list of forklift custom fields** on the Candidate record you want pulled, by their Bullhorn field names (for example `customText7`). The builder confirms them against Bullhorn's field metadata.
- **A safe place to test.** A Bullhorn sandbox is best. If you only have production, the pull is read-only, but test with a handful of known candidate IDs first.
- Put the four values in Replit Secrets yourself. Do not paste them into the Agent chat, a prompt or a file.

The Bullhorn refresh token changes on every use and is stored in the database in a table no browser role can read. If sync starts failing with a sign-in error, the usual causes are a changed API user password or a refresh token that was used twice.

## 4. Build order

0. **Download the current repo and agree a freeze.** The zip this package started from is out of date. On GitHub, `jcarrion1/kimco-fl-cert` main is at commit `97fd401` (Dec 3, 2026, pull request 25) and has database scripts through `46`. Download that. Then agree a date with the developer after which changes to the old app stop or are logged, so the rebuild is not chasing a moving target.
1. **Create the Supabase project** in a Kimco organization with at least two owners.
2. **Run the original database scripts** in the SQL Editor, in this order:
   1. `fl_setup.sql`. The last result should say "Setup complete" with 37 tables and 0 tables without row-level security.
   2. `34` through `46`, in number order. Scripts 45 and 46 say to run them before the matching app update, which does not apply to a fresh project.
3. **Load test data:** run `dc_test_data_A.sql`. Create the 4 test logins in Authentication (auto-confirm on, temporary passwords). Run `dc_test_data_B.sql`.
4. **Run the 29 permission tests** in `role_tests.sql`. Each test login must sign in once and change its password first. This proves the starting point is sound before anything changes.
5. **Create the Repl** in the Team Workspace, upload `docs/`, `database/` and `testdata/`, add the Supabase Secrets.
6. **Prompt 0**, then **Prompt 1**. Prompt 1 produces scripts R1, R2, R3 and R5. Review them, run them in that order, then run all permission tests (the original 29 plus the new ones). Do not go on until they pass.
7. **Prompts 2 to 8**, one at a time, testing each.
8. **Prompt 9** (Bullhorn): run script R4, add the Bullhorn Secrets, test with Part 4 of the acceptance tests.
9. **Prompt 10**, then the full acceptance run.

The handoff packet's "Rebuild from scratch" steps stop at `fl_setup.sql`. That leaves out scripts 34 to 44, which the app needs. Run them.

Have someone who reads SQL review scripts R2 and R3 before they run. They change the security rules, and they are the highest-risk part of this build. A mistake there can show one client another client's people.

## 5. Deploy process

- Work in a branch or fork, review, then merge. Do not edit production directly.
- Use a separate Supabase project for development and test. Production gets its own project when real data arrives.
- Database changes: a new numbered SQL file (the rebuild's own scripts are named R1 to R5 so they cannot collide with the original developer's numbering), safe to run more than once, run by hand by an owner, followed by the permission tests.
- Publish from Replit Deployments on purpose after a merge.

## 6. Before the pilot with real people

From the handoff packet, plus what the review found:

- [ ] Name a backup Admin and set up their two-step sign-in.
- [ ] Supabase on Pro with daily backups.
- [ ] Kimco SMTP connected.
- [ ] Ownership of the code, hosting and database in Kimco accounts with two owners each.
- [ ] Test people and test logins removed, real roster loaded through Import roster.
- [ ] Confirm with IT that real Bullhorn Candidate IDs cannot collide with the 99000001 range.
- [ ] All acceptance tests pass on the rebuild, including the cross-client tests in Part 3.
- [ ] Every defect D1 to D11 in `06_Known_Defects_and_Fixes.md` is fixed and has a passing test.
- [ ] Supabase password policy set to 12 or more characters with all four character types (D4).
- [ ] Scripts R2 and R3 reviewed by someone who reads SQL.
- [ ] Bullhorn API user is read-only and its password is in the password manager.
- [ ] Each client's badge statement reviewed and approved for that client.
- [ ] Decide how to handle an associate assigned to two clients at once (see section 9.5 of the requirements).
- [ ] Daily job for file purge is running.
- [ ] Privacy review: the app stores employee names, IDs, photos and test documents. Confirm retention and who at the client may see what.
- [ ] Legal review of the badge authorization statement. The current one cites OSHA and California Title 8 Section 3668 and names Maersk's training program. Sites outside California need different wording.

# Forklift Certification App: Evaluation and Rebuild Package

Prepared December 3, 2026 for Azeddine Ouhida. Version 1.3, updated December 4 after reviewing the live test site, the live database and the current GitHub repo.

## What I reviewed

- The IT Handoff Packet (9 pages, Dec 1, 2026).
- The current GitHub repo, on Dec 4: the commit history, the file list, scripts 45 and 46, the updated permission tests and `CLAUDE.md`. I did not re-read the newer 4,753-line script line by line. I compared it to the zip function by function and read the changed areas on the live site.
- The first repo zip `kimco-fl-cert-main`: `CLAUDE.md`, `HANDOFF.md`, `README.md`, Netlify config, security headers, all 16 SQL files (about 8,400 lines), and the front end (`index.html`, 749 lines, and `app.js`, 4,193 lines).
- The live Supabase project `kimco-fl-cert`, read only, on Dec 3 and again on Dec 4: table list, columns of the new and changed tables, index list, function list, storage buckets, Edge Functions, and the definitions of six access and setup functions. I changed nothing.
- The live test site on Dec 4, signed in as an Admin test login: Dashboard, Reports, Inbox, Employees and one profile, Add employee, Import roster, Training records, Eval calendar, Today's evals, Record eval, Badges, Accounts and locations, Equipment by location, Documentation types, Users and access, Settings. I opened pages and read them. I saved nothing and changed nothing.

Not reviewed: the site as a Staff, Certifier or Client login, the Supabase Authentication settings screens, and the six Claude reference docs (D1 to D8) linked in `HANDOFF.md`. I read the core write paths in `app.js` line by line and the calendar, inbox layout and dashboard card code at a summary level.

## Read this first: the zip was out of date

The zip you first gave me stopped at database script 44. The GitHub repo is at commit `97fd401` (Dec 3, pull request 25, no open pull requests) and matches what is running. I have now read the two scripts the zip was missing, `45_access_levels.sql` and `46_divisions_groups.sql`, and the updated test file.

| | First zip | Current repo and live site |
|---|---|---|
| Main script | 4,193 lines | 4,753 lines |
| Database tables | 37 | 40 |
| Database scripts | Through 44 | Through 46 |
| Permission tests | 21 | 29 |
| Structure | Client, Campus, Building | Division, Branch, Account, Group, Location |
| User access | A list of campuses | Picks at any level, from all accounts down to one location |

What the developer added:

- **Accounts and locations**, one page replacing Clients, Campuses and Buildings, with rename at every level and Excel export and import.
- **Access by level**, enforced in the database.
- **Location codes unique per group** instead of system-wide, so two accounts can both have a B18.
- **Delete for unused setup rows**, guarded by the database.
- **Equipment by location:** copy from another location, Excel export and import.
- **Four more accounts staged:** AC-PRO, Cambro, Hot Topic, TLD.

The developer is building toward multi-account, which fits your direction. The work is careful. It also left three things behind that matter, all now confirmed in the code:

1. **Client isolation is still open (D3).** A client that can see a person sees all of that person's records, including ones from another account.
2. **The badge function still finds a location by code alone (D1).** Now that codes can repeat, the first reused code can produce duplicate badges or a wrong address.
3. **So do the scheduling conflict check and the reports (D2).**

Items 2 and 3 are worth telling the developer about now. They will bite the old app as soon as a second account reuses a location code.

## Defects and how the rebuild handles them

`06_Known_Defects_and_Fixes.md` is new. It lists 14 defects and gaps, D1 to D14, each with what goes wrong, the required fix, the prompt that covers it and the test that proves it. The build prompts now name the defects each phase must fix, three new hard rules guard against them, and the last prompt makes the builder account for each one.

| | Defect | Fixed in |
|---|---|---|
| D1 | Badge cards find a location by code alone | Prompt 1, 7 |
| D2 | Scheduling check and reports treat a code as unique | Prompt 1, 5, 8 |
| D3 | Client login sees another account's records | Prompt 1 |
| D4 | Password word rules only checked in the browser | Prompt 0 |
| D5 | Service key bypasses every permission check | Hard rule, Prompt 10 |
| D6 | Two activity log events silently dropped | Prompt 1 |
| D7 | File purge only runs when an Admin opens the app | Prompt 10 |
| D8 | Adding a user takes two systems | Prompt 2 |
| D9 | Dashboard card permissions not stored | Prompt 1 |
| D10 | Maersk, B28, California and Pacific time hard-coded | Prompt 1, 10 |
| D11 | One certification term and badge statement for all accounts | Prompt 1, 2, 7 |
| D12 to D14 | Minor or housekeeping | Noted, no build work |

One more thing I noticed on the live site: some location addresses and equipment lists look like real Maersk site data carried over from an old spreadsheet. Site addresses are not personal data, so this is likely fine. Worth confirming with the developer that no real employee data has gone in.

## What is in this package

| File | Use it for |
|---|---|
| `00_README_Evaluation_and_Findings.md` | This file. Start here |
| `01_Requirements.md` | The requirements document. What the app does, rule by rule |
| `02_Data_Model_and_API.md` | Tables, views, access rules, server functions, triggers |
| `03_Replit_Build_Prompts.md` | The Replit Agent prompts, in 11 phases, with the defects each phase must fix |
| `04_Acceptance_Tests.md` | 39 permission tests and 107 functional checks, including cross-client, Bullhorn and one per defect |
| `05_Setup_and_Environment.md` | Secrets, what to line up for Bullhorn, build order, deploy process, pilot checklist |
| `06_Known_Defects_and_Fixes.md` | 14 defects in the current app and the fix each needs in the rebuild |

You also need two folders from the original repo, unchanged: `database/` and `testdata/`.

## Bottom line

The app is more complete than the handoff packet suggests, and the database is the strong part. The front end is the weak part. A rebuild is reasonable, and the lowest-risk way to do it is to rebuild the front end on Replit and keep the database design as it is.

**What is solid**

- Security is enforced in the database on all 37 tables. The browser holds only a public key. This is the right design and it is done carefully.
- The rules are specific and well thought out: archive-only data, a locked activity log, permanent Employee IDs, campus scoping, client isolation, Admin two-step sign-in.
- There are 29 written permission tests with expected results.
- Database scripts are numbered, explained in plain words and safe to re-run.
- The live database matches the repo: 37 tables, 15 views, 3 buckets, and all scripts through 44 are applied.

**What is weak**

- The whole front end is one 4,193-line JavaScript file with no framework, no build step and no automated tests. It works, but it is hard for a second person to change safely.
- The app was built step by step with an AI assistant by a non-developer owner. The code still carries workarounds for older database versions that no longer exist.
- Everything sits in one person's accounts. The Supabase organization is "jcarrion@kimco.com's Org".

## Your decisions and what they change

| Decision | What it means for the build |
|---|---|
| Replit front end and server, new Kimco-owned Supabase project | The original SQL and its 29 tests carry over. The all-Replit option is removed from the package |
| Maersk and many other clients | The biggest change. The database needs new scripts before any screen is built. See below |
| Fresh layout | The prompts give the builder design freedom and hold it to the rules and functions |
| Bullhorn pull of candidate information | A read-only connection through the Replit server, with its own prompt, script and tests |

### Many clients: what I found

The first zip was closer to multi-client than it looked, and scripts 45 and 46 went further (see above). Four things stood in the way. The second is now done in the database, with the side effect described in D1 and D2. The first, third and fourth are still open:

1. **A Client login can see another client's records.** Access is decided by an employee's home building. Once a client can see a person, it sees all of that person's certifications, evals and test records, including ones earned at another client's buildings. With one client this cannot happen. With two it will, the first time an associate moves between them. This has to be fixed in the database (requirement R-300).
2. **Building codes and campus names must be unique across the whole system.** Two clients cannot both have a "B18" or a "Redlands". Several database functions look buildings up by code alone, so this is more than a constraint change.
3. **Settings are global.** One certification term, one alert window, one badge statement (which names Maersk's training program), one logo.
4. **Pacific time, California and Maersk are written into code and defaults.**

Section 9 of the requirements covers all four. Section 9 of the data model lists the scripts to write. Prompt 1 has the builder write them before building screens.

One thing I left out of this build on purpose: an associate assigned to **two clients at the same time**. The app gives each person one home building, and that decides who sees them. If dual assignments are common for you, say so now, because it changes the core access rule.

### Bullhorn: what I assumed

- Read only. The app never writes to Bullhorn in this build.
- Pulled: candidate ID, name, email, phone, mobile, status, and a list of custom fields you control from an Admin screen.
- Used in three places: lookup when adding an employee, a refresh button on a person, and a nightly refresh.
- Email and phone go in a separate table that Client logins cannot read.
- The sync never terminates, moves or creates anyone on its own. Terminating voids every certification, so a person stays in control of it.
- Pushing certifications back to Bullhorn, and suggesting new people from placements, are left for later. The tables for both already exist.

### The risky part

Scripts R2 and R3 rewrite security rules that are currently tested and working. The package has the builder write them, but nobody has run them. Have someone who reads SQL review them, and do not build screens until the 29 original tests and the 10 new cross-client tests all pass.

## Findings

### Things the handoff packet gets wrong or leaves out

1. **`fl_setup.sql` is not the whole database.** The packet says a rebuild is "new project, run `fl_setup.sql`". Scripts 34 to 44 add features the app uses: no-show, per-client test upload rule, group evals, Certifier campus check, moving a group, Pacific-time dates, inbox flags and partial group answers. They must be run after it.
2. **The Driver matrix report is already built.** The packet and `CLAUDE.md` list it as the next feature. It is in the code under Reports.
3. **Several features are not mentioned at all:** group evals for up to 12 people, the Today's evals batch screen, eval overrides with Admin approval, scan-later with password confirmation, eval corrections, kudos reactions, file removal with a 30-day hold, the new-hire wizard with camera and photo crop, six dashboard eval cards.
4. **Small errors:** the logo bucket is `app-assets`, not "appassets". The `attachments` table is forklift attachments (Clamp, Forks, Slip Sheet), not file attachments.

### Bugs and gaps in the current app

5. **Two activity log events are silently dropped.** The app logs "Two-step sign-in" and "Signed out after 30 minutes idle", but the database function only accepts four event names and rejects the rest. The app hides the error. Fix by adding the two names in a new script (R1). I saw this in the repo SQL and did not open the live function to confirm it matches.
6. **Password strength is checked in the browser.** The 12-character and character-type rules depend on the Supabase Authentication settings being set the same way. The "no name, no Kimco, no common words" rule exists only in the browser, so a direct API call could skip it. Password reuse is checked on the server.
7. **The 30-day file purge only runs when an Admin opens the app.** There is no scheduled job. A held file could sit well past 30 days.
8. **Adding a user takes two systems.** An Admin has to create the login in the Supabase dashboard first, then add the person in the app. The rebuild prompts fix this with one server endpoint.
9. **`perm()` returns full access when nobody is signed in.** That is on purpose so scripts run from the SQL Editor work, and anonymous users have no rights to call it. It matters for the rebuild: any server code using the service key bypasses the permission grid, so keep that code small.
10. **Six dashboard permission keys exist only in the front end.** The eval cards (`dash_followups`, `dash_schedule`, `dash_my_day`, `dash_waiting`, `dash_ready`, `dash_eval_results`) use defaults in `app.js` until an Admin saves the grid. They only control what is shown, so there is no security impact, but the defaults should be seeded in the database.

### Hard-coded things to know about

11. The roster import rejects building code `B28` with a message specific to Redlands.
12. New campuses default to client name "Maersk". The blocked password word list includes "maersk". The badge statement names Maersk's training program.
13. Buildings default to state CA. All date logic assumes Pacific time. A site in another time zone needs a design change.
14. The certification term is one global setting (3 years). It cannot differ by client or equipment.

Items 11 to 14 are all addressed by the multi-client requirements, except a term that differs by equipment, which is not included.

### Leftovers to drop in the rebuild

15. `issue_badge` and `v_badge_card` are an older single-card badge design. Current screens use `issue_badges` and `badge_cards`.
16. `v_attention`, `app_settings.client_view` and `written_tests.expires_on` are not used by current screens.
17. The activity log screen still lists a "Documents" area for a table that was removed.
18. `app.js` has many checks like "until file 25 is run" for older databases. None apply to a fresh build.

Leave the database objects in place. Removing them is not worth the risk. Just do not build screens on them.

### Open questions for you

0. Can you agree a freeze date with the developer? And download the current repo from GitHub for the Replit upload, since the first zip is out of date.
1. Are associates ever assigned to two clients at the same time? (See above.)
2. Which forklift custom fields on the Bullhorn Candidate record do you want pulled?
3. Do you have a Bullhorn sandbox, or will testing be against production with read-only access?
4. Should a person be addable when Bullhorn has no match? The package defaults to yes, flagged as not verified.
5. Who are the two Kimco owners for the new accounts, and who is the backup Admin?
6. Who will review the two security scripts before they run?

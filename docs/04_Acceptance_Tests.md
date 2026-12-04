# Acceptance Tests

Run these against the test data (50 DC people, 4 test logins). The rebuild is not done until all of them pass.

The expected numbers in Part 1 are for a fresh project loaded from the repo's test data. The live test project has extra rows (51 active people, 15 locations, a fifth login), so numbers there may differ.

Test logins (all `@example.com`):

| Login | Role | Access |
|---|---|---|
| amanda.waller | Admin | Everything, two-step required |
| lois.lane | Staff | Redlands, Hesperia |
| alfred.pennyworth | Certifier | Redlands, linked to evaluator Alfred Pennyworth |
| maxwell.lord | Client | Maersk: Redlands and Mira Loma |

## Part 1: Database permission tests (29)

These come from `database/role_tests.sql` in the current repo, which has the exact SQL. Tests 22 to 24 came with script 45 and tests 25 to 29 with script 46. Each one must have signed in once and changed its temporary password first.

| # | Acting as | Check | Expected |
|---|---|---|---|
| 1 | Staff | Count employees | 38 |
| 2 | Certifier | Count employees | 22 |
| 3 | Client | Count employees | 34 |
| 4 | Client | Count Hesperia employees | 0 |
| 5 | Admin with two-step | Count employees | 50 |
| 6 | Admin without two-step | Count employees | 0 |
| 7 | Client | Insert an employee | Refused |
| 8 | Client | Update employees | 0 rows changed |
| 9 | Staff | Update Mira Loma employees | 0 rows changed |
| 10 | Staff | Change an EID | Error: "The Employee ID cannot be changed after it is created." |
| 11 | Admin | Change an EID | Same error |
| 12 | Admin | Delete an employee | Permission denied |
| 13 | Admin | Delete from the activity log | Permission denied |
| 14 | Admin | Update the activity log | Permission denied |
| 15 | Staff | Count activity log rows | 0 |
| 16 | Staff | Count app users | 1 (their own) |
| 17 | Staff | Update settings | 0 rows changed |
| 18 | Client | Count appointments | 0 |
| 19 | Client | Count notifications | 0 |
| 20 | Staff | Count sync runs | 0 |
| 21 | Not signed in | Read employees | Permission denied |
| 22 | Client limited to 2 locations | Count employees | 2 |
| 23 | Admin | Give a Client login a whole branch | Error: "A client login cannot be given a whole branch. Pick its company or locations." |
| 24 | Admin | Give a Client login All customers | Error: "A client login cannot have All customers." |
| 25 | Staff given the On-Site division | Count employees | 50 |
| 26 | Staff given branch 88 | Count employees | 16 |
| 27 | Admin | Give a Client login a whole division | Same error as test 23 |
| 28 | Staff | Delete a setup item | Error: "Only an admin can delete setup items." |
| 29 | Admin | Delete a location that is in use | Error: "This location is in use, so it can only be turned off." |

These 29 must still pass, with the same numbers, after the rebuild's scripts (R1 to R3) are run.

## Part 2: Functional checks

### Sign-in

- [ ] Wrong password shows "Email or password is not right."
- [ ] A new login is forced to change its password before seeing anything.
- [ ] A password of 11 characters, or one containing "kimco" or the user's name, cannot be saved.
- [ ] Reusing one of the last 5 passwords is refused.
- [ ] Admin is asked for a 6-digit code on every sign-in. First time shows a QR code.
- [ ] After 29 minutes idle a warning appears. At 30 the user is signed out, in every open tab.
- [ ] Signing in and out appears in the activity log. So do "Two-step sign-in" and "Signed out after 30 minutes idle" (D6).
- [ ] **Weak password rejected (D4).** Posting "Kimco2026!abc", or a password containing the user's own name, to the app's password endpoint with a valid session is refused by the server, not only by the screen. Sending an 11-character password straight to the Supabase sign-in service is refused by Supabase.

### Roster

- [ ] Staff sees only Redlands and Hesperia people. Client sees only Redlands and Mira Loma.
- [ ] Adding EID 99000001 again is refused and names the existing person.
- [ ] Adding an EID with letters is refused.
- [ ] The EID field is not editable anywhere.
- [ ] Moving a person to another building adds a line to Building history and keeps their certs Active.
- [ ] Marking a person terminated takes two clicks and voids every cert with reason "Terminated".
- [ ] Rehiring leaves old certs void.
- [ ] Import preview shows New, Building change, Update, No change, Skipped and Error rows correctly for a mixed file. Nothing saves until Import is clicked. Importing the same file twice shows all "No change".
- [ ] A terminated person in the import file is skipped.
- [ ] A photo named `99000005.jpg` attaches to that person. `photo.jpg` shows "No matching EID".

### Training records

- [ ] A test record cannot be saved without Passed or Failed.
- [ ] A record dated tomorrow is refused.
- [ ] With the Client written test set to "Before scheduling" at a building, scheduling a person with no pass on file is refused with a message naming the test.
- [ ] With "Same visit", scheduling works and the appointment shows "Due at visit".
- [ ] With the client set to "Required at the eval", scan-later is refused.
- [ ] With "Certifier can scan later", a different Certifier cannot upload the scan. An Admin can.
- [ ] Admin removes a file with a reason. It disappears for everyone and shows in Removed files as Held. Restore puts it back.
- [ ] A Client with `test_scans` off cannot open a record file, even with the direct link.
- [ ] **Held file is purged by the job with no one signed in (D7).** A file past its hold date is gone after the daily job runs, and shows as Purged.

### Scheduling

- [ ] A Certifier with no access to the person's campus cannot be picked.
- [ ] Scheduling in the past is refused. Scheduling for later today works at 5 PM local time at the campus.
- [ ] A second eval for the same Certifier at a different building at the same time shows a warning and needs a second click.
- [ ] New request appears in the Certifier's inbox within a few seconds without a page reload.
- [ ] Accept, Decline (reason required) and Propose new time each notify the scheduler.
- [ ] Changing the time of an accepted appointment sends it back to Requested.
- [ ] A group of 3 creates 3 appointments and 1 inbox notice. If one person fails a check, none are saved.
- [ ] Proposing a new time for 1 of 3 in a group moves that person out and can accept the other 2 in the same step.
- [ ] No-show cannot be marked before the eval date.
- [ ] A Client login has no Calendar, Inbox or bell.

### Evals and certifications

- [ ] A pass creates a cert expiring 3 years after the eval date.
- [ ] A second pass on the same equipment at the same building marks the first cert Superseded.
- [ ] A fail on a machine voids the active cert for that machine at every building.
- [ ] Recording an eval on equipment not set up at the building is refused.
- [ ] Recording an eval for a terminated person is refused.
- [ ] An eval dated before the passed test date is refused.
- [ ] With overrides off, the override option does not appear.
- [ ] With overrides on, an override needs a 10-character reason and the correct password. The cert shows Pending approval and no badge can be printed. Approve makes it Active. Reject makes it Void with the reason.
- [ ] A saved eval cannot be edited. Correct eval with a reason creates a new row, and the old one shows as Corrected in history.
- [ ] Correcting a pass to a fail voids the cert that pass created.
- [ ] In Today's evals, a row for 2 PM cannot be filled in at 1 PM.
- [ ] Eval results reach the scheduler's inbox, flagged when any machine failed.

### Badges

- [ ] A person certified at 2 buildings gets 2 cards, each with its own building address, both with the same expiry date.
- [ ] A person with 10 lines at one building and a limit of 8 gets "1 of 2" and "2 of 2".
- [ ] Badge print is blocked with a reason for: no photo, not active, no active certs.
- [ ] Printing adds a row to the print history and raises the reprint number.
- [ ] The printed PDF at 100% has 4 cards per letter page with cut and fold lines.
- [ ] A Client sees the certificate with the verification watermark and cannot print unless `certificate_print` is on.

### Dashboard and reports

- [ ] Turning off a tile for Staff in Settings removes it for Staff on the next page load.
- [ ] Tile counts match the lists they open.
- [ ] Each report's Excel export contains only the filtered rows on screen.
- [ ] Driver matrix shows amber for certs inside the alert window and red for expired.

### Admin and audit

- [ ] No screen has a delete button for employees, evals, records, certs or list items.
- [ ] An Admin cannot change their own role or deactivate themselves.
- [ ] **Add a user without leaving the app (D8).** An Admin creates a brand-new login with role and access from Users and access. The person gets a temporary password and must change it at first sign-in.
- [ ] A Client login cannot be given a campus from another client.
- [ ] Every change above appears in the activity log with the right person, old value and new value.
- [ ] A Staff user typing an admin page address directly gets no admin screen and no data.

### Security

- [ ] Response headers include the CSP, HSTS, X-Frame-Options DENY, nosniff and noindex.
- [ ] The built front end contains no service role key. Search the bundle for it.
- [ ] No network requests go to any host other than the app and the backend.
- [ ] Calling a server function directly with a Staff session for an action Staff cannot do is refused.
- [ ] **Service key use (D5).** A code search finds the service key used in three places only: creating a login, the Bullhorn sync, the daily job. Calling each of those endpoints as Staff, as Client and with no session is refused.

## Part 3: Many clients

Needs the second test client from script R5: a different time zone, a building code and a campus name that duplicate Maersk ones, its own badge text, a 2-year term, and one person who moved from Maersk to it with certifications at both.

### Database permission tests (add to `role_tests.sql`)

| # | Acting as | Check | Expected |
|---|---|---|---|
| 30 | Maersk Client login | Count employees whose home building is at the second client | 0 |
| 31 | Second client's Client login | Count employees at Maersk buildings | 0 |
| 32 | Second client's Client login | Certifications of the moved person at Maersk buildings | 0 |
| 33 | Second client's Client login | Evals and training records of the moved person at Maersk buildings | 0 |
| 34 | Maersk Client login | The moved person (now at the second client) | Not visible at all |
| 35 | Staff with only Maersk campuses | Count employees at the second client | 0 |
| 36 | Staff with campuses at both clients | Certifications of the moved person | All of them, both clients |
| 37 | Any Client login | Read `employee_contacts` | 0 rows |
| 38 | Admin | Give a Client login a campus of the other client | Refused |
| 39 | Any browser role | Read `bullhorn_tokens` | Permission denied |

### Functional checks

- [ ] A building with the same code can be added under each client. The same campus name can be added under each client.
- [ ] Roster import for the second client puts people in that client's building, not the Maersk building with the same code.
- [ ] A pass recorded at the second client expires in 2 years. A pass at Maersk on the same day expires in 3.
- [ ] Changing a client's term does not change existing certifications.
- [ ] A badge for the second client shows that client's title, statement and logo. A Maersk badge shows Maersk's.
- [ ] The moved person's badge at the second client lists only equipment certified there, with dates taken only from those certifications.
- [ ] At 10 PM Pacific, scheduling "today" works for a Pacific campus and the date shown for an Eastern campus is tomorrow.
- [ ] A user with one client sees no client picker. A user with two sees it, and every list, report and export follows it.
- [ ] Turning a client off hides it from pickers and blocks new appointments there. Its history still shows in reports for Admin.
- [ ] The Add client wizard produces a client that can be scheduled against without touching any other screen.
- [ ] **No hard-coded account (D10).** A search of the code and default data finds no "Maersk", no "B28", no hard-coded state and no hard-coded time zone. Importing a roster row for a location coded B28 works.
- [ ] **Badge with a reused code (D1).** With code B18 in two groups: a person certified only at the first gets one card with the first location's address. A person certified at both gets two cards, each with its own address and its own card number.
- [ ] **Reused code in scheduling and reports (D2).** A Certifier booked at B18 in one group and B18 in the other at the same time gets the double-booking warning. Certified operators and Driver matrix show two separate B18 columns, labeled with their groups. Filtering by one does not include the other.
- [ ] A new password containing any active client's name is refused.

### Structure and access by level

- [ ] Adding a location row with a new division, branch and account creates each level once and names the group Branch + Account.
- [ ] A location with certifications shows Turn off and no Delete. An unused one shows Delete.
- [ ] Deleting an unused branch through the server function works. Calling it for one in use is refused.
- [ ] Exporting locations to Excel, changing one address and importing shows a preview with exactly one change. Nothing saves before Apply.
- [ ] Checking a branch for a user gives them every location under it, including one added afterward.
- [ ] Checking a single location for a Client login shows them only people at that location.
- [ ] A Client login cannot be given a division, a branch, or anything from another account.
- [ ] "What this person sees" matches the number of locations that user can actually open after signing in.
- [ ] Copy from another location adds that location's equipment and removes nothing.
- [ ] Require new password forces that user to set a new one at next sign-in.

## Part 4: Bullhorn

Run against test or sandbox credentials.

- [ ] Test connection succeeds and shows which data center was discovered.
- [ ] Add employee with a valid Bullhorn ID shows the name, email and phone from Bullhorn before saving.
- [ ] A Bullhorn ID that does not exist shows a clear message. With "require match" on, the add is blocked. With it off, the person is added and flagged "Not verified in Bullhorn".
- [ ] Name search returns candidates and picking one fills the form.
- [ ] Changing a candidate's name in Bullhorn, then running the sync, updates the app and writes an activity log entry attributed to the Bullhorn sync.
- [ ] A candidate made inactive in Bullhorn is flagged for review. They are not terminated and their certifications are untouched.
- [ ] Every sync appears in the run list with counts. A forced failure on one record appears in the error list and can be marked fixed.
- [ ] Two sync runs cannot start at the same time.
- [ ] Running the sync twice in a row works (proves the new refresh token was saved).
- [ ] With Bullhorn secrets removed, the app still works and Admin sees "not connected".
- [ ] A Client login sees no email or phone anywhere, including exports and prints.
- [ ] No Bullhorn host, token or credential appears in browser network traffic or the front end bundle.
- [ ] The app made no write calls to Bullhorn (check the API user's activity in Bullhorn).

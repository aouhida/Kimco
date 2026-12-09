# Dashboard Tab: Technical Requirements and Replit Prompt

Written December 9, 2026 from the live test site (signed in as an Admin) and from the code in the repo (`renderDashboard`, `dashExtras`, the filter picker, and the database view `v_person_status`).

Everything on the page is read-only, so the whole page was reviewed live. One card did not show because of who I was signed in as: **My day** only appears for a login that is set up as a certifier. That card is specified from the code.

This expands requirements R-160 to R-163. Part A is the spec. Part B is the prompt to paste into Replit Agent. Part C is the checklist.

Terms: Location = `buildings`, Group = `campuses`, Certifier = `evaluators`, "card" = the forklift badge.

---

## Part A. Technical requirements

### A1. What the page is

The landing page after sign-in. It answers three questions for the locations the user can see: where certifications stand, what needs attention, and what evals are coming.

Help line: "Where certifications stand right now for the groups you can see. Recert dates match the expiration printed on each person's badge."

- **DASH-01** The page needs the `dashboard` permission.
- **DASH-02** Every tile and section has its own permission key, set per role in Roles and permissions. A piece that is off for the role is not drawn at all, and the layout closes up around it.
- **DASH-03** The page only reads. Nothing on it changes data, except actions taken inside the shared appointment dialog (A6).
- **DASH-04** All counts cover only people and evals the database lets the user see. The page adds its filter on top. It never widens what the user can see.

Order on the page, top to bottom:

1. Filter bar and Print
2. Tiles
3. Follow-ups by certifier (full width)
4. A row of up to four small cards: My day, Waiting on me, Ready to schedule, Evaluator results
5. Eval schedule (full width)
6. Recert coming up (two thirds) beside Last 30 days (one third)

### A2. Filter bar

- **DASH-10** Three pickers: **All branches**, **All groups**, **All locations**. Each opens a list of checkboxes, so more than one can be ticked. Nothing ticked means "all".
- **DASH-11** The lists only hold branches, groups and locations the user can see.
- **DASH-12** The pickers narrow each other: ticking a branch limits the groups list, and ticking a group limits the locations list.
- **DASH-13** The filter applies to every tile and section on the page at once, and they all repaint when it changes.
- **DASH-14** A person is counted under their **home location**. An appointment or eval is counted under the location where it takes place.
- **DASH-15** A **Print** button sits at the right of the bar (A9).

### A3. Tiles

Eight tiles. Each shows a big number, a label, and a thin bar showing that number as a share of active employees. Every tile counts **active employees only**, inside the current filter.

| Tile | Counts people who | Color | Click opens | Permission |
|---|---|---|---|---|
| Active employees | Are active on the roster | Neutral | Nothing | `dash_kpi_active` |
| Current | Hold a valid card that is not due within the alert window | Green | Nothing | `dash_kpi_current` |
| Recert due (N days) | Hold a card that expires within the alert window | Amber | Reports, Recert due and expired | `dash_kpi_due` |
| No active certs | Are not certified on anything | Red | Reports, Gaps, "no certs" filter | `dash_kpi_nocert` |
| Expired equipment | Have at least one piece of equipment expired | Red | Reports, Recert due and expired, "expired" filter | `dash_kpi_expired` |
| Missing required test | Have no passed required test on file | Amber | Reports, Gaps, "test" filter | `dash_kpi_test` |
| Missing photo | Have no badge photo | Amber | Reports, Gaps, "photo" filter | `dash_kpi_photo` |
| Badge never printed | Are certified but have never had a badge printed | Neutral | Reports, Gaps, "print" filter | `dash_kpi_print` |

- **DASH-20** N in "Recert due (N days)" is the `alert_days` setting (30 on the test site).
- **DASH-21** Current, Recert due and No active certs come from one status per person, so the three always add up to Active employees. The status is worked out in the database (`v_person_status.cert_status`): no active certification lines means "No active certs"; otherwise, card expiry within `alert_days` means "Recert due"; otherwise "Current". Do not recompute it in the browser.
- **DASH-22** The other four tiles overlap with those three and with each other. A person can be Current and also Missing photo.
- **DASH-23** "Required test" means a passed test of a type marked as required before an eval.
- **DASH-24** Hovering or focusing a tile shows what it counts and the share, for example: "No badge photo on file. 15 of 59 active employees (25%)." The Active employees tile shows only "Everyone active on the roster."
- **DASH-25** A click carries the dashboard's current filter into the report, so the report opens on the same people.
- **DASH-26** A tile is only clickable if the user has the matching report permission (`report_due` or `report_gaps`). Without it the tile still shows its number but does nothing.

### A4. Follow-ups by certifier

Loose ends on people who were evaluated, grouped under the certifier who did each person's **most recent** eval. For a certifier login the title is "My follow-ups" and only their own row shows.

- **DASH-30** Shown when `dash_followups` is on. A certifier role with no certifier record linked to their login does not get the card.
- **DASH-31** The badge next to the title counts people with at least one open item.
- **DASH-32** A window picker: Evaluated in last 7 days, last 30 days (default), last 90 days, any time. A person is included when their most recent eval falls inside the window. Next to it: "Each person counts toward the certifier on their most recent eval."
- **DASH-33** Most recent eval means the latest eval date. When two fall on the same date, the one entered later wins.
- **DASH-34** Table columns: Certifier, Evaluated (people in the window), then four open-item counts:

| Column | A person counts when |
|---|---|
| Missing photo | No badge photo |
| Missing required test | No passed required test |
| Test scan owed | They have a test saved with "scan to follow" and no file attached yet |
| Badge not printed | Certified, and no badge has ever been printed |

- **DASH-35** Rows are sorted with the signed-in user's own certifier row first, marked "(me)", then by name.
- **DASH-36** A certifier name and every non-zero count is a link. Clicking a name lists that certifier's people with anything open. Clicking a count lists only people with that item open. The chosen row is highlighted.
- **DASH-37** The list under the table is headed "{Certifier} · {Anything open, or the item} · N people". Each line: name, home location, eval date, and a tag for each open item. Up to 50 lines, then "+N more". Clicking a line opens the person on the Employees page.
- **DASH-38** Empty states: "No one evaluated in this window." for the table, "Nothing open. Nice." for a list, and "Click a certifier or a number to see the names." before anything is picked. For a certifier login their own list is open from the start.

### A5. The four small cards

Each has a title and a count badge. They sit in one row on a wide screen and stack on a phone.

**My day** (`dash_my_day`)

- **DASH-40** Only for a login linked to a certifier record, with calendar access.
- **DASH-41** Lists today's evals assigned to that certifier, in time order, leaving out canceled and declined ones. This card ignores the page filter: it is the certifier's own day.
- **DASH-42** Empty: "No evals on your calendar today."

**Waiting on me** (`dash_waiting`)

- **DASH-43** Needs calendar access. Never shown to Clients.
- **DASH-44** Lists open appointments that need this user's answer:
  - Status Requested and assigned to the user's certifier record: "accept or decline".
  - Status New time proposed, for a user who can schedule, and who either made the original request or is an Admin: "answer the new time".
- **DASH-45** Up to 25 lines, then "+N more. See the Inbox." Empty: "Nothing waiting on you. Nice."

**Ready to schedule** (`dash_ready`)

- **DASH-46** Needs calendar access. Never shown to Clients.
- **DASH-47** Lists active, certified people whose card expires within the chosen window and who have **no open appointment** (Requested, Accepted or New time proposed). Soonest first.
- **DASH-48** Window picker: Due in 30, 60 (default) or 90 days, with the note "No eval booked yet".
- **DASH-49** Each line: name, home location, expiry date, days-left tag. Up to 25 lines, then "+N more. See Reports > Recert due." Empty: "Everyone due in this window has an eval booked." Clicking a line opens the person on the Employees page.

**Evaluator results (last 30 days)** (`dash_eval_results`)

- **DASH-50** A table per certifier: Evals, Passed (green), Failed (red), Pass rate as a whole percent. Most evals first. The badge is the total number of evals.
- **DASH-51** Evals brought in by the original data migration are left out.
- **DASH-52** Empty: "No evals recorded in the last 30 days."

**Lines for appointments** (My day and Waiting on me) read: time, the day if it is not today, employee name, location, certifier, a status tag, and the hint text. Clicking one opens the shared appointment dialog (A6).

### A6. Shared pieces the cards use

- **DASH-55** Clicking an appointment line opens the same appointment dialog as the Eval calendar (file 07), with the same actions and the same permission rules. When the dialog closes after a change, the cards reload.
- **DASH-56** Days-left tag, used on every due list: over 30 days is plain gray text "N days"; 30 or fewer is amber "N days"; past due is red "N days overdue".
- **DASH-57** "Calendar access" means: not a Client, and has `calendar` or `schedule`, or is linked to a certifier record.

### A7. Eval schedule

A count of appointments per certifier, by status, for a day, week or month (`dash_schedule`, needs calendar access, never shown to Clients).

- **DASH-60** Controls: Day / Week / Month (default Week), previous, Today, next, and a label for the range ("Dec 7 to Dec 13, 2026", a month name and year, or a single day). Weeks start on the same day as the Eval calendar.
- **DASH-61** Table columns: Evaluator, Requested, Accepted, New time proposed, Completed, Canceled / no-show, Total. Canceled, no-show and declined all count in the "Canceled / no-show" column. Zeros are shown grayed.
- **DASH-62** The user's own certifier row comes first, marked "(me)", then by name. With more than one row, a totals row "All evaluators" closes the table.
- **DASH-63** The badge next to the title is the total appointments in the range, inside the filter.
- **DASH-64** For users with `report_due`, a chip at the right reads "N recert due in this range": active, certified people whose card expires inside the range. It turns to a quiet "done" style when N is 0.
- **DASH-65** Clicking a row opens the Eval calendar on the same view, date, and filter, with that certifier selected. Under the table: "Click an evaluator to open the calendar for them."
- **DASH-66** Empty: "No evals in this range." A failed load shows the error inside the card, and the rest of the page keeps working.

### A8. Recert coming up, and Last 30 days

**Recert coming up** (`dash_recert_list`)

- **DASH-70** Window picker: Next 30 days, 60 days, 90 days (default), 6 months, 12 months. Beside it: "N people".
- **DASH-71** Lists active, certified people whose card expires within the window, soonest first, including anyone already overdue. Up to 200 rows.
- **DASH-72** Columns: Name (Last, First), EID (a link to the person), Home, Cert locations (every location they hold an active certification at), Card expires, Days left (the tag in DASH-56).
- **DASH-73** Clicking a row opens the person on the Employees page. Empty: "Nobody is due in this window."
- **DASH-74** Unlike Ready to schedule, this list includes people who already have an eval booked.

**Last 30 days** (`dash_activity`)

- **DASH-75** Four figures: evals recorded, passed (green), failed (red), and people who had a badge printed in the last 30 days.
- **DASH-76** A link "See eval activity report" opens Reports on the Eval activity tab. Shown only with `report_activity`.
- **DASH-77** When only one of these two sections is on for the role, it takes the full width.

### A9. Print

- **DASH-80** Print produces a clean page titled "Dashboard" with the filter in use, the tiles, Recert coming up (with its window and count in the heading), and Last 30 days. Links and buttons are stripped. Sections the role cannot see are left out.
- **DASH-81** The eval cards, Follow-ups and Eval schedule are not printed.
- **DASH-82** Each print is written to the activity log as "Printed dashboard".

### A10. Permissions summary

| Piece | Key | Staff | Certifier | Client |
|---|---|---|---|---|
| Page | `dashboard` | on | on | on |
| Tiles: Active, Current, Recert due, No active certs, Expired | `dash_kpi_*` | on | on | on |
| Tiles: Missing test, Missing photo, Badge never printed | `dash_kpi_test`, `_photo`, `_print` | on | on | off |
| Recert coming up | `dash_recert_list` | on | on | on |
| Last 30 days | `dash_activity` | on | on | off |
| Follow-ups | `dash_followups` | on | on (own only) | off |
| My day | `dash_my_day` | off | on | off |
| Waiting on me | `dash_waiting` | on | on | off |
| Ready to schedule | `dash_ready` | on | off | off |
| Evaluator results | `dash_eval_results` | off | off | off |
| Eval schedule | `dash_schedule` | on | on | off |

Admin sees everything. The four calendar cards (My day, Waiting on me, Ready to schedule, Eval schedule) are never shown to a Client, whatever the grid says.

### A11. Where the rebuild must differ from the current app

| Current app | Rebuild |
|---|---|
| Filter is branch, group, location | Add **Account** in front (R-320): account, then branch, group, location. A user with one account never sees the account picker. Remember the last choice per user |
| With several accounts in view, tiles are one blended total | With "All accounts" chosen, keep the blended tiles but add a small per-account breakdown under them (account name, active, current, recert due, no active certs). Clicking an account sets the filter to it |
| Filtering matches people to locations by group name and location code | Filter by location ID. Codes repeat across groups (defect D2). Wherever a location code is shown (lists, Home, Cert locations), show the group with it when the filter covers more than one group |
| Six card switches (My day, Waiting on me, Ready to schedule, Evaluator results, Eval schedule, Follow-ups) are not stored in the database until an Admin saves the grid; the browser falls back to built-in defaults | Seed them in the database (defect D9, script R1). The app reads permissions from the database only, with no built-in fallback |
| A Client login can be shown counts that include another account's records for a shared person (defect D3) | Fixed in the database by script R3. Add nothing in the browser to work around it, and test it (Part C) |
| "Recert due (30 days)" label uses the one global setting | Read the alert window from settings. If it later becomes a per-account setting, the label follows the account in the filter |
| The page downloads the full person list and the whole eval history to work out Follow-ups | Fine at today's size. Build the Follow-ups data behind one function so it can move to a database view ("latest eval per person") without touching the card. Flag this to me if the page takes more than 2 seconds on test data |
| If the appointment load fails, Waiting on me and Ready to schedule show as empty with a friendly "nothing waiting" message | Show the error in the card. Never show "nothing to do" when the load failed |
| Nothing refreshes until the page is reloaded | Refetch the appointment cards when the window regains focus, and after any change made in the appointment dialog |
| Tiles explain themselves only on hover | Hover does not exist on a phone. Add an info control on each tile that works by tap and by keyboard |
| Dates and "today" come from the browser's clock | Use the app time zone setting (see defect D10) for "today", week ranges and days left, so a user in another zone sees the same numbers |
| The whole page is two functions | Separate components (Part B) |

---

## Part B. Prompt for Replit Agent

```
Build the Dashboard page. It is the landing page after sign-in. The full spec is docs/10_Dashboard_Spec_and_Prompt.md, Part A. Every requirement there (DASH-01 to DASH-82, and sections A10 and A11) is in scope. Read it first, along with requirements R-160 to R-163 and R-320 in docs/01_Requirements.md, defects D2, D3 and D9 in docs/06_Known_Defects_and_Fixes.md, and docs/07_Eval_Calendar_Spec_and_Prompt.md for the appointment dialog. The old app's renderDashboard and dashExtras functions in app/app.js, and the view v_person_status in database/fl_setup.sql, are a behavior reference only. Do not copy their structure or layout.

STRUCTURE
Build these as separate React components with typed props:
- DashboardPage: owns the filter and lays out the sections.
- ScopeFilter: account, branch, group, location multi-select pickers. Shared with Reports, Employees and the Eval calendar. It returns a set of location IDs.
- KpiTiles and KpiTile.
- FollowUpsCard, MyDayCard, WaitingOnMeCard, ReadyToScheduleCard, EvaluatorResultsCard, EvalScheduleCard, RecertComingUpCard, Last30DaysCard.
- DaysLeftTag and AppointmentLine: shared.
- Reuse, do not rebuild: the appointment dialog from the Eval calendar, the print layout, and the activity log call.
Put every count and grouping in pure functions in one module (for example dashboardMath.ts) that take rows and a filter and return numbers. Unit test that module. The components only display.

DATA
- People: v_person_status. Use its cert_status, days_left, expires_on, active_lines, expired_lines, has_photo, has_test, last_printed and bldg_list as they come. Do not recompute status in the browser.
- Evals, last 30 days: v_eval_log filtered by eval_date.
- Follow-ups: the most recent eval per person from v_eval_log, and written_tests where scan_pending is true and file_path is null. Keep this behind one function so it can move to a database view later.
- Appointments: v_appointments. Open ones (requested, accepted, proposed) for Waiting on me and Ready to schedule; today's for My day; the chosen range for Eval schedule.
- alert_days from app_settings.
- Use TanStack Query. One query per data set, shared by the cards that need it. Do not fetch the same data once per card.
- Fetch only the data for cards the role can see.

RULES THAT ARE EASY TO GET WRONG
1. Every tile counts active employees only, inside the filter. Current plus Recert due plus No active certs must equal Active employees.
2. A person is filtered by home location. An appointment or eval is filtered by where it happens. Filter by location ID, never by code or name.
3. A tile or card that is off for the role is not rendered and its data is not fetched. Read permissions from the database only.
4. A tile only links to a report when the user has that report's permission. The link carries the current filter into the report.
5. Follow-ups: each person belongs to the certifier on their most recent eval, ties broken by the later entry. A certifier login sees only their own row.
6. Waiting on me has two different cases with two different hints. A New time proposed appointment waits on the person who requested it, or an Admin, not on every scheduler.
7. Ready to schedule leaves out anyone with an open appointment. Recert coming up does not.
8. My day ignores the page filter. Everything else follows it.
9. The four calendar cards never render for a Client, whatever the permission grid says.
10. Evaluator results and Last 30 days leave out evals with source "migration".
11. Canceled, no-show and declined all count in one column of the Eval schedule.
12. A failed load shows an error inside that card. It never shows an empty-state message, and it never takes down the rest of the page.
13. "Today", week ranges and days left use the time zone setting, not the browser's.

LAYOUT
You have freedom on the look, as long as the order of sections in A1 holds and the numbers are the first thing the eye lands on. Tiles wrap to two per row on a phone. The four small cards stack on a phone. Wide tables scroll sideways inside their card, not the page. Show a skeleton while each card loads, so the page does not jump.

ACCESSIBILITY
Tiles that link are real links or buttons with a text label that includes the number. Color is never the only signal: tags carry text, and passed and failed columns have headers. The tile explanation is reachable by keyboard and by tap. Tables have proper headers.

WHEN DONE
Run the checks in Part C and tell me which pass. List anything in Part A you did not build.
```

---

## Part C. Acceptance checks

Run against the test data. Sign in as each role where the check names one.

Page and filter

- [ ] A user without `dashboard` cannot reach the page by menu or by address.
- [ ] The pickers list only branches, groups and locations the user can see.
- [ ] Ticking one group changes every tile and section on the page. Clearing it restores them.
- [ ] Ticking two locations gives counts equal to the two locations filtered one at a time, added together.
- [ ] A user with one account does not see the account picker. A user with two does, and the choice is remembered after signing out and back in.

Tiles

- [ ] Current + Recert due + No active certs = Active employees, with no filter and with a filter.
- [ ] Terminating a test person lowers Active employees by one and removes them from every other tile.
- [ ] The Recert due label shows the alert window from settings. Changing the setting changes the label and the count.
- [ ] Each tile's explanation shows on hover, on keyboard focus, and by tap on a phone.
- [ ] Clicking Missing photo opens Reports, Gaps, filtered to photo, with the same location filter and the same count.
- [ ] With `report_gaps` off for the role, the gap tiles show numbers but do not link.
- [ ] Turning one tile off for a role removes it for that role and leaves the rest.

Follow-ups

- [ ] A person evaluated by certifier A, then later by certifier B, counts under B only.
- [ ] Changing the window from 30 days to 7 days drops people whose last eval was more than 7 days ago.
- [ ] Clicking a certifier name lists their people with anything open. Clicking a count lists only that item.
- [ ] Saving a test as "scan to follow" with no file adds one to Test scan owed. Attaching the file removes it.
- [ ] A certifier login sees "My follow-ups" with only their own row, and their list already open.
- [ ] Clicking a name opens that person on the Employees page.

Small cards

- [ ] My day shows for a certifier login with an eval today, lists it in time order, and leaves out a canceled one. It does not show for Staff.
- [ ] A Requested appointment appears in Waiting on me for its certifier with "accept or decline", and for nobody else.
- [ ] A New time proposed appointment appears for the user who requested it and for an Admin, and not for another Staff user.
- [ ] Accepting from the dialog removes the line from Waiting on me without a page reload.
- [ ] Booking an eval for someone in Ready to schedule removes them from that card. They stay in Recert coming up.
- [ ] Evaluator results pass rate matches passed divided by evals, and migrated evals are not counted.

Eval schedule

- [ ] Day, Week and Month each show the right range label, and previous, Today and next move it.
- [ ] Row totals and the "All evaluators" row add up. A canceled, a no-show and a declined appointment all land in the last status column.
- [ ] Clicking a certifier opens the Eval calendar on the same view, date and filter with that certifier picked.
- [ ] The "recert due in this range" chip matches the number of people whose card expires inside the range.

Recert coming up, Last 30 days, Print

- [ ] The list is sorted soonest first, shows overdue people in red, and the count matches the rows.
- [ ] Changing the window changes the list and the count.
- [ ] With only one of the two sections on for a role, it takes the full width.
- [ ] Print shows the filter, tiles, Recert coming up and Last 30 days, and nothing else. An entry "Printed dashboard" appears in the activity log.

Roles and accounts

- [ ] A Client sees the page, the five status tiles and Recert coming up, and none of the four calendar cards, even with those switched on in the grid.
- [ ] A Client's numbers include only their own account's people and certifications, for a person who also works at another account (D3).
- [ ] On a fresh database, with the permission grid never saved, each role sees the cards listed in A10 (D9).
- [ ] With location code B18 in two groups, filtering to one of them counts only that one's people (D2).
- [ ] With "All accounts" chosen, the per-account breakdown adds up to the tiles.

Failure handling

- [ ] With the appointments request blocked, the calendar cards show an error, the tiles and Recert coming up still work, and no card says "nothing waiting".
- [ ] A user in a different time zone from the account sees the same Ready to schedule list and the same days left.

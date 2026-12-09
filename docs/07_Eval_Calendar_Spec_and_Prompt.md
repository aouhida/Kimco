# Eval Calendar: Technical Requirements and Replit Prompt

Written December 8, 2026 from the live test site (signed in as an Admin, Week, Day and Month views, one group eval opened in the reading pane) and from the calendar code in the repo (`renderCalendar`, `scheduleModal`, `apptDetail`). I opened screens and read them. I saved nothing.

This expands requirement R-120 and the calendar line in Prompt 5. Part A is the spec. Part B is the prompt to paste into Replit Agent. Part C is the checklist.

Terms: Location = `buildings`, Group = `campuses`, Certifier = role stored as `evaluator`.

---

## Part A. Technical requirements

### A1. Page layout

Three columns on a desktop, like an email calendar.

| Area | Contents |
|---|---|
| Toolbar (top) | View switch (Day, Week, Month). Previous, Today, Next. Range label. Filters: Branch, Group, Location, Certifier, Status. "Everyone / Only me" switch when the signed-in user is a Certifier. Print. Schedule eval (schedulers only) |
| Legends (under toolbar) | Status colors. Certification type badges. Certifier color dots, shown only when more than one Certifier has evals in view |
| Warning bar | "N evals double-booked in this range", shown only when N > 0 |
| Left rail | Mini month for jumping to a day. "Needs your answer" list with a count |
| Center | The calendar grid |
| Right pane | Eval details for the selected eval. Hidden until one is selected. Has a Close button |

- **CAL-01** Default view is Week on screens wider than 720px and Day on narrower screens.
- **CAL-02** The page remembers view, date, filters and the selected eval while the user moves around the app in the same session.
- **CAL-03** At 1000px and below, the reading pane drops below the grid and the page scrolls to it when an eval is selected. At 720px and below, Day and Week show a simple list per day instead of the time grid.
- **CAL-04** Weeks start on Monday.

### A2. Data

- **CAL-10** Appointments come from the view `v_appointments`, filtered by `appt_date` between the first and last day shown, ordered by date then time. The database decides which rows the user may see. Client logins get none and never see this page.
- **CAL-11** Fields used: id, group_id, employee_id, first_name, last_name, bullhorn_id (the EID), building_id, building (location code), campus (group name), evaluator_id, evaluator, appt_date, appt_time, duration_min, status, proposed_date, proposed_time, cert_type_id, cert_type, config_ids, notes, due_at_visit, requested_by_name, message_count. Confirm the exact column list against the view before coding.
- **CAL-12** Recert-due markers come from `v_person_status`: active people with at least one active certification whose `expires_on` falls in the range. Loaded only when the user has the `report_due` permission.
- **CAL-13** "Needs your answer" is a second query: `v_appointments` with status `requested` or `proposed`, `appt_date` today or later, ordered by date and time, limit 150. It is not limited to the range on screen.
- **CAL-14** Month view loads the full weeks that cover the month (Monday of the first week through Sunday of the last).

### A3. Statuses and colors

| Status | Label | Color | Counts as open |
|---|---|---|---|
| requested | Requested | Amber | Yes |
| accepted | Accepted | Green | Yes |
| proposed | New time proposed | Orange | Yes |
| completed | Completed | Blue | No |
| canceled | Canceled | Gray | No |
| no_show | No-show | Gray | No |
| declined | Declined | Red | No. Not in the legend |

- **CAL-20** The Status filter defaults to "Open (requested, accepted, proposed)". Other choices: All statuses, then each status.
- **CAL-21** Every color is paired with a text label somewhere on the block or its tooltip. Color is never the only signal.
- **CAL-22** Certification type badges use the icon and color stored on `cert_types`.
- **CAL-23** Each Certifier gets a stable color dot from a fixed palette of 10, by their position in the Certifier list.
- **CAL-24** Evals assigned to the signed-in Certifier have a distinct outline ("mine").

### A4. Time grid (Day and Week on wide screens)

- **CAL-30** Hours run 6 AM to 6 PM by default. The grid stretches earlier or later, to midnight at most, when an eval in view falls outside that.
- **CAL-31** Each hour row is a fixed height. A block's top and height come from its start time and length. A block is never drawn shorter than 30 minutes' worth.
- **CAL-32** Overlapping blocks in the same column sit side by side in lanes, each taking an equal share of the column width.
- **CAL-33** Week view has 7 day columns. Today's column is tinted and its header is highlighted.
- **CAL-34** Day view has one column per group that has evals that day. With one group or none, it is a single column.
- **CAL-35** A red "now" line shows in today's column when the current time is inside the hours shown.
- **CAL-36** Each column header shows the day, the number of evals, and the recert-due tag.
- **CAL-37** A block shows: warning icon if double-booked, start time and length, person's name, location code, Certifier dot and name, certification type badge. Its tooltip repeats all of that plus the status.

### A5. Month view

- **CAL-40** A 7-column grid of day cells. Days outside the month are dimmed. Today is outlined.
- **CAL-41** Each cell shows the day number, the eval count, the recert-due tag, and up to 3 compact blocks (Certifier dot, time, name). If there are more, a "+N more" link.
- **CAL-42** Clicking the day number or "+N more" opens that day in Day view.

### A6. Group evals

- **CAL-50** Appointments that share a `group_id` on the same day are drawn as one block: "Group of N", then each person's name with their certification type badge.
- **CAL-51** In month view a group is one compact block: "Group (N)".
- **CAL-52** Selecting a group block opens one person's details with a Group eval section listing everyone, each with their certification type and status. The whole group block shows as selected.
- **CAL-53** "Needs your answer" shows a group as one item.

### A7. Double-booking warnings

Checked in the browser across the open appointments loaded for the range. Two appointments on the same day conflict when their times overlap and either:

- **CAL-60** the same Certifier is at two **different locations**. Message: "{Certifier} also has {person} at {location} at {time}. Make sure enough time is allotted." The same Certifier at the same location is fine, since that is one visit.
- **CAL-61** the **same employee** is booked twice. Message: "{person} also booked at {time}."
- **CAL-62** A conflicting block gets a dashed outline and a warning icon whose tooltip lists the reasons. The warning bar above the grid counts the conflicting evals among those shown.
- **CAL-63** Compare locations by **location ID**, never by code. Codes repeat across groups (defect D2).

### A8. Recert-due tag

- **CAL-70** For each day, count people whose card expires that day, limited to the Branch, Group and Location filters.
- **CAL-71** The tag reads "N due". Its tooltip lists up to 15 names plus "+N more", marking "(eval scheduled)" next to anyone who has an open appointment in the range.
- **CAL-72** The tag is shown in a muted "done" style when every person on it already has an open appointment.

### A9. Left rail

- **CAL-80 Mini month.** Six weeks, Monday first, with previous and next month arrows that move only the mini month. Clicking a day moves the main calendar to it. Today is highlighted. In Day and Week views the days currently shown are shaded.
- **CAL-81 Needs your answer.** An item needs the user when it is `requested` and assigned to one of their own Certifier records, or it is `proposed` and the user can schedule. Shows up to 12, then "+N more". Each item: day and time, person or "Group of N", location, status, and "from {requester}" for requests. When empty: "You are all caught up."
- **CAL-82** Clicking an item jumps the calendar to that date and opens the eval in the reading pane.

### A10. Reading pane (eval details)

One shared component, also used by the Inbox.

Fields: person's name, EID (a link to the employee), Status, When (weekday, date, time, length), Group eval section (if any), Location with its group, Certification type, Due at visit (tests that must be given before the hands-on eval), Certifier, Equipment, Notes, Requested by with timestamp, Messages.

Buttons depend on who is looking and the status:

| Button | Shown to | When | Server call |
|---|---|---|---|
| Accept | The assigned Certifier, Admin | Status is Requested | `respond_appointment` or `respond_group`, action `accept` |
| Propose new time | The assigned Certifier, Admin | Open | `respond_appointment`, `respond_group` or `respond_group_some`, action `propose`, with date and time. Reason optional |
| Decline | The assigned Certifier, Admin | Open | Same three, action `decline`. Reason required, from the decline list |
| Accept new time | Schedulers | Status is New time proposed | `respond_appointment` or `respond_group`, action `accept` |
| Run eval | The assigned Certifier or Admin, with the `evals` permission | Open, and the start time has arrived | Opens Record eval for this appointment |
| Change (this person) | Schedulers | Open or Declined | Opens the Schedule dialog in edit mode: `save_appointment` |
| Change whole group | Schedulers | Open, in a group | `reschedule_group` |
| Cancel appointment | Schedulers | Open | `cancel_appointment`. Reason required, from the cancel list. Second click to confirm |
| Send message | Users with the `messages` permission | Any | `post_appt_message`, 500 characters max |

- **CAL-90** Run eval is available once the eval's start date and time have arrived, including for an open eval from an earlier day. On the day of the eval before the start time it shows as a locked button: "Run eval opens at {time}". On earlier days it is not shown. Use the group's local time (R-306).
- **CAL-91** For a group, Accept applies to everyone and says so: "Accept (all N)". Propose and Decline show checkboxes to pick who, with an option to accept the rest in the same step. Change and Cancel apply to the one person.
- **CAL-92** After any action succeeds, reload the calendar and keep the same eval open.
- **CAL-93** Never decide in the browser that an action is allowed. Show the button by the rules above, and let the server function accept or refuse. Show its message as is.

### A11. Scheduling from the calendar

- **CAL-100** "Schedule eval" opens a search box under the toolbar: "Who is the eval for?" Search by name or EID. Picking a person opens the Schedule dialog. Clicking the button again closes the search box.
- **CAL-101** Dialog fields: Location (required), Certifier (required), Date (required, not before today for a new eval), Time (required, 5-minute steps, default 8:00 AM), Length (30, 45, 60, 90 min, 2, 2.5, 3, 4 hours; default 60), Certification type (required), Equipment to evaluate (optional checkboxes, only equipment set up at that location), Other people in this eval (new evals only), Notes (only with the `appt_notes` permission, 300 characters max).
- **CAL-102** Certification type defaults to Recertification when the person holds an Expiring or Expired certification at that location, otherwise New Certification. Once the user changes it, stop suggesting.
- **CAL-103** Equipment the person is already certified on at that location is pre-checked.
- **CAL-104** Required-test chips show for the chosen location. A test that must be on file before scheduling blocks the save with a message naming it. A test due at the visit is shown as a reminder.
- **CAL-105** The Certifier list only enables Certifiers who can see every person in the eval (`evaluators_for_employees`). Others are shown disabled. A Certifier with no login is marked "(no app login yet)".
- **CAL-106** On save, call `appointment_conflicts`. If the Certifier has an eval at a **different location** around that time, list those evals in a warning and change the button to "Schedule anyway". A second click saves. Changing any field resets the warning.
- **CAL-107 Group.** Add up to 11 more people (12 total). Each added person gets their own certification type and equipment checkboxes. When people are added, suggest a length of 30 minutes per machine with a 60-minute minimum, unless the user already picked a length. Save with `save_group_appointment`. It is all or nothing.
- **CAL-108** Compare locations by ID in every check here too (CAL-63).

### A12. Print

- **CAL-110** Print gives a table of the evals shown: Date, Time (length), Employee, EID, Location, Certifier, Type, Equipment, Status. Title is "Daily / Weekly / Monthly eval schedule" with the range. The header lists the filters in use. The print is logged with `log_print`.

### A13. Live updates

- **CAL-120** The calendar reloads its data when an appointment changes (Realtime on `appointments`), and on the 60-second fallback poll.
- **CAL-121** A live reload does not close or re-render the open reading pane, and does nothing while a dialog is open.

### A14. Permissions

- **CAL-130** The page needs the `calendar` permission. A Certifier always sees their own evals even with `calendar` off.
- **CAL-131** Schedule eval, Change, Cancel and Accept new time need the `schedule` permission.
- **CAL-132** A Certifier sees other Certifiers' evals read only.
- **CAL-133** Never shown to Client logins.

### A15. Where the rebuild must differ from the current app

| Current app | Rebuild |
|---|---|
| The Schedule dialog decides "same location" by comparing location codes, and uses codes to find the person's existing certifications there | Compare by location ID (defects D1, D2) |
| "Today", "not in the past" and the Run eval lock use the browser's clock | Use the group's time zone (R-306) |
| Filters are Branch, Group, Location | Add Account in front when the user can see more than one (R-320) |
| Calls the role "Evaluator" on this page | "Certifier" everywhere |
| Layout fixed | Fresh layout is fine. Keep every behavior in Part A |

---

## Part B. Prompt for Replit Agent

Paste this in place of the calendar bullet in Prompt 5, or on its own after scheduling and the appointment detail component exist.

```
Build the Eval calendar page. The full spec is docs/07_Eval_Calendar_Spec_and_Prompt.md, Part A. Every requirement there (CAL-01 to CAL-133) is in scope. Read it first, along with requirement R-120 in docs/01_Requirements.md and defects D1 and D2 in docs/06_Known_Defects_and_Fixes.md. The old app's renderCalendar, scheduleModal and apptDetail functions in app/app.js are a behavior reference only. Do not copy their structure or layout.

STRUCTURE
Build these as separate React components with typed props:
- CalendarPage: owns state (view, date, filters, selected eval id), loads data, lays out toolbar, left rail, grid and reading pane.
- CalendarToolbar, CalendarLegend.
- TimeGrid (Day and Week on wide screens), DayList (narrow screens), MonthGrid.
- EvalBlock (full, compact and group variants).
- MiniMonth, NeedsAnswerList.
- EvalDetails: the reading pane. Reuse the same component in the Inbox. Do not build two.
- ScheduleEvalDialog: create, edit, and group. Reuse it from the employee profile and the Recert due report.
Put the pure logic in a separate module with unit tests: date range for each view, lane layout for overlapping blocks, group collapsing, double-booking detection, recert-due counts, the "needs my answer" test, and the suggested length for a group.

DATA
- Appointments: v_appointments filtered by appt_date between range start and end, ordered by appt_date then appt_time. Use TanStack Query keyed by range.
- Recert due: v_person_status for the same range, only when the user has report_due.
- Needs your answer: v_appointments where status is requested or proposed and appt_date is today or later, limit 150.
- Branch, Group, Location, Certifier, Status and Only-me filters are applied in the browser to rows already loaded. Do not refetch when a filter changes.
- Never call a table directly to change an appointment. Use the functions named in section A10 and A11.

RULES THAT ARE EASY TO GET WRONG
1. Compare locations by building_id everywhere: the double-booking check, the "same location is fine" rule, the conflict warning in the dialog, and finding a person's existing certifications at a location. Never compare location codes.
2. "Today", "not in the past" and the Run eval lock use the time zone of the eval's group, not the browser clock.
3. A group eval is several appointment rows with one group_id. Draw one block. Accept applies to all. Propose and Decline let the user pick who.
4. Same Certifier at the same location at overlapping times is not a conflict. Same Certifier at different locations is. Same employee twice is.
5. A live update must not close the reading pane, lose the selected eval, or repaint under an open dialog.
6. Show or hide buttons by role and status as in the table in A10, but let the server function decide. Show its error message to the user unchanged.
7. The page is never reachable by a Client login, by menu or by URL.

LAYOUT
You have freedom on the look. Keep: three areas on desktop (rail, grid, reading pane), the pane hidden until an eval is selected, stacked on tablets, list view on phones. Certifiers use this on a phone or tablet on a warehouse floor, so large tap targets and no hover-only information: anything in a tooltip must also be reachable by tapping the block.

ACCESSIBILITY
Every block is a button reachable by keyboard and opens on Enter. Status is always given in text, not only color. The view switch, filters and mini month work with the keyboard.

WHEN DONE
Run the checks in Part C and tell me which pass. List anything in Part A you did not build.
```

---

## Part C. Acceptance checks

Views and navigation

- [ ] Opens in Week on a desktop and Day on a phone.
- [ ] Previous, Today and Next move by a day, a week or a month to match the view. The range label updates.
- [ ] Clicking a day in the mini month moves the calendar there. The mini month arrows do not move the main calendar.
- [ ] Clicking a day number or "+N more" in Month opens that day in Day view.
- [ ] Leaving the page and coming back keeps the view, date and filters.

Grid

- [ ] An eval at 5:30 AM or 7 PM stretches the hours shown to include it.
- [ ] Two overlapping evals in one column sit side by side. Three sit in three lanes.
- [ ] Day view with evals at two groups shows two columns.
- [ ] The "now" line shows only in today's column.
- [ ] Month view shows at most 3 blocks per day plus "+N more".

Groups

- [ ] A group of 3 shows as one block "Group of 3" with three names, and as one item in Needs your answer.
- [ ] Selecting it shows the Group eval section listing all three with their statuses.
- [ ] Accept accepts all three. Propose new time for one of three moves that person out and offers to accept the other two.

Warnings

- [ ] Same Certifier at two different locations at overlapping times: both blocks get the warning icon and the bar counts them.
- [ ] Same Certifier, same location, overlapping: no warning.
- [ ] Same employee booked twice at overlapping times: warning.
- [ ] Two locations with the same code in different groups are treated as different locations (D2).
- [ ] A person whose card expires on a day shows in that day's "N due" tag. The tag turns to its done style once they have an open eval.

Reading pane

- [ ] A Certifier sees Accept, Propose new time and Decline on their own requested eval, and none of them on another Certifier's.
- [ ] Decline without a reason is refused.
- [ ] A scheduler sees Accept new time on a proposed eval, and Change and Cancel on open evals.
- [ ] Run eval is locked before the start time and opens at the start time, by the group's local time.
- [ ] After each action the calendar reloads and the same eval stays open.
- [ ] A completed, canceled or no-show eval shows no action buttons.

Scheduling

- [ ] Schedule eval is hidden for a user without the `schedule` permission.
- [ ] Only equipment set up at the chosen location is listed. Changing the location refreshes the list.
- [ ] A person with an expiring cert at the location defaults to Recertification with their current equipment pre-checked.
- [ ] A Certifier who cannot see the person's group is disabled in the list.
- [ ] A conflict at another location shows the warning and needs a second click. Changing the time clears it.
- [ ] A new eval dated yesterday is refused.
- [ ] A 13th person cannot be added to a group.

Live updates and access

- [ ] With the calendar open in two browsers, an eval scheduled in one appears in the other within a few seconds.
- [ ] A live update does not close an open reading pane or dialog.
- [ ] A Client login typing the calendar address gets no page and no data.
- [ ] Print produces the table of evals shown, with the filters in the header, and adds an activity log entry.

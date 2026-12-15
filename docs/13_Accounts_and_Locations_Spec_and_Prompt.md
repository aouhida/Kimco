# Accounts and Locations Tab: Technical Requirements and Replit Prompt

Written December 14, 2026 from the live test site (signed in as an Admin) and from the live code (`renderCustLoc`, `copyEquipment`, and the database functions `setup_usage` and `admin_delete_setup` from script 46).

I opened the page and the blank Add row form, then canceled it. Nothing was added, edited, renamed, turned off, deleted or imported, so those actions are specified from the code.

This page replaced the old separate Clients, Campuses and Buildings pages. The repo copy you first gave me still had those three; this spec follows the live version.

This expands requirements R-360 to R-364. Part A is the spec. Part B is the prompt to paste into Replit Agent. Part C is the checklist.

---

## Part A. Technical requirements

### A1. The structure this page manages

Five levels, each inside the one before it:

| Level | Table | Example | Notes |
|---|---|---|---|
| Division | `divisions` | On-Site | |
| Branch | `branches` | 82 | Belongs to one division |
| Account | `clients` | Maersk | The customer. Not tied to one branch: the same account can sit under several branches |
| Group | `campuses` | 82 Maersk | One branch + one account. Named "Branch Account" unless renamed |
| Location | `buildings` | B524 | Has the street address that prints on the badge |

User access, certifier coverage, document rules and equipment all hang off these levels, so this page is the base of everything else.

Help line: "One row for each location with an address. The address prints on the badge, so keep it exact. Group fills in as Branch + Account, like "82 Maersk". Admin only."

- **ACC-01** Admin only.
- **ACC-02** The page works on one flat list: one row per location. The upper levels are created and found from what is typed on a row, so there are no separate screens for divisions, branches, accounts or groups.
- **ACC-03** Every change is written to the activity log by the database.
- **ACC-04** After any change, every page that uses these lists (filters, pickers, user access) picks it up without a reload.
- **ACC-05** A banner at the top shows the result of the last action, for example "B524 added to 82 Maersk."

### A2. Toolbar

- **ACC-10** **Add row**. Opens the form at the top of the table (A4).
- **ACC-11** **Search**: "Search account, location or address". Matches any text in division, branch, account, location, group or address.
- **ACC-12** **Branch** dropdown: All branches, or one.
- **ACC-13** **Show turned off**. Off by default. A row counts as on only when both its location and its group are on.
- **ACC-14** **Split into sections**. On by default (A3).
- **ACC-15** **Expand all** and **Collapse all**. Collapse all closes every branch, leaving divisions and branch headings showing.
- **ACC-16** **Export Excel** and **Import Excel** (A7).
- **ACC-17** The search text, branch, sort, split, show-turned-off and which sections are closed are remembered while the user moves around the app in the same session.

### A3. The table

Columns: Division, Branch, Account, Location, Group, Address, Used by, Status, and an actions column.

- **ACC-20** Every column heading sorts. Clicking again reverses it. An arrow shows the current sort. On a phone the same choices are in a Sort dropdown ("Sort: Group (A to Z)" and so on). Names with numbers sort as numbers (B26 before B115).
- **ACC-21** Address reads "street, city, state ZIP".
- **ACC-22** **Used by** shows "N certs" (active certifications at the location), or "In use" when nothing is certified there but something else points at it, or a gray "Not used yet".
- **ACC-23** "In use" means anything references the location: certifications, employees, evals, appointments, overrides, training records, transfers, or a user's location-level access.
- **ACC-24** Status is a green **On** or gray **Off** tag. Turned-off rows are dimmed.
- **ACC-25** A row with no branch shows an amber "Not set" in Branch.
- **ACC-26** Actions on a row: **Edit**, then **Delete** if nothing uses the location, otherwise **Turn off** / **Turn on**.
- **ACC-27** A **Total** row closes the table: "Total: N locations" and "N certs".
- **ACC-28** Under the table: "**Delete** only shows on rows nothing uses yet. Anything in use can be turned off instead: it drops out of lists but stays on old certs and reports. Every change is kept in the activity log."
- **ACC-29** Empty: "No rows match."

**Split into sections** nests the rows under collapsible headings:

- **ACC-30** Division heading: name, then "N groups, N locations, N certs". Branch heading: "Branch {name}", same counts. Group heading: name, then "N locations, N certs". Each has a chevron to open or close it.
- **ACC-31** Each division, branch and group heading has **Rename**, and then **Delete** when it holds no locations, otherwise **Turn off** / **Turn on**. A turned-off heading shows an Off tag.
- **ACC-32** Rename opens a small inline form: Name, Save, Cancel. For a branch it also has a Division dropdown, which is how a branch is moved to another division.
- **ACC-33** After each group's rows, a subtotal: "Subtotal {group}: N locations" (plus ", N on" when some are off) and "N certs".
- **ACC-34** Divisions, branches and groups that have no locations yet still show (when not searching or filtering), so they can be renamed or deleted.
- **ACC-35** Rows with no division sit under "No division yet". Rows with no branch sit under "No branch yet: edit a row to set it".
- **ACC-36** At the bottom, **Accounts with no locations** lists each such account with a Delete link.
- **ACC-37** With Split off, the table is a plain sortable list with no headings.

### A4. Add row and Edit row

The same form, shown inside the table: at the top for a new row, in place of the row for an edit.

| Field | Rules |
|---|---|
| Division * | Type or pick from existing active divisions |
| Branch * | Type or pick from existing active branches. Picking a known branch fills in its division |
| Account * | Type or pick from existing active accounts. A name not on the list shows: "New account. "{name}" gets added when you save." |
| Location * | The code, such as B524 |
| Group | Optional. The placeholder shows what it will be: "{Branch} {Account}". Hint under it: "Leave Group as is to keep "{Branch Account}". Change it to rename the whole group." |
| Street *, City *, State *, ZIP * | State defaults to CA |
| Copy equipment from (optional) | New rows only. A dropdown of other locations as "code (N machines)". Hint: "Turns on the same machines at the new location. You can adjust them after on Equipment by location." |

- **ACC-40** Add row starts with the Branch filled in when the page is filtered to one branch, and that branch's division.
- **ACC-41** A missing required field: "Fill in every field with a *." The form keeps what was typed.
- **ACC-42** Buttons: "Add row" or "Save changes", and Cancel.
- **ACC-43** On an edit of a location that has certifications: "This address prints on badges for N certs. A fix shows on all of them."

**What Save does,** in this order:

- **ACC-44** Division: found by name (capitals ignored), or created.
- **ACC-45** Branch: found by name, or created under that division. If the branch exists under a **different** division, the save is refused: "Branch {name} is in {division}. A branch belongs to one division. Rename the division on the branch header instead."
- **ACC-46** Account: found by name, or created.
- **ACC-47** Group: the one group for that branch and account is found, or created with the typed name, or "{Branch} {Account}" when the Group field is empty. Typing a different name in Group renames the existing group for every location in it.
- **ACC-48** Location: the code must be unique inside its group: "{group} already has a location called {code}." The same code may exist in another group.
- **ACC-49** Then the location is added or updated. For a new row with Copy equipment chosen, the equipment is copied after the location is saved. If the copy fails, the location still stands and the banner says "Equipment was not copied: {reason}".
- **ACC-50** Banner on success: "{code} added to {group}." or "{code} saved.", plus "N machines copied from {source}." when equipment was copied.

**Moving a location.** Changing the Branch or Account on an edit puts the location in a different group.

- **ACC-51** While editing, as soon as the Branch or Account no longer match the row's group, a warning shows: "**Heads-up:** this moves {code} out of {group}, which changes who can see its people. Check Users and access after you save."

### A5. Turn off, turn on, delete

- **ACC-55** **Turn off** a location: "{code} turned off. Its certs keep the address." It drops out of pickers and filters but stays on existing certifications, badges and reports. **Turn on**: "{code} turned back on."
- **ACC-56** Turn off / on a division, branch or group from its heading: "{name} turned off." / "{name} turned back on."
- **ACC-57** **Delete** asks for confirmation in the row itself, not in a pop-up: "Delete **{code}** ({group}) for good? Nothing uses it yet." with Delete and "Keep it". For a heading: "Delete {name} for good?"
- **ACC-58** Delete goes through the database function `admin_delete_setup(level, id)`, which checks again that nothing uses the row and refuses with a plain message if something does. Levels: location, group, account, branch, division.
- **ACC-59** After a delete: "Deleted. It is kept in the activity log."
- **ACC-60** Nothing that is in use can be deleted from this page, by anyone.

### A6. What changes here affect elsewhere

| Change | Effect |
|---|---|
| Address | Prints on every badge for that location from then on |
| Location code | Shows everywhere, including on old certifications and reports |
| Rename a group | Shows everywhere the group is named, including filters and user access |
| Move a location to another group | People at the location become visible to users with access to the new group, and stop being visible to users who only had the old group |
| Turn off a location or group | Removed from pickers and filters. History is kept |
| New account | Needs document rules (file 14) and equipment before evals can run there |

### A7. Export and import

**Export Excel**

- **ACC-65** Downloads `Accounts_and_Locations`: every location (on and off), sorted by division, branch, group, location.
- **ACC-66** Columns: Division, Branch, Account, Location, Group, Street, City, State, ZIP, Status (On / Off), Used by (certs).

**Import Excel**

For setting up many locations at once, or fixing many addresses: export, edit, import.

- **ACC-70** Accepts .xlsx, .xls and .csv. Reads the first sheet. The header row is the first row with a cell that reads "Location". Blank rows are skipped.
- **ACC-71** Required columns: Division, Branch, Account, Location, Street, City, ZIP. Optional: Group, State (defaults to CA), Status (anything other than "Off" means on). Problems with the file itself show in a red box:
  - "Could not find a "Location" header. Use Export Excel to get the right columns."
  - "Missing column(s): … ."
  - "The file has no rows under the headers."
- **ACC-72** A row is matched to an existing location by **Branch + Account + Location**, capitals ignored. Each row gets one result:

| Result | When | Note shown |
|---|---|---|
| **New** | No location matches | "New location in {group}." plus " New account." and " New branch." when those will be created |
| **Change** | A location matches and something differs | What changes, for example "street 1898 Marigold → 1900 Marigold, turn off, group name 82 Maersk → Maersk Redlands" |
| **No change** | Everything matches | |
| **Error** | See below | The reason |

- **ACC-73** Errors: "Missing: {fields}"; "Branch {name} is in {division}, not {division}."; "Listed more than once in the file." (every copy of that row).
- **ACC-74** A preview card "Check the import: {file name}" shows four counts (new, changed, no change, errors), the note "Nothing is saved yet. Rows not in the file are left alone, and an import never deletes anything. Rows with errors are skipped.", and a table of only the rows that are new, changed or in error: Row (the row number in the file), Result, Branch, Account, Location, What happens. If nothing changes: "Everything in the file already matches."
- **ACC-75** **Apply N rows** (disabled at 0) and Cancel. Each row is saved with the same steps as the form (ACC-44 to ACC-49). A row that fails becomes an Error with its reason; the rest carry on.
- **ACC-76** Afterward the card reads "Import finished: {file name}" with final counts, "Rows with errors were not saved. Fix them in the file and import again.", and Close.
- **ACC-77** One activity log entry: "Imported accounts and locations", "{file}: N new, N changed, N errors".
- **ACC-78** An import can change a location's address, on/off state and group name. It cannot move a location to another branch or account (that would read as a new location), and it never deletes.

### A8. Where the rebuild must differ from the current app

| Current app | Rebuild |
|---|---|
| At desktop width the column headings render in a block to the left of the rows instead of above them (seen live at about 1,570 px wide) | Headings sit above their columns at every width |
| Saving a row runs up to five separate writes from the browser (division, branch, account, group, location). If a later one fails, the earlier ones stay: for example a new account with no location | One database function saves the whole row in a single transaction: all of it or none of it. Import uses the same function per row |
| Group names must be unique across the whole system (defect D12). Two branches that both type the same custom group name collide | Unique per account |
| An account has only a name on this page. Its settings live elsewhere or nowhere: written-test upload rule, certification term, alert days, badge text and logo | Add an **Account detail** panel, opened from the account name: on/off, account code, and the per-account settings in R-300 to R-305 and R-106. Already called for in Prompt 2, step 3 |
| Moving a location to another group warns, and that is all | Before saving, show what will change: how many people are at the location, and which users gain or lose sight of them. The user confirms |
| Typing a near-duplicate name quietly creates a second account or branch ("Maersk " vs "Maersk" is caught, "Maersk Inc" is not) | When a typed division, branch or account is new, say so for all three (today only Account does), and ask for confirmation on save: "This adds a new branch, 83. Continue?" |
| State defaults to CA in the form and in imports | Default to the state of the last location added in that branch, else blank. No state in the code (D10) |
| ZIP and State accept anything | State is two letters. ZIP is 5 digits or ZIP+4 |
| Location code and address accept leading and trailing spaces in places | Trim everything. Collapse repeated spaces |
| Import cannot move a location and treats an attempt as a new location | Keep that rule, but say it in the preview: if a file row's code and address match an existing location in another group, flag it "Looks like a move. Moves are done one at a time with Edit." and skip it |
| An account with no locations can only be deleted, not edited | It opens the same Account detail panel |
| No time zone on a group or location, so "today" is Pacific everywhere | Add a time zone to the group (R-323, D10), defaulted from the account, and show it in the group's Rename form |
| The whole page is one function | Separate components (Part B) |

---

## Part B. Prompt for Replit Agent

```
Build the Accounts and locations page. The full spec is docs/13_Accounts_and_Locations_Spec_and_Prompt.md, Part A. Every requirement there (ACC-01 to ACC-78, and section A8) is in scope. Read it first, along with requirements R-360 to R-364, R-300 to R-305 and R-323 in docs/01_Requirements.md, section 10 of docs/02_Data_Model_and_API.md (what scripts 45 and 46 did), and defects D2, D10 and D12 in docs/06_Known_Defects_and_Fixes.md.

RECONCILE FIRST, THEN BUILD
Parts of this may already exist in this project from earlier prompts (Prompt 2 covers setup screens). Before writing any code:
1. Search the project for what is already built: any Accounts, Clients, Locations, Groups or Buildings page or route; the generic ListEditor; ScopeFilter and the location pickers; the Excel export and import helpers; the confirm dialog; the activity log call; the lookup queries; the copy-equipment function from the Equipment pages; the Account detail page and the Add account wizard.
2. Give me a short table before you change anything: each requirement group in Part A (A2 toolbar, A3 table, A4 form, A5 turn off and delete, A7 export and import, A8 changes), marked Already built, Partly built or Missing, with the file where it lives.
3. Then extend what exists. Do not build a second copy of a page, component, hook, helper or database function that already does the job. If an existing piece is close but wrong, change it and update its callers.
4. Keep one source of truth: one route for this page, one menu entry, one set of lookup queries, one location picker. Remove or redirect any older Clients, Campuses or Buildings screens so nothing is reachable twice.
5. Match the app as built: same layout shell, table, form, tag, banner and toast components, same naming and folder layout, same terms (Division, Branch, Account, Group, Location). Do not introduce a new UI library or a new pattern for something the app already does.
6. Do not break what works. Anything that reads these tables (filters, pickers, user access, document rules, equipment, badges) must keep working. Run the existing tests before and after.
7. Where this spec and the existing build disagree, stop and list the differences for me instead of picking one silently.

STRUCTURE
- AccountsLocationsPage: toolbar state, data, banner.
- LocationsTable: flat or split view, sorting, totals.
  - SectionHeader (division, branch, group) with rename, turn off, delete.
  - LocationRow and LocationRowForm (add and edit).
- AccountDetailPanel (reuse the Account detail page from Prompt 2 if it exists).
- MoveLocationConfirm.
- ImportPreviewCard (reuse the one from Equipment by location if it is generic; make it generic if it is not).
Put the pure logic in one tested module: building the flat rows, nesting them into sections, sorting with numbers inside names, the search match, parsing the import sheet, and planning each import row.

DATA AND WRITES
- Read divisions, branches, clients, campuses, buildings and rpc setup_usage.
- Save a row with one new database function (below), not with separate writes from the browser.
- Rename and turn on or off a division, branch or group: a direct update of that row.
- Delete: rpc admin_delete_setup(p_level, p_id). Levels: location, campus, customer, branch, division.
- After any write, invalidate the lookup queries and the usage query.

DATABASE (I will review before it runs)
- rpc save_location_row(...): Admin only, one transaction. Takes division, branch, account, location code, optional group name, street, city, state, ZIP, optional active flag, and the location ID when editing. Finds or creates each level by name with capitals ignored, applies the rules in ACC-44 to ACC-48 with the same messages, and returns the group and location. Returns which levels it created so the screen can say so.
- rpc location_move_preview(location_id, branch, account): returns how many people are at the location and which users would gain or lose access. Read only.
- Change the group name uniqueness from system-wide to per account (D12). Check for existing collisions first and report them instead of failing.
- Add a time zone column to campuses, defaulted from the account.

RULES THAT ARE EASY TO GET WRONG
1. An account is not under one branch. The same account can be in groups under several branches. A group is exactly one branch plus one account.
2. A branch belongs to one division. Typing an existing branch with a different division is refused, not moved.
3. A location code is unique inside its group, not across the system. Use the location ID in all logic.
4. Typing a different Group name on a row renames the group for every location in it. Leaving it unchanged on an edit means keep, not rename.
5. Delete only appears when nothing uses the row, and the server checks again. Everything else is turn off.
6. A row is "on" only when both the location and its group are on.
7. Import matches on Branch + Account + Location. It can add and change. It never deletes, never moves, and leaves rows that are not in the file alone.
8. Import shows a full preview and saves nothing until Apply. The row number shown is the row number in the user's file.
9. Copying equipment happens after the new location is saved, and a failed copy does not undo the location.
10. Moving a location changes who can see its people. Show the effect and get a confirmation first.
11. The confirmation for a delete is inline in the row, with the row's name in it.
12. Show the server's message when it refuses something.

LAYOUT
You have freedom on the look, within the app's existing design. Column headings sit above their columns at every width. On a phone each location becomes a card with labeled lines, and sorting moves to a dropdown. Section headings stay visible while their rows scroll.

ACCESSIBILITY
Section toggles are buttons that say whether they are open. Sort buttons say the current direction. On and Off carry text, not only color. The inline delete confirmation takes focus when it appears.

WHEN DONE
Run the checks in Part C and tell me which pass. List anything in Part A you did not build, and anything already in the project that you changed or removed to avoid a duplicate.
```

---

## Part C. Acceptance checks

Use throwaway names that start with "TEST" and delete them afterward.

Access and view

- [ ] Staff, Certifier and Client cannot reach the page by menu or by address, and a write sent straight to any of the five tables is refused.
- [ ] There is one menu entry and one route for this page. No older Clients, Campuses or Buildings screen is reachable.
- [ ] Column headings sit above their columns at 1,280, 1,570 and 1,920 px wide.
- [ ] Search finds a row by part of an address. The Branch filter narrows the list. Both together work.
- [ ] Each column sorts both ways, and B26 sorts before B115.
- [ ] With Split on, the counts on each division, branch and group heading match the rows under it, and the Total matches the whole list.
- [ ] Collapse all leaves division and branch headings showing. Expand all opens everything.
- [ ] The toolbar choices are still set after visiting another page and coming back.

Add and edit

- [ ] Adding a row with a new division, branch and account creates all three, the group "{Branch} {Account}", and the location, and says which were new.
- [ ] Forcing the location save to fail leaves no new division, branch, account or group behind.
- [ ] Adding a second location with the same branch and account reuses the group.
- [ ] Adding the same code twice in one group is refused. The same code in another group is allowed.
- [ ] Typing an existing branch with a different division is refused with the message in ACC-45.
- [ ] Leaving a starred field empty is refused, and the form keeps what was typed.
- [ ] Typing a new Group name on an edit renames the group on every row in it.
- [ ] Editing an address changes it on a badge printed afterward for that location.
- [ ] Choosing "Copy equipment from" on a new row turns on the same machines at the new location.
- [ ] A state of "California" or a ZIP of "9237" is refused.

Move, turn off, delete

- [ ] Changing a row's branch or account shows the move warning, then a confirmation listing who gains and loses access. After saving, a user with access only to the old group no longer sees that location's people.
- [ ] Turning a location off removes it from the location pickers and filters, and a certification earned there still shows its address.
- [ ] Turning a group off dims its rows and hides them until "Show turned off" is ticked.
- [ ] A location with an employee, an eval, or a training record shows Turn off, not Delete.
- [ ] An unused location shows Delete, with an inline confirmation that names it.
- [ ] Calling the delete function directly on a location that is in use is refused.
- [ ] An empty group, branch and division can each be deleted from its heading. An account with no locations can be deleted from the bottom list.

Export and import

- [ ] Export has one row per location with the columns in ACC-66.
- [ ] Importing an unchanged export reports "Everything in the file already matches."
- [ ] Changing two streets and one Status to Off previews 3 changes with the old and new values, saves nothing until Apply, and after Apply a fresh export matches the file.
- [ ] Adding a row for a new location in a new account previews as New and says "New account."
- [ ] A row missing a street, a row listed twice, and a row with a branch under the wrong division each show the right error on the right row number, and the other rows still apply.
- [ ] A row whose code and address match a location in another group is flagged as a likely move and skipped.
- [ ] Deleting rows from the file before importing deletes nothing in the app.
- [ ] One "Imported accounts and locations" log entry shows the counts.

Account detail

- [ ] Clicking an account name opens its detail panel, and a changed setting takes effect for that account only.
- [ ] Two accounts can each have a group with the same custom name (D12).

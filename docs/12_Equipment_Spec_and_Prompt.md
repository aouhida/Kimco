# Equipment Tabs: Technical Requirements and Replit Prompt

Covers the three pages under Equipment: **Equipment lists**, **Equipment combos** and **Equipment by location**.

Written December 14, 2026 from the live test site (signed in as an Admin) and from the code (`renderLists`, `listEditor`, `renderCombos`, `renderCombosView`, `renderByBuilding`, `copyEquipment`, and the database rules on the equipment tables).

All three pages were opened live. I opened the Copy panel to see its preview and did not apply it. Nothing was added, changed, turned off or imported, so those actions are specified from the code. Equipment by location on the live site is newer than the repo copy I first received (it gained Copy, Export and Import); this spec follows the live version. The read-only combos view for non-admins is from the code, since I was signed in as an Admin.

This expands requirements R-182, R-325 and R-368. Part A is the spec. Part B is the prompt to paste into Replit Agent. Part C is the checklist.

Terms: Location = `buildings`, Group = `campuses`, combo = `equipment_configs`, "machine" on screen means a combo at a location.

---

## Part A. Technical requirements

### A1. How the three pages fit together

1. **Equipment lists** holds the four building blocks: types, brands, attachments, power trains.
2. **Equipment combos** joins one of each into a combo: one real machine setup, such as Sitdown · Toyota · Clamp · Propane.
3. **Equipment by location** says which combos exist at each location.

What this controls elsewhere: a Certifier can only record an eval on a combo that is checked at that location. The same list feeds scheduling, the training record form, and the lines printed on the badge.

- **EQ-01** The lists and combos are one shared catalog for every account (R-325). Only the location assignments differ by account.
- **EQ-02** Nothing on these pages can be deleted. Things are turned off. Turned-off items stay on past certifications and badges.
- **EQ-03** Every change is written to the activity log by the database.
- **EQ-04** After any change, every page that uses these lists picks it up without a reload.

On the test site today: 10 types, 13 brands, 3 attachments (Clamp, Forks, Slip Sheet), 2 power trains (Electric, Propane), 43 combos, 120 combo-at-location assignments.

### A2. Equipment lists (Admin only)

Help line: "The building blocks for equipment combos. Fixing a name here fixes it everywhere, including on past certifications."

- **EQ-10** Four tabs: **Equipment types**, **Brands**, **Attachments**, **Power trains**. Each tab is the same list editor.
- **EQ-11** Fields: a name on every list (required). Equipment types also have **Sort order** (a number, default 99), with the note "Sort order controls the order lines print on the badge (1 prints first)."
- **EQ-12** An **Add** card at the top: the fields and an Add button. A missing name is refused with a message. On success: "{Equipment type / Brand / Attachment / Power train} added", the inputs clear, and the new row appears in order.
- **EQ-13** The list: a Search box, a "Show turned off" checkbox, and a count "N shown · M active".
- **EQ-14** Each row is edited in place: the name (and sort order) are inputs, and a **Save** button on the row lights up only after something in that row changes. On success: "Saved".
- **EQ-15** Each row has an **Active** checkbox that saves at once: "Turned on" / "Turned off". If the save fails, the checkbox flips back.
- **EQ-16** Turned-off rows are hidden unless "Show turned off" is ticked, and show dimmed when they are.
- **EQ-17** Order: types by sort order, the other three by name (numbers inside names sort as numbers).
- **EQ-18** A filter box sits under each column heading, as on other tables.
- **EQ-19** Names must be unique within a list. The database refuses a duplicate.
- **EQ-20** Renaming changes the name everywhere it appears, including past certifications and badges printed from now on, because everything points at the item, not at its text.
- **EQ-21** Turning an item off removes it from the Add combo dropdowns. Combos already built from it keep working.

### A3. Equipment combos

**Admin view**

Help line: "A combo is one real machine setup: type, brand, attachment and power. Turn a combo off to retire it everywhere. Assign combos to locations on the next page."

- **EQ-30** An **Add combo** card: four dropdowns (Type *, Brand *, Attachment *, Power *), each listing the active items, and an "Add combo" button. Under it: "Missing a brand or type? Add it under Equipment lists first."
- **EQ-31** All four are required: "Pick a type, brand, attachment and power." On success: "Combo added. Now assign it under Equipment by location."
- **EQ-32** The same four parts can exist only once. The database refuses a second copy.
- **EQ-33** A combo's parts cannot be changed after it is created. A wrong combo is turned off and a new one added.
- **EQ-34** The list: Search (matches any of the four parts), "Show turned off", count "N shown · M active".
- **EQ-35** Columns: Type, Brand, Attachment, Power, **Locations**, Active.
- **EQ-36** Locations shows a tag for each location where the combo is checked, in order. A combo checked nowhere shows an amber "Not assigned".
- **EQ-37** The Active checkbox saves at once: "Combo turned on" / "Combo turned off". A failed save flips it back.
- **EQ-38** Order everywhere combos are listed: type sort order, then brand, attachment, power.
- **EQ-39** Turning a combo off retires it everywhere: it is no longer offered for evals, scheduling or training records at any location. Certifications already earned on it stay valid.

**Read-only view** (non-admins with `combos_view`)

Help line: "Every active equipment setup (type, brand, attachment and power) and the locations where it can be used for evals. View only. Ask an admin to add or change a combo."

- **EQ-40** No Add card and no Active column. Only active combos, and only active locations.
- **EQ-41** Search matches the four parts and location codes. The branch / group / location pickers narrow the list to combos set up at the picked locations.
- **EQ-42** Count "N combos". A combo at no location shows "Not set up at a location yet". Empty: "No combos match."

### A4. Equipment by location (Admin only)

Help line: "Check the equipment that exists at each location. Evaluators can only pick checked equipment when they record an eval at that location."

**The checklist**

- **EQ-50** A **Location** dropdown of active locations, grouped by group, each shown as "code · street". A **Type** filter. An **Only checked** checkbox. A count "N checked at this location".
- **EQ-51** The table lists every active combo: At location (checkbox), Type, Brand, Attachment, Power. Unchecked rows are dimmed.
- **EQ-52** A combo that has been turned off but is still checked at this location also shows, with a "combo off" tag, so it can be unchecked.
- **EQ-53** Ticking or clearing a box saves at once: "Added to location" / "Removed from location". A failed save flips it back.
- **EQ-54** Unchecking does not delete the link. It turns it off, so the history is kept.
- **EQ-55** Empty: "No equipment to show."

**Copy from another location**

For setting up a new location that has the same machines as an existing one.

- **EQ-60** The button opens a panel above the table: "Copy equipment from [source] to **{this location}**".
- **EQ-61** The source dropdown lists every other active location, grouped by group, as "code (N machines)". It starts on the location in the same group with the most machines; if the group has no other, the location with the most machines overall. With no other location at all: "There is no other location to copy from."
- **EQ-62** Under it: "Adds the machines {location} is missing. Never removes anything. Uncheck extras by hand."
- **EQ-63** The table turns into a preview. Every combo that would be added shows checked with a green "Turn on" tag. All checkboxes are locked while the panel is open. "Only checked" also keeps the rows that would be added.
- **EQ-64** A green count "N machines to turn on", an **Apply N changes** button (reads "Nothing to add" and is disabled at 0), and Cancel.
- **EQ-65** Only combos that are checked at the source **and** are themselves active are copied. Nothing at the target is ever unchecked.
- **EQ-66** On Apply: "N machines turned on at {location}." The panel closes. One activity log entry: "Copied equipment", "N machines from {source} to {target}".
- **EQ-67** Changing the source repaints the preview. Switching the page's Location to the source location closes the panel.

**Export Excel**

- **EQ-70** Downloads `Equipment_by_Location`: one row for every active location and every active combo, sorted by group, location, then combo order.
- **EQ-71** Columns: Group, Location, Type, Brand, Attachment, Power, At location (Yes / No).

**Import Excel**

The way to set up many locations at once: export, change Yes and No, import.

- **EQ-75** Accepts .xlsx, .xls and .csv. Reads the first sheet. The header row is the first row with a cell that reads "Location", so title rows above it are fine. Blank rows are skipped.
- **EQ-76** Required columns: Location, Type, Brand, Attachment, Power, At location. Group is optional. Column names are matched without regard to capitals. Problems with the file itself show in a red box and nothing is previewed:
  - "Could not find a "Location" header. Use Export Excel to get the right columns."
  - "Missing column(s): … ."
  - "The file has no rows under the headers."
- **EQ-77** Each row is checked, and gets one result: **Turn on**, **Turn off**, **No change**, or **Error**. The errors:

| Problem | Message |
|---|---|
| No location | "Location is missing." |
| Location not found (within the group, if one is given) | "Location {code} in {group} is not set up." |
| Code matches more than one location and no group given | "Location {code} is in more than one group. Fill in the Group column." |
| The four parts do not match a combo | "{Type / Brand / Attachment / Power} is not a combo yet. Add it under Equipment combos first." |
| The combo is turned off | "That combo is turned off under Equipment combos." |
| At location is not a yes or a no | "At location must be Yes or No, not "{value}"." |
| Same location and combo listed again | "Listed more than once in the file." (on the repeats) |

- **EQ-78** Yes is any of: yes, y, x, 1, true, on. No is any of: no, n, blank, 0, false, off. Capitals and spaces around values do not matter, in any column.
- **EQ-79** A preview card "Check the import: {file name}" shows four counts (turn on, turn off, no change, errors), the note "Nothing is saved yet. This only turns machines on or off at a location. It never adds new combos or deletes anything. Rows with errors are skipped.", and a table of only the rows that change or have an error: Row (the row number in the file), Result, Group, Location, Type, Brand, Attachment, Power, Note. If nothing changes: "Everything in the file already matches."
- **EQ-80** **Apply N changes** (disabled at 0) and Cancel. Applying saves the on and off rows. A row that fails to save becomes an Error with its reason; the rest carry on.
- **EQ-81** After applying, the card reads "Import finished: {file name}" with the final counts, "Rows with errors were not saved. Fix them in the file and import again.", and Close.
- **EQ-82** One activity log entry: "Imported equipment by location", "{file}: N turned on, N turned off, N errors".
- **EQ-83** Opening an import closes the Copy panel, and opening Copy clears an import preview.

### A5. Permissions summary

| What | Who |
|---|---|
| Equipment lists | Admin |
| Equipment combos, add and turn on/off | Admin |
| Equipment combos, read-only view | `combos_view` (on for Staff and Certifier, off for Client) |
| Equipment by location, including Copy, Export, Import | Admin |

The database allows only Admin to write to any of these tables.

### A6. Where the rebuild must differ from the current app

| Current app | Rebuild |
|---|---|
| A hard-coded yellow note appears for B128, B528 and B628 about old spreadsheet rows | Drop it. It is one account's migration history (defect D10) |
| Location dropdown is grouped by group only | Add an **Account** filter in front. Show "group · code · street", because codes repeat across groups (D2) |
| Export and import identify a location by Group and Location code | Add an **Account** column to the export, and accept it on import as an optional tie-breaker ahead of Group. Internally match to a location ID |
| Adding a duplicate name or a duplicate combo shows the raw database error | Say it plainly: "That brand already exists." / "That combo already exists." If the existing one is turned off, offer to turn it back on |
| Turning off a type, brand, attachment or power train gives no hint of what uses it | Show "Used by N active combos" on the row, and say so in the confirmation |
| Turning off a combo, or unchecking it at a location, is instant and silent even when people hold active certifications on it | Ask first when it matters: "N people hold an active certification on this at {location}. Their certifications stay valid, but no new evals can be recorded on it. Turn off?" No prompt when the count is 0. This is my addition; say if you would rather keep it instant |
| Copy and Import save rows one at a time from the browser | Do Copy as one database call so it is all or nothing. Send Import changes in one call that returns a result per row |
| Every signed-in user, including a Client, can read the equipment assignments of every location in every account (new defect D16, low risk: IDs only) | Limit reads of equipment-by-location to locations the user can see. Script R3 |
| The read-only combos view lists location codes without checking the user can see those locations | Show only locations the user can see |
| The Add buttons do not guard against a failed save | Show the error and keep what was typed |
| Editing a list name saves on a per-row Save button with no warning on leaving | Keep per-row Save. Warn before leaving the page with unsaved rows |
| Lists refresh by reloading everything | Invalidate the lookup queries, so open pages update |

---

## Part B. Prompt for Replit Agent

```
Build the three Equipment pages: Equipment lists, Equipment combos, Equipment by location. The full spec is docs/12_Equipment_Spec_and_Prompt.md, Part A. Every requirement there (EQ-01 to EQ-83, and sections A5 and A6) is in scope. Read it first, along with requirements R-182, R-325 and R-368 in docs/01_Requirements.md and defects D2, D10 and D16 in docs/06_Known_Defects_and_Fixes.md. The old app's renderLists, listEditor, renderCombos, renderCombosView and renderByBuilding functions in app/app.js are a behavior reference only. The repo copy of renderByBuilding may be older than the spec: where they differ, the spec wins. Do not copy their structure or layout.

STRUCTURE
Build these as separate React components with typed props:
- ListEditor: one generic component driven by a field list (add card, inline edit with per-row Save, on/off toggle, search, show turned off, count). It is already called for in Prompt 2. Use that one here; do not build another.
- EquipmentListsPage: four tabs, each a ListEditor.
- EquipmentCombosPage: picks the admin or the read-only view by role.
  - AddComboCard, CombosTable, CombosReadOnlyTable.
- EquipmentByLocationPage:
  - LocationChecklist, CopyFromLocationPanel, ImportPreviewCard.
- Reuse, do not rebuild: ScopeFilter, the Excel export helper, the activity log call, the confirm dialog.
Put the pure logic in one tested module: combo sort order, combo display name, what a copy would add, parsing an import sheet, and planning each import row (turn on, turn off, no change, or which error).

DATA AND WRITES
- Tables: equipment_types, brands, attachments, power_trains, equipment_configs, building_equipment (one row per location and combo, with an active flag).
- These are part of the lookups loaded at sign-in. After any write, invalidate the lookup queries.
- No deletes on any of these tables. Unchecking a combo at a location sets active to false.
- Checking a combo at a location: update the row if one exists, insert if not.
- Parse Excel in the browser with the same library used for exports. Read the first sheet.

DATABASE (I will review before it runs)
- rpc copy_location_equipment(from_location, to_location): Admin only. Turns on at the target every active combo that is active at the source and not active at the target. Never turns anything off. One transaction. Writes one activity log entry. Returns the number turned on.
- rpc import_location_equipment(changes jsonb): Admin only. Takes a list of {location_id, config_id, active}. Applies each, and returns a result per item so the screen can show which failed and why. Writes one activity log entry with the counts.
- rpc equipment_usage(): returns, per list item and per combo, how many active combos or active certifications depend on it, and per location and combo, how many people hold an active certification. Used for the "used by" hints and the turn-off prompts.
- Script R3: limit SELECT on building_equipment to locations the caller can see (defect D16). Add a role test.

RULES THAT ARE EASY TO GET WRONG
1. Turn off, never delete. Turned-off items still display on old certifications and badges.
2. A combo is unique on its four parts, and its parts cannot be edited after creation.
3. Equipment by location lists active combos, plus turned-off combos that are still checked at that location, tagged "combo off".
4. Copy only adds. It copies only combos that are active themselves and checked at the source. While the Copy panel is open, the checkboxes are a locked preview.
5. Import never creates a combo or a location and never deletes. It only turns a combo on or off at a location.
6. Import shows a full preview and saves nothing until Apply. Rows with errors are skipped, never guessed.
7. Import matches text without regard to capitals or surrounding spaces. A location code that exists in more than one group is an error unless the Group (or Account) column settles it.
8. The Yes and No values in EQ-78 are exact. Anything else is an error on that row, not a No.
9. The row number shown in the preview is the row number in the user's file.
10. Only Admin can write. The read-only combos view shows only active combos at locations the user can see.
11. A location is identified by its ID. Show the group with the code.
12. Show the server's message when it refuses a save, and put the control back the way it was.

LAYOUT
You have freedom on the look. These are desktop setup pages: dense tables are fine. The Equipment by location checklist must be quick to work down with a keyboard (Tab to the next box, Space to toggle). Keep the Copy panel and the Import preview above the table they affect.

ACCESSIBILITY
Every checkbox has a label that names the combo and the location. Turn on, Turn off and Error tags carry text, not only color. Toggles announce their result.

WHEN DONE
Run the checks in Part C and tell me which pass. List anything in Part A you did not build.
```

---

## Part C. Acceptance checks

Run on test data. Create throwaway items with "TEST" in the name and turn them off afterward.

Access

- [ ] Staff, Certifier and Client cannot reach Equipment lists or Equipment by location by menu or by address.
- [ ] Staff with `combos_view` see the read-only combos page with no Add card and no Active column. With it off, the page is gone.
- [ ] A Staff user sending a write straight to any equipment table is refused.

Equipment lists

- [ ] Each of the four tabs adds an item, and the new item shows in the Add combo dropdowns without a reload.
- [ ] Adding with a blank name is refused. Adding a duplicate name gives a plain message.
- [ ] Changing a name lights up that row's Save. After saving, the new name shows on the combos page and on an existing certification that uses it.
- [ ] Changing a type's sort order changes the order of combos everywhere and the line order on a badge.
- [ ] Turning an item off hides it from the list (until "Show turned off") and from the Add combo dropdowns, and existing combos still work.
- [ ] A row used by active combos shows how many.
- [ ] There is no delete.

Equipment combos

- [ ] Leaving any of the four dropdowns empty is refused with the message in EQ-31.
- [ ] Adding a combo that already exists gives a plain message. If the existing one is off, it offers to turn it on.
- [ ] A new combo shows "Not assigned" until it is checked at a location.
- [ ] Search finds combos by any of the four parts.
- [ ] Turning a combo off removes it from Record eval, scheduling and the training record form at every location, and a certification already earned on it still shows as valid.
- [ ] Turning off a combo that people hold active certifications on asks first and gives the count.
- [ ] In the read-only view, the location filter narrows the list, and no location the user cannot see is shown.

Equipment by location

- [ ] Picking a location shows its checked combos, and the count matches.
- [ ] Checking a box makes that combo available on Record eval at that location. Unchecking removes it.
- [ ] A turned-off combo still checked at the location shows with "combo off" and can be unchecked.
- [ ] The Type filter and Only checked work together.
- [ ] With code B18 in two groups, the dropdown makes clear which is which (D2).
- [ ] The B128 / B528 / B628 note does not appear (D10).

Copy

- [ ] The panel starts on the location in the same group with the most machines.
- [ ] The preview tags exactly the combos the target is missing, and the checkboxes are locked.
- [ ] Apply turns those on, removes nothing that was already checked, and writes one "Copied equipment" log entry.
- [ ] A combo that is turned off is not copied, even if still checked at the source.
- [ ] When the target already has everything, the button reads "Nothing to add" and is disabled.
- [ ] With the save forced to fail part way, nothing is copied.

Export and import

- [ ] Export has one row per active location and active combo, with Yes or No matching the screen.
- [ ] Importing an unchanged export reports "Everything in the file already matches."
- [ ] Changing three cells to Yes and two to No previews 3 turn on and 2 turn off, saves nothing until Apply, and after Apply the screen and a fresh export match the file.
- [ ] Each error in EQ-77 can be produced and shows its message on the right row number.
- [ ] "x", "Y", "1" and "TRUE" count as Yes. "maybe" is an error.
- [ ] A file with two title rows above the headers still imports.
- [ ] A file with no Location column is refused with the message in EQ-76.
- [ ] A row with errors is skipped and the other rows still apply.
- [ ] One "Imported equipment by location" log entry shows the counts.
- [ ] Import never creates a combo, a list item or a location.

Database

- [ ] A Client reading equipment-by-location straight from the database gets only their own account's locations (D16).
- [ ] Every add, change and toggle on these pages appears in the activity log.

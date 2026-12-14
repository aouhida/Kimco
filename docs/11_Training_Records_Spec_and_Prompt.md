# Training Records Tab: Technical Requirements and Replit Prompt

Written December 14, 2026 from the live test site (signed in as an Admin) and from the code (`renderTests`, `recordForm`, `recordList`, `employeePicker`, `uploadTestScan`, and the database rules on `written_tests`). The live code for this tab matches the repo copy.

All three views were opened live. Nothing was saved, so saving, editing, bulk upload results and file removal are specified from the code.

This expands requirements R-100 to R-108. Part A is the spec. Part B is the prompt to paste into Replit Agent. Part C is the checklist.

Terms: Location = `buildings`, Group = `campuses`, Account = `clients`, record = one row in `written_tests` (despite the table name, it holds every kind of training document, not only tests).

---

## Part A. Technical requirements

### A1. What the page is

The place to file and find every training document: written tests, packets, sign-in sheets, eval forms. Each record belongs to one employee and carries a documentation type, a certification type, a location, a date and (normally) a file.

Help line: "Every test, sign-in sheet and form, kept on each employee's record. Each record needs a documentation type, a certification type and a location. Equipment is optional. A passed Client written test must be on file before a hands-on eval."

- **TR-01** The page needs `tests` = edit. A user with `tests` = view does not get this page; they see records on the employee profile (file 08).
- **TR-02** Three views, as tabs: **One employee** (default), **Bulk upload**, **All records**.
- **TR-03** Another page can open this one with an employee already picked (for example from the employee profile).
- **TR-04** Records cannot be deleted by anyone. A wrong record is corrected with Edit. A wrong file is handled by Remove file (TR-37).

### A2. One employee

- **TR-10** An employee search box: "Search name or EID". It searches **active** employees the user can see, by any part of the name or EID, and shows up to 12 matches as "Last, First · EID · location". No match: "No active employee matches."
- **TR-11** Picking a person shows a header line: name, EID (a link to their record), home location, and one chip per required test at their home location (TR-12).
- **TR-12** Required-test chips: for each test type that is required at the location, "{type}: on file" in green when the person has a passed one, or "{type}: missing" in amber. The tooltip says when it is required: "before scheduling" or "by the eval (same visit is fine)". Whether a type is required, and when, comes from the type's default and the location's gate rules (R-103, R-104).
- **TR-13** Below the header, two panels side by side (stacked on a phone): **Add a record** (the form, A3) and **On file** (the list, A4).
- **TR-14** After any save, edit or file change, both panels and the chips reload for the same person.

### A3. The record form (shared)

The same form is used here, on the employee profile, and in the Add employee wizard.

| Field | Rules |
|---|---|
| Documentation type * | Starts on "Pick a type". Lists active types that apply to the chosen location's account: types for all accounts, plus that account's own. The client written test shows the account name, as in "Client written test (Maersk)" |
| Certification type * | Active types. Defaults to New Certification |
| Location * | Active locations the user can see, grouped by group. Defaults to the person's home location |
| Date * | Defaults to today. Cannot be in the future |
| Result * | Passed / Failed, defaults to Passed. **Shown only when the documentation type is a test** |
| Score (optional) | 0 to 100, halves allowed. Shown only for a test |
| Equipment (optional) | Checkboxes for the active combos set up at the chosen location, as "Type · Brand · Attachment · Power". None set up: "No equipment set up at this location." |
| Proctor or trainer (optional) | Free text. Prefilled with the user's own name when the user is a Certifier |
| Notes (optional) | Free text |
| File (PDF or photo) * | Take photo (camera) or Choose file. Accepts PDF and images. The chosen file's name shows under the buttons |

- **TR-20** Changing the location refreshes the documentation types, the Result row and the equipment list to fit the new location.
- **TR-21** Checks on save, each with its own message: "Pick the documentation type.", "Pick the certification type.", "Pick the location.", "Pick a valid date (today or earlier).", "Attach the file or take a photo of it."
- **TR-22** A new record always needs a file.
- **TR-23** A photo is shrunk so its longest side is at most 1800 pixels and saved as JPEG before upload. A PDF is uploaded as it is.
- **TR-24** The file goes to the private bucket `employee-documents` at `{EID}/written-test-{timestamp}.{ext}`. Then the record is saved with that path. The bucket accepts PDF, JPEG and PNG up to 10 MB.
- **TR-25** The button reads "Save record", shows "Saving…" while working, and comes back on an error with the form intact. On success: "{documentation type} saved".
- **TR-26** For a type that is not a test, the result and score are saved empty.

**Edit mode.** The same form, opened in place of the record's line in the list:

- **TR-27** All fields are filled from the record. The button reads "Save changes", with Cancel beside it. On success: "Record updated".
- **TR-28** The file field shows only when the record is waiting for a scan or its file was removed, labeled "Scan of the paper test (PDF or photo) *", and is then required. Otherwise the file is left alone (it is changed through Replace file).
- **TR-29** If the record's documentation type or equipment is no longer offered at the location (turned off since), it still shows as selected so the edit does not lose it.

**What the server enforces,** whatever the screen did:

- Adding or changing a record needs `tests` = edit and the employee must be one the user can see.
- The date cannot be in the future.
- A test must have Passed or Failed.
- A non-test has its result and score cleared.
- Changing the documentation type, certification type, location or equipment clears the "labeled automatically" flag (TR-35).
- Saving a file onto a record clears "scan missing" and any "file removed" marker.
- A missing scan can be uploaded only by the Certifier who confirmed the paper test, or an Admin, unless the account's upload rule allows staff (R-106).
- Uploading a file needs `tests` = edit and access to that employee. Opening a file needs the `test_scans` permission and access to that employee.

### A4. The On file list (shared)

Newest first. Each record shows three lines:

1. For a test, a green Passed or red Failed tag. Then the documentation type in bold, the date, and the score if there is one.
2. Certification type · location · equipment (short names) · proctor.
3. The file state and actions:

| State | Shows |
|---|---|
| File on record | "View file" (needs `test_scans`). Opens the file in a new tab through a link that expires in 5 minutes |
| Waiting for a scan | Amber "Scan missing", or red "Scan overdue" once past its due time. The tooltip says who confirmed it on paper and who may upload |
| File was removed | Red "File removed. Upload the correct one." The tooltip gives the reason |
| Never had a file | "no file" |

- **TR-30** Empty list: "No records yet."
- **TR-31** **Edit** shows for Admin on every record.
- **TR-32** A non-admin with `tests` = edit gets **Upload scan** on a record waiting for a scan (when the upload rule lets them), and **Upload file** on a record whose file was removed. They get no general Edit.
- **TR-33** **Replace file** and **Remove file** show for Admin on a record that has a file, when file removal reasons are set up. Both run the shared removal flow (R-108): a reason is required, the file is hidden at once and held for 30 days.
- **TR-34** Admin also sees an amber "Labeled automatically" tag on records whose types were filled in by the system when old records were brought over. Editing the labels clears it.

### A5. Bulk upload

For filing a stack of scanned documents of one kind in one go.

Instructions on the page: "Name each file with the EID, for example **99000001.pdf**. The documentation and certification type apply to every file. Each record goes to the person's home location. Rows without a date are skipped."

- **TR-40** Controls: Documentation type * (defaults to Client written test), Certification type * (defaults to New Certification), **Choose files** (many at once; PDF, JPEG, PNG), "Proctor for all" (optional), "Fill empty dates with" (a date, not in the future).
- **TR-41** Each file is matched to a person by the first run of 4 to 12 digits in its name. The EID must belong to an **active** employee the user can see. Otherwise the row shows "No matching EID" and is never saved.
- **TR-42** A table lists every file: File, Employee (name and EID link), Location (home), Date (editable), Result (Passed / Failed, defaults to Passed, shown only when the type is a test), Status.
- **TR-43** "Fill empty dates with" puts that date on every row that has none. Rows keep any date already typed.
- **TR-44** Above the table: a button "Save N records" (N = matched rows with a date; disabled at 0) and a line "X not matched · Y need a date · Z saved".
- **TR-45** Save works through the rows one at a time. Each row shows "Saving…", then a green "Saved" or a red "Failed". A failed row shows its reason and does not stop the rest. A future date fails that row.
- **TR-46** Each saved record gets: the batch's documentation and certification type, the person's home location, the row's date and result, the batch proctor, the file, and no equipment.
- **TR-47** At the end: "N records saved". Saved rows lock. Failed rows can be fixed and saved again.

### A6. All records

Every record the user can see, newest first.

- **TR-50** Filters: documentation type, certification type, the branch / group / location pickers, "Labeled automatically only", "Scan missing only". A search box "Search EID or name" and a filter box under each column heading.
- **TR-51** A count of the rows showing ("103 records") and an **Excel** button.
- **TR-52** Columns: Date, EID (link to the person), Name, Documentation type, Certification type, Location, Equipment, Result, File.
- **TR-53** The Documentation type cell also carries: the account in parentheses for a client written test, an amber "Auto" tag when labeled automatically, and the Scan missing / Scan overdue tag.
- **TR-54** Equipment shows short names, one per line. Result shows Passed or Failed for tests and is blank otherwise. File shows "View" when there is a file and the user has `test_scans`.
- **TR-55** Empty: "No records match." A failed load shows the error in place of the table.
- **TR-56** Excel exports exactly the rows showing after all filters, to `Training_Records`, with columns: Date, EID, Last name, First name, Documentation type, Certification type, Account, Location, Equipment, Result, Score, Proctor, Labeled automatically.
- **TR-57** This view is read-only. Editing is done from One employee or the employee profile.

### A7. Permissions summary

| What | Needs |
|---|---|
| The page, adding a record, bulk upload | `tests` = edit |
| Seeing records on the employee profile | `tests` = view or edit |
| Opening a file | `test_scans` |
| Editing any field of a saved record | Admin |
| Uploading a missing scan | Admin, or the confirming Certifier, or any `tests` = edit user when the account's rule is "Certifier or staff later" |
| Uploading a file after removal | `tests` = edit |
| Replace file, Remove file | Admin |

Defaults: Staff and Certifier have `tests` = edit. Client has `tests` = view, so no page.

### A8. Where the rebuild must differ from the current app

| Current app | Rebuild |
|---|---|
| "Only Admin can edit a record" is a rule in the screen only. The database lets any user with `tests` = edit change any field of any record they can see (new defect D15) | Enforce it in the database: a non-admin update may only attach a file to a record that is waiting for one. Everything else is refused. Script R1 |
| The database does not check that the record's location is one the user can see, or that the documentation type belongs to that location's account (D15) | Check both in the database on insert and update |
| Bulk upload offers every active documentation type, including one that belongs to a single account, and will file it on a person at a different account | Bulk upload checks each row: the type must apply to that person's home location. A row that fails says why |
| If the file uploads and the record then fails to save, the file is left behind with nothing pointing at it | Remove the uploaded file when the record save fails. Do the same in bulk upload |
| A file over 10 MB or of the wrong kind fails at upload with a raw storage error | Check size and kind before uploading and say it plainly: "That file is over 10 MB." / "Only PDF, JPEG or PNG." |
| Bulk upload will file the same document twice if the same files are chosen again | Before saving, flag a row when that person already has a record of the same type on the same date: "Looks like a duplicate". The user can still save it |
| Two files for the same EID in one batch both save without comment | Fine to save both, but mark them so the user sees it |
| All records loads every record into the browser | Fine at today's size. Page it from the server (50 or 100 rows at a time) with the filters applied in the query, so it holds up at tens of thousands of records. Excel export fetches all matching rows |
| Filters are branch, group, location | Add **Account** in front (R-320). Show the group next to the location code wherever more than one group is in view, because codes repeat (D2). Filter by location ID |
| "Today" for the date limit comes from the browser clock | Use the app time zone setting (D10) |
| The client written test is found by a fixed internal code | Keep the code, but take the name shown from the type and the account. No account name in the code (D10) |
| File links expire after 5 minutes and nothing records who opened a file | Keep the 5 minutes. Write "Opened training file" to the activity log with the record and the user |
| The whole tab is one function with three inner functions | Separate components (Part B) |

---

## Part B. Prompt for Replit Agent

```
Build the Training records page. The full spec is docs/11_Training_Records_Spec_and_Prompt.md, Part A. Every requirement there (TR-01 to TR-57, and sections A7 and A8) is in scope. Read it first, along with requirements R-100 to R-108 in docs/01_Requirements.md and defects D2, D10 and D15 in docs/06_Known_Defects_and_Fixes.md. The old app's renderTests, recordForm, recordList and employeePicker functions in app/app.js, and the written_tests table, its triggers and policies in database/fl_setup.sql and database/38_test_upload_setting.sql, are a behavior reference only. Do not copy their structure or layout.

STRUCTURE
Build these as separate React components with typed props:
- TrainingRecordsPage: the three tabs. The route takes an optional employee ID so other pages can open it on a person.
- EmployeePicker: search active employees by name or EID. Shared.
- RecordForm: add and edit. Shared with the employee profile and the Add employee wizard. Do not build a second form anywhere.
- RecordList and RecordLine: the On file list. Shared with the employee profile.
- RequiredTestChips: shared.
- BulkUpload and BulkUploadTable.
- AllRecordsTable.
- FileCapture: Take photo and Choose file. Reuse the one from Add employee.
- Reuse, do not rebuild: ScopeFilter, the file removal flow, the Excel export helper, the signed-link file opener.
Put the pure logic in one tested module: which documentation types apply to a location, which tests are required at a location and when, EID extraction from a file name, and the row checks for bulk upload.

DATA AND WRITES
- Records: table written_tests. All records view: v_records.
- Lookups (documentation types, certification types, locations, combos, equipment by location, gate rules, accounts) come from the lists loaded at sign-in.
- Upload: bucket employee-documents, path {EID}/written-test-{timestamp}.{ext}. Shrink photos to 1800 px on the longest side and save as JPEG. Leave PDFs alone. Check size (10 MB) and kind (PDF, JPEG, PNG) before uploading.
- Upload first, then save the record. If the save fails, delete the file you just uploaded.
- Open a file with a signed link that expires in 5 minutes, and log it.
- No delete, anywhere.
- After a save, invalidate the queries for that person's records, the required-test chips, and All records.

DATABASE (script R1, I will review before it runs)
Add to written_tests:
- On update by a non-admin: allow only setting file_path on a row where scan_pending is true or file_removed_at is set. Refuse any other change with a plain message. Keep the existing rule about who may upload a pending scan.
- On insert and update: the location must be one the caller can see, and the documentation type must be for all accounts or for that location's account.
Write a role test for each rule.

RULES THAT ARE EASY TO GET WRONG
1. Result and Score show only when the documentation type is a test. A non-test saves with no result.
2. The documentation types and the equipment list depend on the chosen location. Changing the location refreshes both.
3. A new record always needs a file. An edit only asks for a file when the record is waiting for a scan or its file was removed.
4. Only Admin gets Edit. Other users with tests = edit only get Upload scan or Upload file, and only when the rule allows.
5. Bulk upload matches the first run of 4 to 12 digits in the file name, to an active employee the user can see. Unmatched rows are never saved.
6. Bulk upload saves row by row. One failure does not stop the rest, and every failure says why on its own row.
7. Bulk records go to each person's home location with no equipment.
8. Excel exports what the filters show, not everything.
9. A location is identified by its ID. Show the group with the code.
10. Show the server's message when it refuses a save. Never swallow it.

LAYOUT
You have freedom on the look. One employee is used on a phone next to a scanner or a stack of paper: form first, list below on a narrow screen, large touch targets, the camera one tap away. Bulk upload and All records are desktop work: wide tables that scroll inside their card.

ACCESSIBILITY
Every field has a visible label. Passed and Failed carry text, not only color. Errors are tied to their field. The bulk table announces each row's status change.

WHEN DONE
Run the checks in Part C and tell me which pass. List anything in Part A you did not build.
```

---

## Part C. Acceptance checks

Use test EIDs in the 99000001 range only.

Page and picker

- [ ] A user with `tests` = view, and a Client, cannot reach the page by menu or by address.
- [ ] The search finds a person by part of a name and by part of an EID, and never lists a terminated person.
- [ ] Opening the page from an employee's profile lands on One employee with that person picked.
- [ ] The chips show each required test for the person's home location as on file or missing, and change after a passed test is saved.

Record form

- [ ] Picking a test type shows Result and Score. Picking a sign-in sheet hides them, and the record saves with no result.
- [ ] Changing the location changes the documentation types to that account's and the equipment to that location's.
- [ ] Each missing required field gives its own message. A future date is refused.
- [ ] Saving without a file is refused.
- [ ] A phone photo saves as a JPEG no larger than 1800 px on its longest side. A PDF saves unchanged.
- [ ] A 12 MB file, and a .docx, are refused before upload with a plain message.
- [ ] With the record save forced to fail, no file is left in storage.
- [ ] After a save the record appears at the top of On file without a reload.

On file list

- [ ] A test shows Passed or Failed. A non-test shows no result tag.
- [ ] View file opens the file for a user with `test_scans` and does not show for a user without it. An "Opened training file" entry appears in the activity log.
- [ ] A record saved as "scan to follow" shows Scan missing, then Scan overdue after the due time.
- [ ] Admin sees Edit on every record. Staff see no Edit.
- [ ] Under "Certifier can scan later", only the confirming Certifier and Admin see Upload scan. Under "Certifier or staff later", Staff see it too.
- [ ] Uploading the scan clears the Scan missing tag.
- [ ] Admin removing a file leaves "File removed. Upload the correct one." and a Staff user can then upload a new file.
- [ ] There is no way to delete a record.

Database rules (D15)

- [ ] A Staff user sending an update straight to the database to change a record's result or date is refused.
- [ ] A Staff user sending an insert with a location outside their access is refused.
- [ ] An insert with one account's documentation type on a location in another account is refused.

Bulk upload

- [ ] Files named 99000001.pdf and "Test 99000002 scan.jpg" match the right people. A file with no EID, an unknown EID, or a terminated person's EID shows "No matching EID".
- [ ] "Fill empty dates with" fills only rows without a date.
- [ ] The Save button counts only matched rows with a date. Rows without a date are skipped.
- [ ] With a test type picked, each row has a Result. With a non-test type, the column is gone.
- [ ] One bad row (future date) fails with its reason and the other rows save.
- [ ] Each saved record is at the person's home location with the batch types and proctor.
- [ ] Choosing an account-specific type flags rows for people at other accounts and does not save them.
- [ ] Choosing the same files a second time flags the rows as likely duplicates.

All records

- [ ] Each filter narrows the list and the count. The two checkboxes work together with the other filters.
- [ ] With location code B18 in two groups, filtering to one shows only that one's records, and the Location column shows the group (D2).
- [ ] A user with two accounts sees the Account filter. A user with one does not.
- [ ] Excel contains exactly the rows showing, with the columns in TR-56.
- [ ] Clicking an EID opens the person on the Employees page.
- [ ] With more than one page of records, paging and filters still give the right counts.

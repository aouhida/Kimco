# Evaluators, Documentation Types, Certification Types and Reason Lists: Technical Requirements and Replit Prompt

Covers four setup pages under People: **Evaluators** (the certifiers), **Documentation types** with its **Document rules**, **Certification types** and **Reason lists**.

Written December 14, 2026 from the live test site (signed in as an Admin), the live code (`renderEvaluators`, `renderDocTypes`, `renderDocRules`, `fixDocName`, `renderCertTypes`, `renderReasons`, `listEditor`), and script `47_document_rules.sql` read on GitHub.

All four pages were opened live, and one group was expanded in Document rules. Nothing was added, edited, turned off, deleted, or had a rule changed, so those actions are specified from the code and the script.

**Script 47 is new since my last review** (repo commit `6d598d7`). It replaced the old "Before eval / Before scheduling" switches and per-location gate rules with **Document rules** per account. Requirements R-103 and R-104 and the Training records spec (file 11) were written against the old design; file 11 has been updated to match, and section A3 here is now the reference.

This expands R-103, R-104, R-183 to R-185 and R-109. Part A is the spec. Part B is the prompt to paste into Replit Agent. Part C is the checklist.

---

## Part A. Technical requirements

### A1. What the four pages share

All four are Admin only and use the same list editor as the Equipment lists (file 12, section A2):

- **SET-01** An **Add** card with the fields and an Add button. A missing required field is refused. On success the inputs clear and the row appears in order.
- **SET-02** The list has Search, "Show turned off", a count "N shown · M active", and a filter box under each column heading.
- **SET-03** Rows are edited in place. A row's **Save** lights up only after something in it changes. On success: "Saved".
- **SET-04** An **Active** checkbox on each row saves at once ("Turned on" / "Turned off") and flips back if the save fails. Turned-off rows are hidden unless "Show turned off" is ticked.
- **SET-05** Nothing is deleted, with one exception: an unused documentation type (SET-27). Turning something off retires it from pickers and keeps it on past records.
- **SET-06** Every change is written to the activity log by the database.
- **SET-07** After any change, every page that uses these lists picks it up without a reload.

### A2. Evaluators (certifiers)

The people who run hands-on evals. The app calls the role "Certifier" in most places and this page "Evaluators"; they are the same thing.

Help line: "People who run hands-on evals. Their name prints as the instructor on the badge. Leave group blank if they cover all groups. Link each evaluator to their app login so they see their eval appointments (and, next round, get requests in their inbox)."

| Field | Rules |
|---|---|
| Full name * | Prints as the instructor on the badge, exactly as typed |
| Group | "All groups" (blank) or one active group |
| App login (gets eval requests) | "No login linked", or one active user who is not a Client, shown as "Name (email)" |
| Active | On / off |

- **SET-10** Sorted by name.
- **SET-11** A certifier can exist with no login. They can be picked on an eval, and nothing reaches them in the app.
- **SET-12** Linking a login is what makes the app personal for that user: their appointments, the My day and Waiting on me cards, "My follow-ups", and eval requests in their Inbox.
- **SET-13** Who a certifier can be booked for is decided by their **login's access**, not by the Group field: when an eval is booked or reassigned, the certifier's login must be able to see that employee. A certifier with no login is not checked. An Admin login can see everyone. (Database rule, script 40.) A traveling certifier gets more groups added on Users and access.
- **SET-14** Turning a certifier off removes them from the pickers. Evals and badges that name them keep the name.

On the test site: 4 certifiers, one with a linked login.

### A3. Documentation types and Document rules

One page, two parts: the list of types on top, the rules below.

**The list of types**

Help line: "What a training or certification record is. **Test** means it has a pass or fail result. Which accounts use a type, and when it is required, is set in Document rules below. Once a type has records, its name and Test setting are locked: use **Fix spelling** for a typo, or turn it off and add a new type."

| Column | Rules |
|---|---|
| Name * | Unique |
| Test (pass/fail) | Yes / No, default No. A test record must carry Passed or Failed |
| Order | Number, default 100. Sets the order types appear everywhere |
| Used by | Read-only: the accounts whose rule for this type is anything but "Not used", or "No accounts" |
| Records | Read-only: how many training records use this type |
| (action) | See SET-25 to SET-27 |
| Active | On / off |

- **SET-20** Sorted by Order.
- **SET-21** **Name lock.** Once a type has at least one record, its Name and Test fields are disabled in the list, with the tooltip "Locked: this type has records". The database refuses the change too, with a plain message.
- **SET-22** Order and Active can always be changed.
- **SET-23** Three types are **built-in** and the app relies on them by an internal code: Kimco forklift test, Client written test, and one "other" type. Built-in types can be turned off but never deleted.
- **SET-24** The Client written test shows the account's name after it wherever it appears for a location, as in "Client written test (Maersk)".
- **SET-25** A type **with records** shows **Fix spelling**. It opens a small dialog: "This type has records, so every record shows the new name. Use this for typos only. For a real change, turn this type off and add a new one." Fields: New name * (80 characters max) and Reason * (at least 3 characters, 200 max). Refusals: "Enter the new name.", "The name did not change.", "Give a short reason.", and from the server "Another type already has that name." On success: "Name fixed". The reason is kept in the activity log.
- **SET-26** A **built-in type with no records** shows a gray "Built-in".
- **SET-27** Any **other type with no records** shows a red **Delete**. Confirmation: "Delete "{name}"? It has no records. This is kept in the activity log." The server checks again and also removes the type's rules. On success: "Deleted".

On the test site: 6 types (Maersk Forklift Packet, Maersk Post Incident Eval, Kimco forklift test, Client written test, Training sign-in sheet, Eval form).

**Document rules**

This is where each account says which documents it uses and when each one is required.

Help text: "Pick a type. Set the rule once per account. Open a group to override a single location only when it is different. **Required at hire:** the employee shows Incomplete until it is on file. **Before scheduling:** needed before an eval can be booked. **Same visit:** needed on or before the eval date. **Optional:** kept, nothing is blocked. **Not used:** hidden for that account. A test needs a pass. Any other type needs a record on file."

The five rules:

| Rule | Stored as | Effect | Tag color |
|---|---|---|---|
| Required at hire | `hire` | The employee shows as Incomplete until it is on file. Does not block an eval | Red |
| Before scheduling | `schedule` | An eval cannot be booked until it is on file | Amber |
| Same visit | `eval` | An eval can be booked. It cannot be saved unless the document is on file, dated on or before the eval date | Neutral |
| Optional | `optional` | Kept on file. Blocks nothing | Gray |
| Not used | `off` | The type is not offered at that account's locations | Gray |

- **SET-30** "On file" means: for a test, a **passed** record of that type; for any other type, any record of that type. Since script 47, rules apply to every type, not only tests.
- **SET-31** The rule in effect for a type at a location is decided in this order: the location's own override if it has one, else its account's rule, else Optional.
- **SET-32** A row of buttons picks the type being edited, one button per active type. It starts on Client written test.
- **SET-33** Below, one block per active account: the account name, an **Account rule** dropdown with the five rules, and a tag showing the current rule. Changing the dropdown saves at once: "Saved: {type} is {rule} at {account}".
- **SET-34** Inside each account, one collapsible line per active group: the group name, "Branch {n} · N locations", and at the right either a gray "Same as account" or an amber "N overrides".
- **SET-35** Opening a group shows its locations: Location, Rule, In effect. The Rule dropdown starts with "Same as account ({rule})" followed by the five rules. In effect shows the tag for the rule that applies, plus "Override" when the location has its own.
- **SET-36** Picking a rule for a location saves at once: "Saved: {type} is {rule} at {location}". Picking "Same as account" removes the override: "Saved: {type} is back to the account rule at {location}".
- **SET-37** An account with no groups: "No groups set up for this account yet." No accounts at all: "No accounts yet. Add them in Accounts and locations."
- **SET-38** The chosen type and which groups are open stay as they were after each save.
- **SET-39** **Check it.** A card at the bottom: "Check it: what a new hire needs at [location]", with a dropdown of every active location as "group · code". It shows a tile for every active type with the tag of the rule in effect there. This is the quick way to confirm a setup before going live with an account.
- **SET-40** Only Admin can change a rule, checked by the database. Every signed-in role can read the rules, because the forms need them.

**Where the rules bite** (already built into the database; the screens must respect it and show the server's message):

- Booking an eval is refused when a "Before scheduling" document is missing.
- Saving an eval is refused when a "Before scheduling" or "Same visit" document is missing as of the eval date.
- The training record form only offers types that are not "Not used" at the chosen location.
- The chips on an employee show each "Before scheduling" and "Same visit" document as on file or missing.

### A4. Certification types

Why a certification, record or eval happened.

Help line: "Why a certification or record happened. Required on every record, eval and eval appointment. Icon and color show on the eval calendar, appointments and inbox. Turn one off to retire it without losing history."

| Field | Rules |
|---|---|
| Name * | Unique |
| Icon | One of 12: star, alert circle, alert triangle, forklift, map pin, refresh, shield check, school, tool, flag, certificate, circle plus. Default star |
| Color | One of 7: Green, Amber, Red, Blue, Purple, Teal, Gray. Default Gray |
| Order | Number, default 100 |
| Looks like | Read-only preview of the badge: icon, name and color together |
| Active | On / off |

- **SET-50** Sorted by Order.
- **SET-51** Five are built-in, known to the app by an internal code: New Certification (the default on every form), Recertification (suggested when the person already holds a card there), Post-Incident Certification, Equipment Add-On, Site-Specific Certification.
- **SET-52** No deletes. A turned-off type stays on old records and still shows when one of them is edited.

### A5. Reason lists

The choices people pick instead of typing free notes.

Help line: "The choices people pick instead of typing notes. Candidate notes belong in Bullhorn. **Asks for detail** shows a short text box (200 characters max), for choices like Other or Needs retraining. Turn a choice off to retire it. Past records keep their wording."

| Field | Rules |
|---|---|
| List * | One of five: Decline an eval, Cancel an eval, Propose a new time, Eval feedback, Remove a file |
| Choice * | 1 to 80 characters. No semicolon and no colon (placeholder: "No ; or : characters") |
| Asks for detail | Yes / No, default No. Yes makes the user type a short note when they pick it |
| Order | Number, default 100 |
| Active | On / off |

- **SET-60** The five lists are fixed. Admin manages the choices inside them, not the lists.
- **SET-61** A chosen reason is saved on the record as its text, so later edits or turning a choice off never change history.
- **SET-62** The Remove a file list also acts as a switch: file removal is only offered when that list has choices.
- **SET-63** No deletes.

On the test site: 27 choices across the five lists, each list ending in "Other" with Asks for detail on.

### A6. Where the rebuild must differ from the current app

| Current app | Rebuild |
|---|---|
| The role is "Certifier" in most places, but the page, the menu and several headings say "Evaluators" | One word everywhere on screen: **Certifiers**. Table and column names stay as they are |
| The Evaluators help text says requests reach the inbox "next round". They already do | Fix the text |
| The same login can be linked to two certifier rows, which splits that person's calendar and follow-ups | One login, one certifier. Enforce in the database after checking existing data. A login already linked shows as taken in the dropdown |
| The Group field looks like it controls where a certifier works. It does not: the login's access does | Under each certifier, show read-only "Can be booked at: …" from their login's access, with a link to Users and access. Keep Group as their home group |
| Turning a certifier off is instant, even with evals booked | Ask first when they have open appointments: "N open evals are assigned to {name}. Reassign them first, or turn off anyway?" |
| "Required at hire" marks a person Incomplete but never blocks an eval. That is a design choice, and easy to misread | Keep the behavior. Say it in the rule's help text: "Does not block an eval." Confirm with me whether it should (open question) |
| Changing an account rule saves the moment the dropdown changes, with no undo and no warning, even when it will start blocking evals for hundreds of people | Before saving a stricter rule, show the effect: "N active people at {account} do not have this on file. M of them have an eval booked." Then save. Looser rules save at once |
| A new account gets no document rules until someone sets them, and silently falls back to old defaults | When an account is created, copy its rules from a chosen existing account, or start every type on Optional. Show accounts with unset rules in amber |
| Document rules list every account down one long page | Add the Account filter and a search. Keep the "Check it" card |
| The old Before eval / Before scheduling columns, the per-type Client column and the old gate rules table are still in the database, unused | Build nothing on them. Listed under D14 |
| Built-in certification types can be turned off, including New Certification, which every form defaults to | Refuse turning off New Certification. Refuse turning off the last active type |
| Reason choices from all five lists are mixed in one table sorted by Order | Show one tab or section per list |
| A list can be left with no active choices, which breaks its screen: nobody can decline, cancel or propose | Refuse turning off the last active choice in a list, except Remove a file, where it is the intended off switch. Say what it does |
| The same choice can be added twice to a list | Refuse a duplicate inside a list, capitals ignored |
| Raw database errors on duplicates and on the ; and : rule | Plain messages, tied to the field |
| Add buttons do not guard against a failed save | Show the error and keep what was typed |

---

## Part B. Prompt for Replit Agent

```
Build four setup pages: Certifiers (called Evaluators in the old app), Documentation types with Document rules, Certification types, and Reason lists. The full spec is docs/14_Setup_Lists_Spec_and_Prompt.md, Part A. Every requirement there (SET-01 to SET-63, and section A6) is in scope. Read it first, along with R-103, R-104, R-109 and R-183 to R-185 in docs/01_Requirements.md, docs/11_Training_Records_Spec_and_Prompt.md (the record form reads these lists), and database/47_document_rules.sql, database/40_certifier_campus_check.sql. Where an older document describes "gate rules" or "Before eval / Before scheduling" switches, script 47 and this spec replace it.

RECONCILE FIRST, THEN BUILD
Parts of this already exist in this project from earlier prompts (Prompt 2 covers setup lists; Prompts 4, 5 and 6 read them). Before writing any code:
1. Search the project for what is already built: the generic ListEditor; any Evaluators, Certifiers, Documentation types, Gate rules, Certification types or Reason lists page or route; the lookup queries for these tables; any helper that answers "which documentation types apply here", "what is required at this location" or "is this on file"; the certification type badge component; the reason picker used in the decline, cancel, propose, feedback and file removal dialogs.
2. Give me a short table before you change anything: sections A2 to A6 of Part A, marked Already built, Partly built or Missing, with the file where each lives. List every place that still uses the old gate rules or the old Before eval / Before scheduling switches.
3. Then extend what exists. Do not build a second copy of a page, component, hook, helper or database function that already does the job. If an existing piece is close but wrong, change it and update its callers.
4. Keep one source of truth for document rules: one function, docRule(type, location), that every screen calls: the training record form, the required-document chips, scheduling, Record eval, Today's evals and the dashboard. It must give the same answer as the database function doc_rule. Replace every older gate-rule lookup with it and delete the old ones.
5. Use the one ListEditor for all of these pages. Add options to it (read-only extra columns, a per-row action, locked fields, grouping) instead of forking it.
6. Match the app as built: same layout shell, table, form, tag, dialog and toast components, same naming and folder layout. Use "Certifier" as the word on screen everywhere, and update existing screens that still say "Evaluator".
7. Do not break what works. Scheduling, Record eval, Training records, the calendar, the inbox and badges all read these lists. Run the existing tests before and after.
8. Where this spec and the existing build disagree, stop and list the differences for me instead of picking one silently.

STRUCTURE
- CertifiersPage: ListEditor plus the read-only "Can be booked at" line.
- DocumentationTypesPage: ListEditor with Used by, Records and the per-row action; FixSpellingDialog; DocumentRulesCard (type picker, account blocks, group rows, location overrides); RuleEffectConfirm; CheckItCard.
- CertificationTypesPage: ListEditor with the Looks like preview. Reuse the existing certification type badge.
- ReasonListsPage: one ListEditor per list.
Put the pure logic in one tested module: the rule in effect for a type at a location, "on file" for a type, which types are offered at a location, and which are missing for scheduling and for an eval on a date.

DATA AND WRITES
- Tables: evaluators, doc_types, doc_rules, cert_types, reason_codes. All are in the lookups loaded at sign-in.
- Document rules: write only through rpc set_doc_rule(p_doc, p_client, p_building, p_rule). An account rule passes the account; a location override passes the location; an empty rule on a location removes the override.
- Type usage counts: rpc doc_type_usage. Fix spelling: rpc fix_doc_type_name(p_id, p_name, p_reason). Delete an unused type: rpc delete_doc_type(p_id).
- The other lists: direct insert and update. No deletes.
- After any write, invalidate the lookup queries.

DATABASE (I will review before it runs)
- rpc doc_rule_effect(p_doc, p_client, p_building, p_rule): Admin only, read only. Returns how many active people at that account or location do not have the document on file, and how many of them have an open appointment.
- rpc certifier_reach(): Admin only, read only. For each certifier with a login, the groups and locations that login can see.
- One login per certifier: unique on evaluators.user_id where not null. Report existing duplicates first instead of failing.
- Guards with plain messages: cannot turn off the certification type with code "new"; cannot turn off the last active certification type; cannot turn off the last active choice in a reason list other than file_remove; no duplicate choice in a list, capitals ignored.
- When an account is created, seed its document rules (copy from a chosen account, or Optional for every type).

RULES THAT ARE EASY TO GET WRONG
1. The rule in effect is: location override, else account rule, else Optional. Never read the old switches on the type.
2. "On file" is a passed record for a test, and any record for everything else. Rules apply to every type.
3. "Required at hire" does not block booking or saving an eval. Only "Before scheduling" and "Same visit" do, and "Same visit" is checked against the eval date.
4. "Not used" hides the type at that account's locations. It does not delete records already filed.
5. A type with records has its name and Test setting locked. Fix spelling needs a reason. Only an unused, non-built-in type can be deleted.
6. Built-in types and built-in certification types are found by their code, never by their name.
7. A certifier's reach comes from their login's access. The Group field does not grant or limit anything.
8. A reason is saved on the record as text. Editing or turning off a choice never changes past records.
9. A choice cannot contain a semicolon or a colon.
10. Only Admin writes. Every role reads these lists.
11. Show the server's message when it refuses something, and put the control back the way it was.

LAYOUT
You have freedom on the look, within the app's existing design. These are desktop setup pages. In Document rules, keep the type picker and the account's rule visible while its groups are open, and make an override easy to spot at a glance.

ACCESSIBILITY
Every rule tag carries its text, not only a color. Group rows are buttons that say whether they are open. Locked fields say why. The Looks like preview has a text equivalent.

WHEN DONE
Run the checks in Part C and tell me which pass. List anything in Part A you did not build, every old gate-rule lookup you replaced, and anything already in the project that you changed or removed to avoid a duplicate.
```

---

## Part C. Acceptance checks

Use throwaway names that start with "TEST" and turn them off or delete them afterward.

Access and reconcile

- [ ] Staff, Certifier and Client cannot reach any of the four pages, and a write sent straight to any of these tables is refused.
- [ ] Each page has one menu entry and one route. The word on screen is "Certifier" everywhere.
- [ ] A search of the code finds no remaining read of the old gate rules or the old Before eval / Before scheduling switches.
- [ ] The training record form, the chips, scheduling and Record eval all give the same answer for the same person and location.

Certifiers

- [ ] A new certifier with no login appears in the certifier picker on Record eval.
- [ ] Linking a login makes that user see My day and their own appointments.
- [ ] A login already linked to one certifier cannot be linked to a second.
- [ ] Booking an eval for a person the certifier's login cannot see is refused with a plain message.
- [ ] "Can be booked at" matches the login's access on Users and access.
- [ ] Turning off a certifier with open evals asks first and gives the count. Afterward a past eval and a badge still show their name.

Documentation types

- [ ] A new type appears in Document rules as Optional for every account, and in the record form at every location.
- [ ] A type with records has Name and Test disabled, and sending the change straight to the database is refused.
- [ ] Fix spelling refuses an unchanged name, a blank reason and a name another type already has. After a fix, every record shows the new name and the reason is in the activity log.
- [ ] A type with no records and no built-in code can be deleted, with a confirmation. A built-in type and a type with records cannot, including by a direct call.
- [ ] Used by and Records match the rules and the record count.

Document rules

- [ ] Setting an account to "Before scheduling" for a test blocks booking an eval for a person without a pass, and allows it once a pass is filed.
- [ ] Setting "Same visit" allows booking, blocks saving the eval without the document, and allows it when the document is dated on the eval date.
- [ ] Setting "Before scheduling" on a sign-in sheet (not a test) blocks booking until any record of that type is filed.
- [ ] Setting "Not used" removes the type from the record form at that account's locations and leaves existing records in place.
- [ ] Setting "Required at hire" marks a person without the document as Incomplete and does not block their eval.
- [ ] A location override takes effect for that location only, shows "Override", and the group line shows "1 override". Choosing "Same as account" removes it.
- [ ] Moving to a stricter account rule shows how many people lack the document and how many have an eval booked, before saving.
- [ ] The Check it card shows the rule in effect for every type at the chosen location, including an override.
- [ ] A newly created account has a rule for every type.
- [ ] The chosen type and open groups stay put after a save.

Certification types

- [ ] A new type with an icon and color shows that badge on the calendar and in the inbox.
- [ ] New Certification cannot be turned off. The last active type cannot be turned off.
- [ ] A turned-off type is gone from the forms and still shows on an old record.

Reason lists

- [ ] Each of the five lists shows its own choices in Order.
- [ ] A choice with ";" or ":" is refused with a plain message. So is a duplicate in the same list.
- [ ] A choice with Asks for detail makes the user type a note when they pick it, limited to 200 characters.
- [ ] The last active choice in Decline an eval cannot be turned off.
- [ ] Turning off every Remove a file choice removes the Remove file and Replace file actions, and the page says so first.
- [ ] Rewording a choice does not change a past record that used it.

Everywhere

- [ ] Every add, change, toggle, rule change, spelling fix and delete appears in the activity log.
- [ ] A change on any of these pages shows up in the forms that use it without a reload.

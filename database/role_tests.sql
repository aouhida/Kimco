-- FL Cert App: database rule tests (Deliverable 8). Tests 22 to 24 need file 45. Tests 25 to 29 need file 46.
-- Run in the Supabase SQL Editor of the NEW project, ONE block at a time.
-- Each block pretends to be one test login, runs one statement, then rolls back. Nothing is saved.
-- Needs: the DC test data loaded, and each test login has signed in once and changed its temporary password
-- (until then, by design, that login sees no data at all).
-- 'aal2' = signed in with the two-step code; 'aal1' = password only.
-- Verified on a local copy of fl_setup.sql + DC test data on 11/28/2026: every result matched.

-- Test 1: Staff sees only Redlands (82 Maersk) and Hesperia (88 Maersk)
-- Expected: 38
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 2: Certifier sees only Redlands
-- Expected: 22
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'alfred.pennyworth@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 3: Client sees only Redlands (82 Maersk) and Mira Loma (86 Maersk)
-- Expected: 34
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 4: Client sees no Hesperia people (B204, B206)
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from employees e join buildings b on b.id = e.home_building_id join campuses c on c.id = b.campus_id where b.code in ('B204', 'B206');
rollback;

-- Test 5: Admin with two-step code sees everyone
-- Expected: 50
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 6: Admin WITHOUT two-step code sees nothing
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 7: Client cannot add an employee
-- Expected: ERROR: new row violates row-level security policy
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
insert into employees (bullhorn_id, first_name, last_name) values (99000999, 'Test', 'Client');
rollback;

-- Test 8: Client cannot edit an employee
-- Expected: rows_changed = 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
with u as (update employees set first_name = first_name returning 1) select count(*) as rows_changed from u;
rollback;

-- Test 9: Staff cannot edit Mira Loma people
-- Expected: rows_changed = 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
with u as (update employees set first_name = first_name where home_building_id in (select b.id from buildings b join campuses c on c.id = b.campus_id where c.name ilike '%mira%') returning 1) select count(*) as rows_changed from u;
rollback;

-- Test 10: Staff cannot change an Employee ID
-- Expected: ERROR: The Employee ID cannot be changed after it is created.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
update employees set bullhorn_id = 99000998 where bullhorn_id = 99000001;
rollback;

-- Test 11: Admin cannot change an Employee ID either
-- Expected: ERROR: The Employee ID cannot be changed after it is created.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
update employees set bullhorn_id = 99000998 where bullhorn_id = 99000001;
rollback;

-- Test 12: Admin cannot delete an employee
-- Expected: ERROR: permission denied for table employees
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
delete from employees where bullhorn_id = 99000001;
rollback;

-- Test 13: Admin cannot delete the activity log
-- Expected: ERROR: permission denied for table audit_log
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
delete from audit_log;
rollback;

-- Test 14: Admin cannot edit the activity log
-- Expected: ERROR: permission denied for table audit_log
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
update audit_log set id = id;
rollback;

-- Test 15: Staff cannot read the activity log
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from audit_log;
rollback;

-- Test 16: Staff sees only their own user record
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from app_users;
rollback;

-- Test 17: Staff cannot change settings
-- Expected: rows_changed = 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
with u as (update app_settings set updated_at = updated_at returning 1) select count(*) as rows_changed from u;
rollback;

-- Test 18: Client cannot see appointments
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from appointments;
rollback;

-- Test 19: Client cannot see notifications
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from notifications;
rollback;

-- Test 20: Staff cannot see Bullhorn sync logs
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from sync_runs;
rollback;

-- Test 21: Not signed in (anon) cannot read anything
-- Expected: ERROR: permission denied for table employees
begin;
set local role anon;
select count(*) from employees;
rollback;

-- ===== Added with file 45 (access by branch, customer, campus or location) =====

-- Test 22: Client limited to 2 locations sees only the people at those 2
-- Expected: 2
begin;
delete from user_access where user_id = (select id from app_users where email = 'maxwell.lord@example.com');
insert into user_access select (select id from app_users where email = 'maxwell.lord@example.com'), 'location', b.id from buildings b order by b.code limit 2;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 23: A client login cannot be given a whole branch
-- Expected: ERROR: A client login cannot be given a whole branch. Pick its company or locations.
begin;
insert into branches (id, name) values ('00000000-0000-0000-0000-0000000000b1', 'Test Branch');
insert into user_access values ((select id from app_users where email = 'maxwell.lord@example.com'), 'branch', '00000000-0000-0000-0000-0000000000b1');
rollback;

-- Test 24: A client login cannot have All customers
-- Expected: ERROR: A client login cannot have All customers.
begin;
update app_users set all_customers = true where email = 'maxwell.lord@example.com';
rollback;

-- Test 25: Staff given the On-Site division sees everyone in its branches (82, 86 and 88)
-- Expected: 50
begin;
delete from user_access where user_id = (select id from app_users where email = 'lois.lane@example.com');
insert into user_access values ((select id from app_users where email = 'lois.lane@example.com'), 'division', (select id from divisions where name = 'On-Site'));
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 26: Staff given branch 88 sees only 88 Maersk people (Hesperia)
-- Expected: 16
begin;
delete from user_access where user_id = (select id from app_users where email = 'lois.lane@example.com');
insert into user_access values ((select id from app_users where email = 'lois.lane@example.com'), 'branch', (select id from branches where name = '88'));
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from employees;
rollback;

-- Test 27: A client login cannot be given a whole division
-- Expected: ERROR: A client login cannot be given a whole branch. Pick its company or locations.
begin;
insert into user_access values ((select id from app_users where email = 'maxwell.lord@example.com'), 'division', (select id from divisions where name = 'On-Site'));
rollback;

-- Test 28: Staff cannot delete setup items
-- Expected: ERROR: Only an admin can delete setup items.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select admin_delete_setup('location', (select id from buildings where code = 'B219'));
rollback;

-- Test 29: Even an Admin cannot delete a location that is in use
-- Expected: ERROR: This location is in use, so it can only be turned off.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select admin_delete_setup('location', (select b.id from buildings b where exists (select 1 from employees e where e.home_building_id = b.id) order by b.code limit 1));
rollback;

-- ===== Added with scripts R2, R3 and R5 (many accounts, simultaneous assignments) =====
-- Tests 30 and up need R1, R2, R3 and R5 applied. R5 adds 15 fictional people, so the COUNTS in tests 1 to 29
-- above only hold BEFORE R5 is loaded. Run tests 1 to 29, then load R5, then run tests 30 and up.
-- Needs the two R5 logins (lara.northwind = Client of Northwind, sam.northwind = Staff of Northwind).
-- Numbers follow docs/04_Acceptance_Tests.md Part 3. Tests 37 and 39 belong to script R4 (Bullhorn tables).
-- Test 31 differs from the document on purpose: Pax Delaney (99000065) is ASSIGNED at Northwind, so Northwind sees him
-- even though his home is at Maersk. 31 checks that no OTHER Maersk person is visible; 31b checks that he is.

-- Test 30: Maersk Client login sees nobody whose home is at Northwind
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from employees e join buildings b on b.id = e.home_building_id join campuses c on c.id = b.campus_id join clients cl on cl.id = c.client_id where cl.code = 'NWL';
rollback;

-- Test 31: Northwind Client login sees none of the original Maersk people (99000001 to 99000050)
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from employees where bullhorn_id between 99000001 and 99000050;
rollback;

-- Test 31b: Northwind Client login sees the person assigned to Northwind (home at Maersk)
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from employees where bullhorn_id = 99000065;
rollback;

-- Test 32: Northwind Client login sees no Maersk certifications of the moved person
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from certifications where employee_id = (select id from employees where bullhorn_id = 99000064) and building_id not in (select b.id from buildings b join campuses c on c.id = b.campus_id join clients cl on cl.id = c.client_id where cl.code = 'NWL');
rollback;

-- Test 32b: Northwind Client login sees the moved person's Northwind certification
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from certifications where employee_id = (select id from employees where bullhorn_id = 99000064);
rollback;

-- Test 33: Northwind Client login sees no Maersk evals or training records of the moved person
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select (select count(*) from evals where employee_id = (select id from employees where bullhorn_id = 99000064) and building_id not in (select b.id from buildings b join campuses c on c.id = b.campus_id join clients cl on cl.id = c.client_id where cl.code = 'NWL')) + (select count(*) from written_tests where employee_id = (select id from employees where bullhorn_id = 99000064) and building_id not in (select b.id from buildings b join campuses c on c.id = b.campus_id join clients cl on cl.id = c.client_id where cl.code = 'NWL'));
rollback;

-- Test 33b: Northwind Client login sees the Northwind eval and 2 training records of the moved person
-- Expected: 3
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select (select count(*) from evals where employee_id = (select id from employees where bullhorn_id = 99000064)) + (select count(*) from written_tests where employee_id = (select id from employees where bullhorn_id = 99000064));
rollback;

-- Test 34: Maersk Client login cannot see the moved person at all
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from employees where bullhorn_id = 99000064;
rollback;

-- Test 35: Staff with only Maersk campuses sees nobody whose home is at Northwind
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from employees e join buildings b on b.id = e.home_building_id join campuses c on c.id = b.campus_id join clients cl on cl.id = c.client_id where cl.code = 'NWL';
rollback;

-- Test 36: Staff with access at both accounts sees both certifications of the moved person
-- Expected: 2
begin;
insert into user_access select (select id from app_users where email = 'lois.lane@example.com'), 'customer', id from clients where code = 'NWL';
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select count(*) from certifications where employee_id = (select id from employees where bullhorn_id = 99000064);
rollback;

-- Test 38: A Client login cannot be given access from another account
-- Expected: ERROR: A client login can only be given its own company's account, groups or locations.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
insert into user_access select (select id from app_users where email = 'maxwell.lord@example.com'), 'customer', id from clients where code = 'NWL';
rollback;

-- Test 40: Simultaneous assignment: Northwind sees the person whose home is at Maersk, and only his Northwind certification
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from certifications where employee_id = (select id from employees where bullhorn_id = 99000065);
rollback;

-- Test 41: Simultaneous assignment: Maersk still sees him and only his Maersk certification
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from certifications where employee_id = (select id from employees where bullhorn_id = 99000065);
rollback;

-- Test 42: Inactive assignment: Northwind no longer sees him
-- Expected: 0
begin;
update employee_assignments set active = false where employee_id = (select id from employees where bullhorn_id = 99000065);
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from employees where bullhorn_id = 99000065;
rollback;

-- Test 43: Inactive assignment: Maersk still sees him (home unchanged)
-- Expected: 1
begin;
update employee_assignments set active = false where employee_id = (select id from employees where bullhorn_id = 99000065);
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'maxwell.lord@example.com'), true);
set local role authenticated;
select count(*) from employees where bullhorn_id = 99000065;
rollback;

-- Test 44: Re-activated assignment brings Northwind access back
-- Expected: 1
begin;
update employee_assignments set active = false where employee_id = (select id from employees where bullhorn_id = 99000065);
update employee_assignments set active = true where employee_id = (select id from employees where bullhorn_id = 99000065);
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from employees where bullhorn_id = 99000065;
rollback;

-- Test 45: A Client login cannot change assignments
-- Expected: ERROR: Your login does not have permission to change assignments.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select set_assignment((select id from employees where bullhorn_id = 99000051), (select b.id from buildings b where b.code = 'N20'), true);
rollback;

-- Test 46: A Client login cannot write to the assignments table
-- Expected: ERROR: permission denied for table employee_assignments
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
insert into employee_assignments (employee_id, building_id) values ((select id from employees where bullhorn_id = 99000051), (select b.id from buildings b where b.code = 'N20'));
rollback;

-- Test 47: Staff cannot assign a person to a location of an account they do not hold
-- Expected: ERROR: You do not have access to this location.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lois.lane@example.com'), true);
set local role authenticated;
select set_assignment((select id from employees where bullhorn_id = 99000001), (select b.id from buildings b where b.code = 'N20'), true);
rollback;

-- Test 48: Admin can assign a person to a second account (the person becomes visible there)
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select count(*) from set_assignment((select id from employees where bullhorn_id = 99000007), (select b.id from buildings b where b.code = 'N20'), true);
rollback;

-- Test 49: Admin cannot assign a person to the home location (home is already an assignment)
-- Expected: ERROR: This is the person's home location. Move the person instead to change it.
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select set_assignment((select id from employees where bullhorn_id = 99000051), (select home_building_id from employees where bullhorn_id = 99000051), true);
rollback;

-- Test 50: Northwind term is 2 years: its certification expires 2 years after the eval
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select count(*) from certifications where employee_id = (select id from employees where bullhorn_id = 99000051) and expires_on = (issued_on + interval '2 years')::date;
rollback;

-- Test 51: Maersk term is still 3 years
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select least(count(*), 1) from certifications where employee_id = (select id from employees where bullhorn_id = 99000001) and expires_on = (issued_on + interval '3 years')::date;
rollback;

-- Test 52: Badge cards: moved person gets two cards with two different numbers (one per account)
-- Expected: 2
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select count(distinct card_no) from badge_cards((select id from employees where bullhorn_id = 99000064));
rollback;

-- Test 53: Badge cards: a Northwind card carries the Northwind title
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select count(*) from badge_cards((select id from employees where bullhorn_id = 99000064)) where client_code = 'NWL' and card_title = 'Northwind Forklift Operator';
rollback;

-- Test 54: Reused code B128: a Northwind person gets one card with the Northwind address, not the Maersk one
-- Expected: 1
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal2')::text from auth.users where email = 'amanda.waller@example.com'), true);
set local role authenticated;
select count(*) from badge_cards((select id from employees where bullhorn_id = 99000060)) where location like '%Testville%' and card_no = 'FL-99000060-NWL-B128';
rollback;

-- Test 55: Northwind Client login does not see the Maersk home location of the assigned person
-- Expected: 0
begin;
select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'lara.northwind@example.com'), true);
set local role authenticated;
select count(*) from v_person_status where bullhorn_id = 99000065 and (building is not null or home_building_id is not null);
rollback;


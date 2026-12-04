-- ============================================================================
-- R5: FAKE test data for a second account (needed by the cross-account tests)
--
-- WHAT THIS LOADS (all fictional; never run it on a database with real people)
--   * Account "Northwind Logistics" (code NWL): 2-year certification term, its own badge title
--     and authorization text, 4 lines per card.
--   * Two groups in other time zones:
--       "Northwind East"  (America/New_York)  with locations N10 and N20
--       "82 Maersk"       (America/Chicago)   with location B128
--     "82 Maersk" is the same NAME as an existing Maersk group, and B128 is the same CODE
--     as an existing Maersk location. This is on purpose: it proves nothing depends on
--     names or codes being unique across accounts.
--   * 15 people, Employee IDs 99000051 to 99000065:
--       99000051-55 home N10, 56-59 home N20, 60-63 home B128 (Northwind),
--       99000064 moved from Maersk B128 to Northwind N10, certified at BOTH,
--       99000065 home is Maersk B18, ALSO ASSIGNED at Northwind N20 (simultaneous), certified at both.
--   * Two logins (create them first in Authentication > Users, same as the other test logins):
--       lara.northwind@example.com  Client login for Northwind
--       sam.northwind@example.com   Staff login for Northwind
--
-- Run after R1, R2, R3 and the original DC test data (parts A and B).
-- Safe to run more than once: people that already exist are skipped.
-- ============================================================================

do $$
declare v_missing text;
begin
  v_missing := concat_ws(', ',
    case when not exists (select 1 from auth.users where lower(email) = 'lara.northwind@example.com') then 'lara.northwind@example.com' end,
    case when not exists (select 1 from auth.users where lower(email) = 'sam.northwind@example.com') then 'sam.northwind@example.com' end);
  if v_missing <> '' then raise exception 'Create these logins first in Authentication > Users: %', v_missing; end if;
end $$;

insert into public.clients (name, code, cert_term_years, max_card_lines, card_title, card_legal_text)
values ('Northwind Logistics', 'NWL', 2, 4, 'Northwind Forklift Operator',
        'Northwind test authorization text. Fictional, for testing only.')
on conflict (name) do nothing;

insert into public.campuses (name, client_name, client_id, timezone)
select 'Northwind East', 'Northwind Logistics', c.id, 'America/New_York' from public.clients c
 where c.name = 'Northwind Logistics' and not exists (select 1 from public.campuses x where x.client_id = c.id and lower(x.name) = 'northwind east');
insert into public.campuses (name, client_name, client_id, timezone)
select '82 Maersk', 'Northwind Logistics', c.id, 'America/Chicago' from public.clients c
 where c.name = 'Northwind Logistics' and not exists (select 1 from public.campuses x where x.client_id = c.id and lower(x.name) = '82 maersk');

insert into public.buildings (code, campus_id, street, city, state, zip)
select v.code, ca.id, v.street, v.city, v.state, v.zip
from (values ('N10', 'Northwind East', '100 Test Way', 'Springfield', 'NJ', '07081'),
             ('N20', 'Northwind East', '200 Test Way', 'Springfield', 'NJ', '07081'),
             ('B128', '82 Maersk', '1 Fiction Blvd', 'Testville', 'IL', '60601')) v(code, campus, street, city, state, zip)
join public.clients cl on cl.name = 'Northwind Logistics'
join public.campuses ca on ca.client_id = cl.id and lower(ca.name) = lower(v.campus)
where not exists (select 1 from public.buildings b where b.campus_id = ca.id and upper(b.code) = upper(v.code));

-- Same equipment as the Maersk B128 location, so evals can be recorded
insert into public.building_equipment (building_id, config_id)
select nb.id, be.config_id
from public.buildings nb
join public.campuses nc on nc.id = nb.campus_id and nc.client_id = (select id from public.clients where name = 'Northwind Logistics')
join public.buildings ob on upper(ob.code) = 'B128' and ob.campus_id <> nc.id
join public.building_equipment be on be.building_id = ob.id and be.active
where not exists (select 1 from public.building_equipment x where x.building_id = nb.id and x.config_id = be.config_id);

insert into public.evaluators (full_name, campus_id)
select v.n, ca.id
from (values ('Nina Northwind', 'Northwind East'), ('Omar Northwind', '82 Maersk')) v(n, g)
join public.campuses ca on lower(ca.name) = lower(v.g) and ca.client_id = (select id from public.clients where name = 'Northwind Logistics')
where not exists (select 1 from public.evaluators e where e.full_name = v.n);

create temp table _nw (eid bigint, first text, last text, home text, home_group text, ev text, days int, i int);
insert into _nw values
  (99000051, 'Ada',   'Quill',    'N10',  'Northwind East', 'Nina Northwind', 30, 0),
  (99000052, 'Bram',  'Fenn',     'N10',  'Northwind East', 'Nina Northwind', 45, 1),
  (99000053, 'Cleo',  'Marsh',    'N10',  'Northwind East', 'Nina Northwind', 60, 2),
  (99000054, 'Dov',   'Ellery',   'N10',  'Northwind East', 'Nina Northwind', 90, 3),
  (99000055, 'Edda',  'Voss',     'N10',  'Northwind East', 'Nina Northwind', 120, 4),
  (99000056, 'Finn',  'Harlow',   'N20',  'Northwind East', 'Nina Northwind', 20, 5),
  (99000057, 'Gia',   'Tern',     'N20',  'Northwind East', 'Nina Northwind', 75, 6),
  (99000058, 'Hugo',  'Pell',     'N20',  'Northwind East', 'Nina Northwind', 100, 7),
  (99000059, 'Iris',  'Calder',   'N20',  'Northwind East', 'Nina Northwind', 150, 8),
  (99000060, 'Jory',  'Wick',     'B128', '82 Maersk',      'Omar Northwind', 10, 9),
  (99000061, 'Kaia',  'Brandt',   'B128', '82 Maersk',      'Omar Northwind', 35, 10),
  (99000062, 'Lev',   'Okoro',    'B128', '82 Maersk',      'Omar Northwind', 55, 11),
  (99000063, 'Mina',  'Slate',    'B128', '82 Maersk',      'Omar Northwind', 80, 12);


-- Training records the eval rules require (Kimco test, then the account's written test), then the eval
create or replace function pg_temp.nw_eval(p_emp uuid, p_b uuid, p_cfg uuid, p_ev uuid, p_days int, p_note text) returns void
language plpgsql as $f$
declare v_kim uuid; v_cw uuid; v_new uuid;
begin
  select id into v_kim from public.doc_types where code = 'kimco_test';
  select id into v_cw from public.doc_types where code = 'client_written';
  select id into v_new from public.cert_types where code = 'new';
  insert into public.written_tests (employee_id, doc_type_id, cert_type_id, building_id, test_date, passed, score, proctor)
  values (p_emp, v_kim, v_new, p_b, current_date - p_days - 9, true, 90, 'Test data');
  insert into public.written_tests (employee_id, doc_type_id, cert_type_id, building_id, test_date, passed, score, proctor)
  values (p_emp, v_cw, v_new, p_b, current_date - p_days - 2, true, 88, 'Test data');
  insert into public.evals (employee_id, building_id, config_id, evaluator_id, eval_date, passed, cert_type_id, notes)
  values (p_emp, p_b, p_cfg, p_ev, current_date - p_days, true, v_new, p_note);
end $f$;

do $$
declare
  d record; v_emp uuid; v_b uuid; v_ev uuid; v_cfg uuid; v_new uuid; v_ag uuid; v_nw uuid; v_mb uuid; v_nb2 uuid; v_nb1 uuid; v_mb18 uuid;
begin
  select id into v_new from public.cert_types where code = 'new';
  select id into v_ag from public.agencies where name = 'KIMCO';
  select id into v_nw from public.clients where name = 'Northwind Logistics';

  for d in select * from _nw order by i loop
    select b.id into v_b from public.buildings b join public.campuses c on c.id = b.campus_id
     where c.client_id = v_nw and lower(c.name) = lower(d.home_group) and upper(b.code) = upper(d.home);
    select id into v_ev from public.evaluators where full_name = d.ev;
    insert into public.employees (bullhorn_id, first_name, last_name, agency_id, home_building_id, source)
    values (d.eid, d.first, d.last, v_ag, v_b, 'import') on conflict (bullhorn_id) do nothing returning id into v_emp;
    if v_emp is null then continue; end if;
    select be.config_id into v_cfg from public.building_equipment be where be.building_id = v_b and be.active order by be.config_id offset (d.i % 3) limit 1;
    perform pg_temp.nw_eval(v_emp, v_b, v_cfg, v_ev, d.days, 'Ready, no concerns (test data)');
  end loop;

  select b.id into v_nb1 from public.buildings b where b.campus_id in (select id from public.campuses where client_id = v_nw) and b.code = 'N10';
  select b.id into v_nb2 from public.buildings b where b.campus_id in (select id from public.campuses where client_id = v_nw) and b.code = 'N20';
  select b.id into v_mb from public.buildings b join public.campuses c on c.id = b.campus_id where b.code = 'B128' and c.client_id <> v_nw order by c.name limit 1;
  select b.id into v_mb18 from public.buildings b join public.campuses c on c.id = b.campus_id where b.code = 'B18' and c.client_id <> v_nw limit 1;

  -- 99000064: moved from Maersk B128 to Northwind N10, certified at both
  if not exists (select 1 from public.employees where bullhorn_id = 99000064) then
    insert into public.employees (bullhorn_id, first_name, last_name, agency_id, home_building_id, source)
    values (99000064, 'Nox', 'Rivera', v_ag, v_mb, 'import') returning id into v_emp;
    select be.config_id into v_cfg from public.building_equipment be where be.building_id = v_mb and be.active order by be.config_id limit 1;
    perform pg_temp.nw_eval(v_emp, v_mb, v_cfg, (select id from public.evaluators where full_name = 'Alfred Pennyworth'), 200, 'Maersk eval (test data)');
    insert into public.transfers (employee_id, to_building_id, effective_date, notes) values (v_emp, v_nb1, current_date - 100, 'Test data: moved to Northwind');
    select be.config_id into v_cfg from public.building_equipment be where be.building_id = v_nb1 and be.active order by be.config_id limit 1;
    perform pg_temp.nw_eval(v_emp, v_nb1, v_cfg, (select id from public.evaluators where full_name = 'Nina Northwind'), 50, 'Northwind eval (test data)');
  end if;

  -- 99000065: home at Maersk B18, also assigned at Northwind N20 (simultaneous), certified at both
  if not exists (select 1 from public.employees where bullhorn_id = 99000065) then
    insert into public.employees (bullhorn_id, first_name, last_name, agency_id, home_building_id, source)
    values (99000065, 'Pax', 'Delaney', v_ag, v_mb18, 'import') returning id into v_emp;
    select be.config_id into v_cfg from public.building_equipment be where be.building_id = v_mb18 and be.active order by be.config_id limit 1;
    perform pg_temp.nw_eval(v_emp, v_mb18, v_cfg, (select id from public.evaluators where full_name = 'Alfred Pennyworth'), 70, 'Maersk eval (test data)');
    select be.config_id into v_cfg from public.building_equipment be where be.building_id = v_nb2 and be.active order by be.config_id limit 1;
    perform pg_temp.nw_eval(v_emp, v_nb2, v_cfg, (select id from public.evaluators where full_name = 'Nina Northwind'), 40, 'Northwind eval (test data)');
    insert into public.employee_assignments (employee_id, building_id) values (v_emp, v_nb2) on conflict (employee_id, building_id) do nothing;
  end if;
end $$;

-- Logins
do $$
declare v_client uuid; v_staff uuid; v_nw uuid;
begin
  select id into v_client from auth.users where lower(email) = 'lara.northwind@example.com';
  select id into v_staff  from auth.users where lower(email) = 'sam.northwind@example.com';
  select id into v_nw from public.clients where name = 'Northwind Logistics';
  insert into public.app_users (id, full_name, email, role, active, must_change_password, client_id) values
    (v_client, 'Lara Northwind', 'lara.northwind@example.com', 'client', true, false, v_nw),
    (v_staff,  'Sam Northwind',  'sam.northwind@example.com',  'staff',  true, false, null)
  on conflict (id) do update set full_name = excluded.full_name, role = excluded.role, active = true, client_id = excluded.client_id;
  update public.app_users set password_changed_at = now() where id in (v_client, v_staff) and password_changed_at is null;
  insert into public.user_access (user_id, level, target_id) values (v_client, 'customer', v_nw), (v_staff, 'customer', v_nw) on conflict do nothing;
end $$;

select 'R5 loaded' as result,
  (select count(*) from public.employees where bullhorn_id between 99000051 and 99000065) as people,
  (select count(*) from public.employee_assignments) as assignments;

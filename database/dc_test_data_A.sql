-- =====================================================================
-- dc_test_data.sql  |  Kimco Forklift Certification app  |  FAKE TEST DATA ONLY
-- 50 DC heroes and villains. No real people, IDs, photos or emails.
--
-- Employee IDs: 99000001 to 99000050 (8 digits, starting 990). Real Bullhorn Candidate IDs
-- are 7 digits today, so these can never match one. Confirm the range with IT.
-- Test emails use example.com, a domain reserved for testing that can never receive mail.
--
-- THIS IS PART A. RUN IN TWO PARTS, in the Supabase SQL Editor, after fl_setup.sql:
--   PART A (now): locations, equipment, evaluators, 50 people, records, evals, moves.
--   Then create the 4 test logins in Authentication > Users (see the checklist), and run
--   PART B: links the logins, adds eval corrections (with reasons, in the activity log)
--   and 3 scheduled evals.
-- Every date is relative to the day you run it, so "expiring within 30 days" stays true.
-- =====================================================================

-- ============================ PART A ================================
begin;

-- Client, campuses, buildings (the setup currently in the app)
insert into public.clients (name) values ('Maersk') on conflict (name) do nothing;
insert into public.campuses (name, client_name, client_id) values ('Hesperia', 'Maersk', (select id from public.clients where name = 'Maersk')) on conflict (name) do nothing;
insert into public.campuses (name, client_name, client_id) values ('Mira Loma', 'Maersk', (select id from public.clients where name = 'Maersk')) on conflict (name) do nothing;
insert into public.campuses (name, client_name, client_id) values ('Redlands', 'Maersk', (select id from public.clients where name = 'Maersk')) on conflict (name) do nothing;
insert into public.campuses (name, client_name, client_id) values ('Victorville', 'Maersk', (select id from public.clients where name = 'Maersk')) on conflict (name) do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B204', (select id from public.campuses where name = 'Hesperia'), '8140 Caliente Rd', 'Hesperia', 'CA', '92344') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B206', (select id from public.campuses where name = 'Hesperia'), '8130 Caliente Rd', 'Hesperia', 'CA', '92344') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B26', (select id from public.campuses where name = 'Mira Loma'), '11905 Landon Dr', 'Mira Loma', 'CA', '91752') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B128', (select id from public.campuses where name = 'Redlands'), '1651 California St', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B18', (select id from public.campuses where name = 'Redlands'), '1898 Marigold Ave', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B218', (select id from public.campuses where name = 'Redlands'), '1730 Marigold Ave', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B219', (select id from public.campuses where name = 'Redlands'), '1901 California St', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B220', (select id from public.campuses where name = 'Redlands'), '2200 Palmetto Ave', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B522', (select id from public.campuses where name = 'Redlands'), '26881 Palmetto Ave', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B524', (select id from public.campuses where name = 'Redlands'), '2290 Palmetto Ave', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B528', (select id from public.campuses where name = 'Redlands'), '1651 California St', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B529', (select id from public.campuses where name = 'Redlands'), '26635 Pioneer Ave', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B628', (select id from public.campuses where name = 'Redlands'), '1651 California St', 'Redlands', 'CA', '92374') on conflict do nothing;
insert into public.buildings (code, campus_id, street, city, state, zip) values ('B115', (select id from public.campuses where name = 'Victorville'), '13533 Phantom St', 'Victorville', 'CA', '92394') on conflict do nothing;

-- Agency and equipment
insert into public.agencies (name) values ('KIMCO') on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Order Picker', 1) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Reach', 2) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Pacer', 3) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Sitdown', 4) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('EPJ Single', 5) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('EPJ Double', 6) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Turret', 7) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Center Rider', 8) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Tugger', 9) on conflict (name) do nothing;
insert into public.equipment_types (name, sort_order) values ('Dock Truck', 10) on conflict (name) do nothing;
insert into public.brands (name) values ('Big Joe') on conflict (name) do nothing;
insert into public.brands (name) values ('CAT') on conflict (name) do nothing;
insert into public.brands (name) values ('Crown') on conflict (name) do nothing;
insert into public.brands (name) values ('Doosan') on conflict (name) do nothing;
insert into public.brands (name) values ('Heli') on conflict (name) do nothing;
insert into public.brands (name) values ('Hyster') on conflict (name) do nothing;
insert into public.brands (name) values ('Jungheinrich') on conflict (name) do nothing;
insert into public.brands (name) values ('Linde') on conflict (name) do nothing;
insert into public.brands (name) values ('Nissan') on conflict (name) do nothing;
insert into public.brands (name) values ('Raymond') on conflict (name) do nothing;
insert into public.brands (name) values ('TCM') on conflict (name) do nothing;
insert into public.brands (name) values ('Toyota') on conflict (name) do nothing;
insert into public.brands (name) values ('Uni Carriers') on conflict (name) do nothing;
insert into public.attachments (name) values ('Clamp') on conflict (name) do nothing;
insert into public.attachments (name) values ('Forks') on conflict (name) do nothing;
insert into public.attachments (name) values ('Slip Sheet') on conflict (name) do nothing;
insert into public.power_trains (name) values ('Electric') on conflict (name) do nothing;
insert into public.power_trains (name) values ('Propane') on conflict (name) do nothing;

create temp table _cfg (type text, brand text, att text, pow text);
create temp table _beq (code text, type text, brand text, att text, pow text);
insert into _cfg values
  ('Center Rider', 'Jungheinrich', 'Forks', 'Electric'),
  ('Center Rider', 'Raymond', 'Forks', 'Electric'),
  ('Dock Truck', 'Raymond', 'Forks', 'Electric'),
  ('EPJ Double', 'Linde', 'Forks', 'Electric'),
  ('EPJ Double', 'Raymond', 'Forks', 'Electric'),
  ('EPJ Double', 'Toyota', 'Forks', 'Electric'),
  ('EPJ Single', 'Jungheinrich', 'Forks', 'Electric'),
  ('EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('EPJ Single', 'Toyota', 'Forks', 'Electric'),
  ('Order Picker', 'Jungheinrich', 'Forks', 'Electric'),
  ('Order Picker', 'Linde', 'Forks', 'Electric'),
  ('Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('Order Picker', 'Toyota', 'Forks', 'Electric'),
  ('Pacer', 'Linde', 'Forks', 'Electric'),
  ('Pacer', 'Raymond', 'Clamp', 'Electric'),
  ('Pacer', 'Raymond', 'Forks', 'Electric'),
  ('Pacer', 'Toyota', 'Clamp', 'Electric'),
  ('Pacer', 'Toyota', 'Forks', 'Electric'),
  ('Reach', 'Raymond', 'Forks', 'Electric'),
  ('Reach', 'Toyota', 'Forks', 'Electric'),
  ('Sitdown', 'Big Joe', 'Forks', 'Electric'),
  ('Sitdown', 'CAT', 'Forks', 'Electric'),
  ('Sitdown', 'CAT', 'Slip Sheet', 'Electric'),
  ('Sitdown', 'Doosan', 'Clamp', 'Propane'),
  ('Sitdown', 'Heli', 'Clamp', 'Propane'),
  ('Sitdown', 'Hyster', 'Forks', 'Electric'),
  ('Sitdown', 'Linde', 'Forks', 'Electric'),
  ('Sitdown', 'Nissan', 'Clamp', 'Propane'),
  ('Sitdown', 'Nissan', 'Forks', 'Propane'),
  ('Sitdown', 'Raymond', 'Clamp', 'Electric'),
  ('Sitdown', 'Raymond', 'Forks', 'Electric'),
  ('Sitdown', 'Raymond', 'Slip Sheet', 'Electric'),
  ('Sitdown', 'TCM', 'Clamp', 'Propane'),
  ('Sitdown', 'TCM', 'Forks', 'Propane'),
  ('Sitdown', 'Toyota', 'Clamp', 'Propane'),
  ('Sitdown', 'Toyota', 'Forks', 'Propane'),
  ('Sitdown', 'Uni Carriers', 'Forks', 'Propane'),
  ('Tugger', 'Linde', 'Forks', 'Electric'),
  ('Tugger', 'Raymond', 'Forks', 'Electric'),
  ('Turret', 'Crown', 'Forks', 'Electric'),
  ('Turret', 'Linde', 'Forks', 'Electric'),
  ('Turret', 'Raymond', 'Forks', 'Electric');
insert into _beq values
  ('B115', 'Center Rider', 'Jungheinrich', 'Forks', 'Electric'),
  ('B115', 'EPJ Single', 'Jungheinrich', 'Forks', 'Electric'),
  ('B115', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B115', 'Sitdown', 'CAT', 'Forks', 'Electric'),
  ('B115', 'Sitdown', 'CAT', 'Slip Sheet', 'Electric'),
  ('B115', 'Sitdown', 'Raymond', 'Slip Sheet', 'Electric'),
  ('B128', 'EPJ Double', 'Raymond', 'Forks', 'Electric'),
  ('B128', 'EPJ Double', 'Toyota', 'Forks', 'Electric'),
  ('B128', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B128', 'EPJ Single', 'Toyota', 'Forks', 'Electric'),
  ('B128', 'Order Picker', 'Jungheinrich', 'Forks', 'Electric'),
  ('B128', 'Order Picker', 'Toyota', 'Forks', 'Electric'),
  ('B128', 'Pacer', 'Raymond', 'Clamp', 'Electric'),
  ('B128', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B128', 'Pacer', 'Toyota', 'Clamp', 'Electric'),
  ('B128', 'Pacer', 'Toyota', 'Forks', 'Electric'),
  ('B128', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B128', 'Reach', 'Toyota', 'Forks', 'Electric'),
  ('B128', 'Sitdown', 'TCM', 'Clamp', 'Propane'),
  ('B128', 'Sitdown', 'TCM', 'Forks', 'Propane'),
  ('B128', 'Sitdown', 'Toyota', 'Clamp', 'Propane'),
  ('B128', 'Sitdown', 'Toyota', 'Forks', 'Propane'),
  ('B18', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B18', 'Sitdown', 'Heli', 'Clamp', 'Propane'),
  ('B18', 'Sitdown', 'Toyota', 'Clamp', 'Propane'),
  ('B204', 'Center Rider', 'Raymond', 'Forks', 'Electric'),
  ('B204', 'EPJ Double', 'Raymond', 'Forks', 'Electric'),
  ('B204', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B204', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B204', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B204', 'Sitdown', 'CAT', 'Forks', 'Electric'),
  ('B204', 'Sitdown', 'Raymond', 'Forks', 'Electric'),
  ('B204', 'Tugger', 'Linde', 'Forks', 'Electric'),
  ('B204', 'Tugger', 'Raymond', 'Forks', 'Electric'),
  ('B204', 'Turret', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'Dock Truck', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'EPJ Double', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'Sitdown', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'Tugger', 'Linde', 'Forks', 'Electric'),
  ('B206', 'Tugger', 'Raymond', 'Forks', 'Electric'),
  ('B206', 'Turret', 'Raymond', 'Forks', 'Electric'),
  ('B218', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B218', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B218', 'Pacer', 'Raymond', 'Clamp', 'Electric'),
  ('B218', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B218', 'Pacer', 'Toyota', 'Clamp', 'Electric'),
  ('B218', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B218', 'Sitdown', 'Hyster', 'Forks', 'Electric'),
  ('B218', 'Sitdown', 'Raymond', 'Clamp', 'Electric'),
  ('B218', 'Turret', 'Raymond', 'Forks', 'Electric'),
  ('B219', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B219', 'Sitdown', 'Toyota', 'Forks', 'Propane'),
  ('B219', 'Turret', 'Raymond', 'Forks', 'Electric'),
  ('B220', 'Sitdown', 'Toyota', 'Forks', 'Propane'),
  ('B220', 'Sitdown', 'Uni Carriers', 'Forks', 'Propane'),
  ('B26', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B26', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B26', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B26', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B26', 'Sitdown', 'Toyota', 'Clamp', 'Propane'),
  ('B26', 'Sitdown', 'Toyota', 'Forks', 'Propane'),
  ('B26', 'Turret', 'Raymond', 'Forks', 'Electric'),
  ('B522', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B522', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B522', 'Sitdown', 'Big Joe', 'Forks', 'Electric'),
  ('B522', 'Sitdown', 'Raymond', 'Forks', 'Electric'),
  ('B522', 'Turret', 'Crown', 'Forks', 'Electric'),
  ('B524', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B524', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B524', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B524', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B524', 'Sitdown', 'Doosan', 'Clamp', 'Propane'),
  ('B524', 'Sitdown', 'Toyota', 'Clamp', 'Propane'),
  ('B524', 'Sitdown', 'Toyota', 'Forks', 'Propane'),
  ('B528', 'EPJ Double', 'Raymond', 'Forks', 'Electric'),
  ('B528', 'EPJ Double', 'Toyota', 'Forks', 'Electric'),
  ('B528', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B528', 'EPJ Single', 'Toyota', 'Forks', 'Electric'),
  ('B528', 'Order Picker', 'Jungheinrich', 'Forks', 'Electric'),
  ('B528', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B528', 'Pacer', 'Raymond', 'Clamp', 'Electric'),
  ('B528', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B528', 'Pacer', 'Toyota', 'Clamp', 'Electric'),
  ('B528', 'Pacer', 'Toyota', 'Forks', 'Electric'),
  ('B528', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B528', 'Reach', 'Toyota', 'Forks', 'Electric'),
  ('B528', 'Sitdown', 'TCM', 'Clamp', 'Propane'),
  ('B528', 'Sitdown', 'TCM', 'Forks', 'Propane'),
  ('B528', 'Sitdown', 'Toyota', 'Clamp', 'Propane'),
  ('B528', 'Sitdown', 'Toyota', 'Forks', 'Propane'),
  ('B529', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B529', 'Order Picker', 'Raymond', 'Forks', 'Electric'),
  ('B529', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B529', 'Pacer', 'Toyota', 'Forks', 'Electric'),
  ('B529', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B529', 'Sitdown', 'Nissan', 'Clamp', 'Propane'),
  ('B529', 'Sitdown', 'Nissan', 'Forks', 'Propane'),
  ('B529', 'Turret', 'Raymond', 'Forks', 'Electric'),
  ('B628', 'EPJ Double', 'Raymond', 'Forks', 'Electric'),
  ('B628', 'EPJ Double', 'Toyota', 'Forks', 'Electric'),
  ('B628', 'EPJ Single', 'Raymond', 'Forks', 'Electric'),
  ('B628', 'EPJ Single', 'Toyota', 'Forks', 'Electric'),
  ('B628', 'Order Picker', 'Jungheinrich', 'Forks', 'Electric'),
  ('B628', 'Order Picker', 'Linde', 'Forks', 'Electric'),
  ('B628', 'Pacer', 'Raymond', 'Clamp', 'Electric'),
  ('B628', 'Pacer', 'Raymond', 'Forks', 'Electric'),
  ('B628', 'Pacer', 'Toyota', 'Clamp', 'Electric'),
  ('B628', 'Pacer', 'Toyota', 'Forks', 'Electric'),
  ('B628', 'Reach', 'Raymond', 'Forks', 'Electric'),
  ('B628', 'Reach', 'Toyota', 'Forks', 'Electric'),
  ('B628', 'Sitdown', 'TCM', 'Clamp', 'Propane'),
  ('B628', 'Sitdown', 'TCM', 'Forks', 'Propane'),
  ('B628', 'Sitdown', 'Toyota', 'Clamp', 'Propane'),
  ('B628', 'Sitdown', 'Toyota', 'Forks', 'Propane');
insert into public.equipment_configs (type_id, brand_id, attachment_id, power_train_id)
select t.id, b.id, a.id, p.id from _cfg c
  join public.equipment_types t on t.name = c.type join public.brands b on b.name = c.brand
  join public.attachments a on a.name = c.att join public.power_trains p on p.name = c.pow
on conflict do nothing;
insert into public.building_equipment (building_id, config_id)
select bl.id, ec.id from _beq x
  join public.buildings bl on bl.code = x.code
  join public.equipment_types t on t.name = x.type join public.brands b on b.name = x.brand
  join public.attachments a on a.name = x.att join public.power_trains p on p.name = x.pow
  join public.equipment_configs ec on ec.type_id = t.id and ec.brand_id = b.id and ec.attachment_id = a.id and ec.power_train_id = p.id
on conflict do nothing;

-- Evaluators (DC)
insert into public.evaluators (full_name, campus_id) select 'Alfred Pennyworth', id from public.campuses where name = 'Redlands' and not exists (select 1 from public.evaluators where full_name = 'Alfred Pennyworth');
insert into public.evaluators (full_name, campus_id) select 'Lucius Fox', id from public.campuses where name = 'Redlands' and not exists (select 1 from public.evaluators where full_name = 'Lucius Fox');
insert into public.evaluators (full_name, campus_id) select 'James Gordon', id from public.campuses where name = 'Hesperia' and not exists (select 1 from public.evaluators where full_name = 'James Gordon');
insert into public.evaluators (full_name, campus_id) select 'Perry White', id from public.campuses where name = 'Mira Loma' and not exists (select 1 from public.evaluators where full_name = 'Perry White');

-- The 50 test people and their scenario
create temp table _dc (eid bigint, first text, last text, bldg text, scenario text, photo boolean, evaluator text, move_to text, n_cfg int, eval_date date, i int);
insert into _dc values
  (99000001, 'Bruce', 'Wayne', 'B18', 'active', true, 'Alfred Pennyworth', null, 2, current_date - 40, 0),
  (99000002, 'Clark', 'Kent', 'B18', 'active', true, 'Lucius Fox', null, 1, current_date - 63, 1),
  (99000003, 'Diana', 'Prince', 'B128', 'active', true, 'Alfred Pennyworth', null, 1, current_date - 86, 2),
  (99000004, 'Barry', 'Allen', 'B218', 'expiring', true, 'Lucius Fox', null, 2, (current_date - interval '3 years' + interval '25 days')::date, 3),
  (99000005, 'Hal', 'Jordan', 'B219', 'active', true, 'Alfred Pennyworth', null, 1, current_date - 132, 4),
  (99000006, 'Arthur', 'Curry', 'B220', 'expired', true, 'Lucius Fox', null, 1, (current_date - interval '3 years' - interval '170 days')::date, 5),
  (99000007, 'Victor', 'Stone', 'B522', 'pending', true, 'Alfred Pennyworth', null, 2, null, 6),
  (99000008, 'Oliver', 'Queen', 'B524', 'active', true, 'Lucius Fox', null, 1, current_date - 201, 7),
  (99000009, 'Dinah', 'Lance', 'B528', 'corrected', true, 'Alfred Pennyworth', null, 1, current_date - 224, 8),
  (99000010, 'Kara', 'Danvers', 'B529', 'active', false, 'Lucius Fox', null, 2, current_date - 247, 9),
  (99000011, 'Selina', 'Kyle', 'B628', 'expiring', true, 'Alfred Pennyworth', null, 1, (current_date - interval '3 years' + interval '24 days')::date, 10),
  (99000012, 'Harleen', 'Quinzel', 'B18', 'fail', true, 'Lucius Fox', null, 1, current_date - 12, 11),
  (99000013, 'Pamela', 'Isley', 'B128', 'active', true, 'Alfred Pennyworth', null, 2, current_date - 316, 12),
  (99000014, 'Edward', 'Nygma', 'B218', 'expired', true, 'Lucius Fox', null, 1, (current_date - interval '3 years' - interval '198 days')::date, 13),
  (99000015, 'Oswald', 'Cobblepot', 'B219', 'moved', true, 'Alfred Pennyworth', 'B26', 1, current_date - 362, 14),
  (99000016, 'Harvey', 'Dent', 'B220', 'pending', false, 'Lucius Fox', null, 2, null, 15),
  (99000017, 'Jonathan', 'Crane', 'B522', 'active', true, 'Alfred Pennyworth', null, 1, current_date - 408, 16),
  (99000018, 'Lex', 'Luthor', 'B524', 'corrected', true, 'Lucius Fox', null, 1, current_date - 431, 17),
  (99000019, 'Barbara', 'Gordon', 'B528', 'active', true, 'Alfred Pennyworth', null, 2, current_date - 454, 18),
  (99000020, 'Dick', 'Grayson', 'B529', 'expiring', true, 'Lucius Fox', null, 1, (current_date - interval '3 years' + interval '12 days')::date, 19),
  (99000021, 'Jason', 'Todd', 'B628', 'moved', true, 'Alfred Pennyworth', 'B18', 1, current_date - 500, 20),
  (99000022, 'Tim', 'Drake', 'B18', 'active', true, 'Lucius Fox', null, 2, current_date - 523, 21),
  (99000023, 'Damian', 'Wayne', 'B204', 'active', true, 'James Gordon', null, 1, current_date - 46, 22),
  (99000024, 'Kate', 'Kane', 'B204', 'expiring', true, 'James Gordon', null, 1, (current_date - interval '3 years' + interval '15 days')::date, 23),
  (99000025, 'Jaime', 'Reyes', 'B204', 'pending', true, 'James Gordon', null, 2, null, 24),
  (99000026, 'Ted', 'Kord', 'B204', 'active', false, 'James Gordon', null, 1, current_date - 115, 25),
  (99000027, 'Ray', 'Palmer', 'B204', 'expired', true, 'James Gordon', null, 1, (current_date - interval '3 years' - interval '161 days')::date, 26),
  (99000028, 'Carter', 'Hall', 'B204', 'corrected', true, 'James Gordon', null, 2, current_date - 161, 27),
  (99000029, 'Shiera', 'Hall', 'B204', 'active', true, 'James Gordon', null, 1, current_date - 184, 28),
  (99000030, 'John', 'Stewart', 'B204', 'moved', true, 'James Gordon', 'B206', 1, current_date - 207, 29),
  (99000031, 'Guy', 'Gardner', 'B206', 'active', true, 'James Gordon', null, 2, current_date - 230, 30),
  (99000032, 'Kyle', 'Rayner', 'B206', 'expiring', true, 'James Gordon', null, 1, (current_date - interval '3 years' + interval '21 days')::date, 31),
  (99000033, 'Jessica', 'Cruz', 'B206', 'fail', true, 'James Gordon', null, 1, current_date - 12, 32),
  (99000034, 'Simon', 'Baz', 'B206', 'active', true, 'James Gordon', null, 2, current_date - 299, 33),
  (99000035, 'Wally', 'West', 'B206', 'pending', false, 'James Gordon', null, 1, null, 34),
  (99000036, 'Zatanna', 'Zatara', 'B206', 'active', true, 'James Gordon', null, 1, current_date - 345, 35),
  (99000037, 'John', 'Constantine', 'B206', 'expired', true, 'James Gordon', null, 2, (current_date - interval '3 years' - interval '31 days')::date, 36),
  (99000038, 'Billy', 'Batson', 'B206', 'active', true, 'James Gordon', null, 1, current_date - 391, 37),
  (99000039, 'Mari', 'McCabe', 'B26', 'active', true, 'Perry White', null, 1, current_date - 414, 38),
  (99000040, 'Kent', 'Nelson', 'B26', 'expiring', true, 'Perry White', null, 2, (current_date - interval '3 years' + interval '27 days')::date, 39),
  (99000041, 'Rex', 'Mason', 'B26', 'active', false, 'Perry White', null, 1, current_date - 460, 40),
  (99000042, 'Slade', 'Wilson', 'B26', 'expired', true, 'Perry White', null, 1, (current_date - interval '3 years' - interval '186 days')::date, 41),
  (99000043, 'Floyd', 'Lawton', 'B26', 'fail', true, 'Perry White', null, 2, current_date - 12, 42),
  (99000044, 'Leonard', 'Snart', 'B26', 'moved', true, 'Perry White', 'B218', 1, current_date - 529, 43),
  (99000045, 'Mick', 'Rory', 'B26', 'corrected', true, 'Perry White', null, 1, current_date - 52, 44),
  (99000046, 'Roy', 'Harper', 'B26', 'pending', true, 'Perry White', null, 2, null, 45),
  (99000047, 'Garfield', 'Logan', 'B26', 'active', true, 'Perry White', null, 1, current_date - 98, 46),
  (99000048, 'Rachel', 'Roth', 'B26', 'expiring', false, 'Perry White', null, 1, (current_date - interval '3 years' + interval '8 days')::date, 47),
  (99000049, 'Kory', 'Anders', 'B26', 'active', true, 'Perry White', null, 2, current_date - 144, 48),
  (99000050, 'John', 'Jones', 'B26', 'expired', false, 'Perry White', null, 1, (current_date - interval '3 years' - interval '214 days')::date, 49);

do $$
declare d record; v_emp uuid; v_b uuid; v_ev uuid; v_cfg uuid; v_kim uuid; v_cw uuid; v_new uuid; v_rec uuid; k int;
begin
  select id into v_kim from public.doc_types where code = 'kimco_test';
  select id into v_cw from public.doc_types where code = 'client_written';
  select id into v_new from public.cert_types where code = 'new';
  select id into v_rec from public.cert_types where code = 'recert';
  for d in select * from _dc order by i loop
    select id into v_b from public.buildings where code = d.bldg;
    select id into v_ev from public.evaluators where full_name = d.evaluator;
    insert into public.employees (bullhorn_id, first_name, last_name, agency_id, home_building_id, source)
    values (d.eid, d.first, d.last, (select id from public.agencies where name = 'KIMCO'), v_b, 'import')
    on conflict (bullhorn_id) do nothing
    returning id into v_emp;
    if v_emp is null then continue; end if;   -- already loaded

    -- Training records: Kimco forklift test, then the client written test
    insert into public.written_tests (employee_id, doc_type_id, cert_type_id, building_id, test_date, passed, score, proctor)
    values (v_emp, v_kim, v_new, v_b, case when d.scenario = 'fail' then current_date - 700 else coalesce(d.eval_date, current_date - 3) end - 9, true, 80 + (d.i * 7) % 21, d.evaluator);
    insert into public.written_tests (employee_id, doc_type_id, cert_type_id, building_id, test_date, passed, score, proctor,
                                      scan_pending, scan_due_at)
    values (v_emp, v_cw, v_new, v_b, case when d.scenario = 'fail' then current_date - 700 else coalesce(d.eval_date, current_date - 3) end - 2, true, 78 + (d.i * 5) % 23, d.evaluator,
            d.scenario = 'pending' and d.i % 2 = 0,
            case when d.scenario = 'pending' and d.i % 2 = 0 then now() - case when d.i % 4 = 0 then interval '2 days' else interval '-12 hours' end end);

    if d.scenario = 'pending' then continue; end if;   -- written tests done, hands-on not yet

    -- Hands-on eval(s) on equipment set up at the building
    for k in 0 .. d.n_cfg - 1 loop
      select be.config_id into v_cfg from public.building_equipment be where be.building_id = v_b and be.active
        order by be.config_id offset ((d.i + k) % greatest(1, (select count(*) from public.building_equipment where building_id = v_b and active))::int) limit 1;
      if d.scenario = 'fail' then
        -- passed two years ago, failed this month: the old cert is voided, flagged red
        insert into public.evals (employee_id, building_id, config_id, evaluator_id, eval_date, passed, cert_type_id, notes)
        values (v_emp, v_b, v_cfg, v_ev, current_date - 700, true, v_new, 'Ready, no concerns');
        insert into public.evals (employee_id, building_id, config_id, evaluator_id, eval_date, passed, cert_type_id, notes)
        values (v_emp, v_b, v_cfg, v_ev, d.eval_date, false, v_rec, 'Needs retraining: load handling');
        exit;
      end if;
      insert into public.evals (employee_id, building_id, config_id, evaluator_id, eval_date, passed, cert_type_id, notes)
      values (v_emp, v_b, v_cfg, v_ev, d.eval_date, true, case when d.scenario = 'expiring' then v_rec else v_new end, 'Ready, no concerns');
    end loop;

    -- Moved buildings: certs stay at the old building, home building changes
    if d.scenario = 'moved' and d.move_to is not null then
      insert into public.transfers (employee_id, to_building_id, effective_date, notes)
      values (v_emp, (select id from public.buildings where code = d.move_to), current_date - 20, 'Test data: moved buildings');
    end if;
  end loop;
end $$;

-- Which people get a placeholder photo (upload DC_Test_Photos.zip in the app: Upload photos)
-- Missing photo on purpose:
--   99000010 Kara Danvers, 99000016 Harvey Dent, 99000026 Ted Kord, 99000035 Wally West, 99000041 Rex Mason, 99000048 Rachel Roth, 99000050 John Jones

commit;

select 'Part A loaded' as result,
  (select count(*) from public.employees where bullhorn_id between 99000001 and 99000050) as people,
  (select count(*) from public.written_tests w join public.employees e on e.id = w.employee_id where e.bullhorn_id between 99000001 and 99000050) as training_records,
  (select count(*) from public.evals x join public.employees e on e.id = x.employee_id where e.bullhorn_id between 99000001 and 99000050) as evals,
  (select count(*) from public.transfers t join public.employees e on e.id = t.employee_id where e.bullhorn_id between 99000001 and 99000050) as moves;



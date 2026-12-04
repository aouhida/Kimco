-- =====================================================================
-- dc_test_data.sql  |  Kimco Forklift Certification app  |  FAKE TEST DATA ONLY
-- 50 DC heroes and villains. No real people, IDs, photos or emails.
--
-- Employee IDs: 99000001 to 99000050 (8 digits, starting 990). Real Bullhorn Candidate IDs
-- are 7 digits today, so these can never match one. Confirm the range with IT.
-- Test emails use example.com, a domain reserved for testing that can never receive mail.
--
-- THIS IS PART B. RUN IN TWO PARTS, in the Supabase SQL Editor, after fl_setup.sql:
--   PART A (now): locations, equipment, evaluators, 50 people, records, evals, moves.
--   Then create the 4 test logins in Authentication > Users (see the checklist), and run
--   PART B: links the logins, adds eval corrections (with reasons, in the activity log)
--   and 3 scheduled evals.
-- Every date is relative to the day you run it, so "expiring within 30 days" stays true.
-- =====================================================================

-- ============================ PART B ================================
-- Run AFTER creating these 4 logins in Supabase > Authentication > Users > Add user
-- (tick "Auto Confirm User", give each a temporary password that meets the rules):
--   amanda.waller@example.com      Admin       (two-step sign-in on first login)
--   lois.lane@example.com          Staff       Redlands, Hesperia
--   alfred.pennyworth@example.com  Certifier   Redlands (linked to evaluator Alfred Pennyworth)
--   maxwell.lord@example.com       Client      Maersk: Redlands and Mira Loma only (Hesperia hidden)
-- Each login must change its password on first sign-in.

begin;

do $$
declare v_admin uuid; v_staff uuid; v_cert uuid; v_client uuid; v_missing text;
  e record; v_appt uuid; v_new uuid; v_cfg uuid; v_ev uuid;
begin
  select id into v_admin from auth.users where lower(email) = 'amanda.waller@example.com';
  select id into v_staff from auth.users where lower(email) = 'lois.lane@example.com';
  select id into v_cert from auth.users where lower(email) = 'alfred.pennyworth@example.com';
  select id into v_client from auth.users where lower(email) = 'maxwell.lord@example.com';
  v_missing := concat_ws(', ', case when v_admin is null then 'amanda.waller@example.com' end, case when v_staff is null then 'lois.lane@example.com' end,
                         case when v_cert is null then 'alfred.pennyworth@example.com' end, case when v_client is null then 'maxwell.lord@example.com' end);
  if v_missing <> '' then raise exception 'Create these logins first in Authentication > Users: %', v_missing; end if;

  insert into public.app_users (id, full_name, email, role, active, must_change_password, client_id) values
    (v_admin,  'Amanda Waller',     'amanda.waller@example.com',     'admin',     true, false, null),
    (v_staff,  'Lois Lane',         'lois.lane@example.com',         'staff',     true, false, null),
    (v_cert,   'Alfred Pennyworth', 'alfred.pennyworth@example.com', 'evaluator', true, false, null),
    (v_client, 'Maxwell Lord',      'maxwell.lord@example.com',      'client',    true, false, (select id from public.clients where name = 'Maersk'))
  on conflict (id) do update set full_name = excluded.full_name, role = excluded.role, active = true, client_id = excluded.client_id;
  update public.app_users set password_changed_at = now() where id in (v_admin, v_staff, v_cert, v_client);
  insert into public.user_campuses (user_id, campus_id)
  select v_staff, id from public.campuses where name in ('Redlands', 'Hesperia')
  union all select v_cert, id from public.campuses where name = 'Redlands'
  union all select v_client, id from public.campuses where name in ('Redlands', 'Mira Loma')
  on conflict do nothing;
  update public.evaluators set user_id = v_cert where full_name = 'Alfred Pennyworth';

  -- Already loaded once? Logins are linked again above; skip the corrections and appointments.
  if exists (select 1 from public.evals x join public.employees em on em.id = x.employee_id
             where em.bullhorn_id between 99000001 and 99000050 and x.source = 'correction') then
    update public.app_users set must_change_password = true where id in (v_admin, v_staff, v_cert, v_client) and password_changed_at is null;
    raise notice 'Part B was already loaded. Logins re-linked; corrections and appointments not repeated.';
    return;
  end if;

  -- Act as the test Admin (with two-step) to correct 4 evals; each lands in the activity log with its reason
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  for e in select distinct on (em.bullhorn_id) x.id, x.employee_id, x.building_id, x.config_id, x.evaluator_id, x.eval_date, em.first_name, em.bullhorn_id
           from public.evals x join public.employees em on em.id = x.employee_id
           where em.bullhorn_id in (99000009, 99000018, 99000028, 99000045) and x.corrected_at is null and x.source <> 'correction'
           order by em.bullhorn_id, x.eval_date, x.id loop
    if e.bullhorn_id = 99000009 then
      perform public.correct_eval(e.id, e.building_id, e.config_id, e.evaluator_id, e.eval_date - 1, true,
        'Wrong eval date entered. Paper eval form shows the eval was the day before.');
    elsif e.bullhorn_id = 99000018 then
      select id into v_ev from public.evaluators where full_name in ('Alfred Pennyworth', 'Lucius Fox') and id <> e.evaluator_id limit 1;
      perform public.correct_eval(e.id, e.building_id, e.config_id, v_ev, e.eval_date, true,
        'Wrong evaluator picked. ' || (select full_name from public.evaluators where id = v_ev) || ' gave this eval, per the sign-in sheet.');
    elsif e.bullhorn_id = 99000028 then
      select be.config_id into v_cfg from public.building_equipment be
       where be.building_id = e.building_id and be.active and be.config_id <> e.config_id order by be.config_id limit 1;
      perform public.correct_eval(e.id, e.building_id, coalesce(v_cfg, e.config_id), e.evaluator_id, e.eval_date, true,
        'Wrong equipment selected. Employee was evaluated on a different truck.');
    else
      perform public.correct_eval(e.id, e.building_id, e.config_id, e.evaluator_id, e.eval_date, false,
        'Recorded as a pass by mistake. Evaluator notes show the employee did not pass.');
    end if;
  end loop;

  -- Act as the test Staff user to schedule 3 evals with Alfred (inbox items and calendar entries)
  perform set_config('request.jwt.claim.sub', v_staff::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  select id into v_new from public.cert_types where code = 'new';
  select id into v_ev from public.evaluators where full_name = 'Alfred Pennyworth';
  for e in select em.id, em.home_building_id, em.bullhorn_id from public.employees em
           where em.bullhorn_id in (99000007, 99000016) order by em.bullhorn_id loop
    v_appt := public.save_appointment(null, e.id, e.home_building_id, v_ev, current_date + case when e.bullhorn_id = 99000007 then 2 else 5 end,
                                      '09:00', 60, '{}'::uuid[], null, v_new);
    if e.bullhorn_id = 99000007 then
      -- Alfred accepts the first one
      perform set_config('request.jwt.claim.sub', v_cert::text, true);
      perform set_config('request.jwt.claims', json_build_object('sub', v_cert, 'role', 'authenticated', 'aal', 'aal1')::text, true);
      perform public.respond_appointment(v_appt, 'accept');
      perform set_config('request.jwt.claim.sub', v_staff::text, true);
      perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    end if;
  end loop;
  select em.id, em.home_building_id into e from public.employees em where em.bullhorn_id = 99000001;
  perform public.save_appointment(null, e.id, e.home_building_id, v_ev, current_date + 7, '13:30', 60, '{}'::uuid[], null,
                                  (select id from public.cert_types where code = 'recert'));

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  -- Every test login must change its temporary password on first sign-in
  update public.app_users set must_change_password = true where id in (v_admin, v_staff, v_cert, v_client);
end $$;

commit;

select 'Part B loaded' as result,
  (select count(*) from public.app_users where email like '%@example.com') as test_logins,
  (select count(*) from public.evals where corrected_at is not null) as corrected_evals,
  (select count(*) from public.audit_log where table_name = 'evals' and new_row ->> 'correction_reason' is not null) as correction_log_entries,
  (select count(*) from public.appointments) as scheduled_evals;


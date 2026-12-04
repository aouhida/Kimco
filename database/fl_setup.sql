-- =====================================================================
-- fl_setup.sql  |  Kimco Forklift Certification and Badge App  |  database setup
-- Version: rebuild 1.0 (setup files 01 to 32 without real data, plus security fixes)
--
-- WHAT THIS DOES
--   Builds the full database in a NEW, EMPTY Supabase project: tables, relationships,
--   constraints, row-level security, functions, triggers, views, private file storage,
--   and live updates. It loads NO employee, photo, user or location data.
--   The only rows it adds are built-in settings the app needs to start:
--     app settings (1 row), certification types (5), documentation types (5), reason lists (27).
--   Locations, equipment, evaluators and test people come from the DC test data file.
--
-- HOW TO RUN
--   Supabase > SQL Editor > New query > paste this whole file > Run. Run it ONCE on a new project.
--   The last result says "Setup complete".
--
-- SECURITY FIXES INCLUDED (Security Self-Check, Deliverable 3)
--   * Admin needs two-step login (authenticator app) before any data opens
--   * Bucket limits: photos JPEG/PNG up to 2 MB, records PDF/JPEG/PNG up to 10 MB
--   * Each client login belongs to one client and only that client's campuses
--   * Activity log locked: no edits, deletes or wipes, for anyone
--   * Archive only: employees, evals, records, certifications and lists cannot be deleted
--   * Employee ID (Bullhorn Candidate ID) required, unique, positive, never changed after creation
--   * Staff can only move employees to buildings at their own campuses
--   * The public (anon) role gets no access to anything
--   * Unused legacy "documents" table removed
--   * Empty Bullhorn sync tables (runs, errors, last good run, location map), ready for IT
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- PART 1: structure (exported from the tested build)
-- ---------------------------------------------------------------------

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: pg_database_owner
--




--
-- Name: add_employee(text, text, text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  v_eid   bigint;
  v_first text := nullif(regexp_replace(trim(coalesce(p_first_name, '')), '\s+', ' ', 'g'), '');
  v_last  text := nullif(regexp_replace(trim(coalesce(p_last_name, '')), '\s+', ' ', 'g'), '');
  v_bld   buildings%rowtype;
  v_ag    uuid := p_agency;
  v_emp   employees%rowtype;
  v_id    uuid;
begin
  if perm('add_employee') < 1 then
    raise exception 'Your login does not have permission to add employees.';
  end if;

  if trim(coalesce(p_eid, '')) !~ '^\d{1,12}$' then
    raise exception 'EID must be the Bullhorn ID (numbers only).';
  end if;
  v_eid := trim(p_eid)::bigint;

  if v_first is null or v_last is null then
    raise exception 'First and last name are required.';
  end if;

  select * into v_bld from buildings where id = p_building and active;
  if v_bld.id is null then
    raise exception 'Pick an active building.';
  end if;
  if not can_see_campus(v_bld.campus_id) then
    raise exception 'You do not have access to building %.', v_bld.code;
  end if;

  if v_ag is null then
    select id into v_ag from agencies where upper(name) = 'KIMCO' and active;
  end if;
  if not exists (select 1 from agencies where id = v_ag and active) then
    raise exception 'Pick an active agency.';
  end if;

  select * into v_emp from employees where bullhorn_id = v_eid;
  if v_emp.id is not null then
    if can_see_employee(v_emp.id) then
      raise exception 'EID % is already in the app for % %. Open their record instead.', v_eid, v_emp.first_name, v_emp.last_name;
    else
      raise exception 'EID % is already in the app at a campus you do not have access to.', v_eid;
    end if;
  end if;

  insert into employees (bullhorn_id, first_name, last_name, agency_id, home_building_id, source)
  values (v_eid, v_first, v_last, v_ag, v_bld.id, 'manual')
  returning id into v_id;
  return v_id;
end $_$;


ALTER FUNCTION public.add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid) OWNER TO postgres;

--
-- Name: admin_save_user(text, text, text, boolean, uuid[], uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Only an admin can manage users.'; end if;
  if p_role not in ('admin','evaluator','staff','client') then raise exception 'Role must be admin, evaluator, staff or client.'; end if;
  if p_role = 'client' and p_client_id is null then raise exception 'Pick the client for this client login.'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'No login found for %. Create it first in Supabase: Authentication > Users > Add user.', p_email;
  end if;
  if v_id = auth.uid() and (p_role <> 'admin' or not p_active) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  delete from user_campuses where user_id = v_id;
  insert into app_users (id, full_name, email, role, active, client_id)
  values (v_id, trim(p_full_name), lower(trim(p_email)), p_role, p_active, case when p_role = 'client' then p_client_id end)
  on conflict (id) do update
     set full_name = excluded.full_name, role = excluded.role, active = excluded.active, email = excluded.email, client_id = excluded.client_id;
  insert into user_campuses (user_id, campus_id) select v_id, unnest(coalesce(p_campus_ids, '{}'::uuid[]));
  return v_id;
end $$;


ALTER FUNCTION public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid) OWNER TO postgres;

--
-- Name: app_role(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.app_role() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select u.role from app_users u cross join app_settings s
  where u.id = auth.uid() and u.active and s.id = 1
    and not u.must_change_password
    and not (s.pw_expire_days > 0 and u.password_changed_at is not null
             and u.password_changed_at + make_interval(days => s.pw_expire_days) <= now())
    and (u.role <> 'admin' or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
$$;


ALTER FUNCTION public.app_role() OWNER TO postgres;

--
-- Name: appointment_conflicts(uuid, date, time without time zone, integer, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid DEFAULT NULL::uuid) RETURNS TABLE(id uuid, appt_time time without time zone, duration_min integer, employee text, building text, status text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select a.id, a.appt_time, a.duration_min, e.first_name || ' ' || e.last_name, b.code, a.status
  from appointments a join employees e on e.id = a.employee_id join buildings b on b.id = a.building_id
  where a.evaluator_id = p_evaluator and a.appt_date = p_date
    and a.status in ('requested','accepted','proposed')
    and (p_ignore is null or a.id <> p_ignore)
    and a.appt_time < p_time + make_interval(mins => p_duration)
    and p_time < a.appt_time + make_interval(mins => a.duration_min)
    and (public.perm('schedule') >= 1 or public.perm('calendar') >= 1 or p_evaluator in (select public.my_evaluator_ids()))
  order by a.appt_time
$$;


ALTER FUNCTION public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid) OWNER TO postgres;

--
-- Name: appt_label(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.appt_label(p_appt uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select e.first_name || ' ' || e.last_name || ' · ' || b.code || ' · ' || to_char(a.appt_date, 'Mon FMDD') || ' ' || to_char(a.appt_time, 'FMHH12:MI AM')
  from appointments a join employees e on e.id = a.employee_id join buildings b on b.id = a.building_id where a.id = p_appt
$$;


ALTER FUNCTION public.appt_label(p_appt uuid) OWNER TO postgres;

--
-- Name: audit_actor(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.audit_actor(OUT o_email text, OUT o_role text) RETURNS record
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
begin
  if auth.uid() is null then
    o_email := 'SQL editor / system'; o_role := 'system'; return;
  end if;
  select coalesce(u.email, a.email), a.role into o_email, o_role
  from auth.users u left join public.app_users a on a.id = u.id
  where u.id = auth.uid();
  o_email := coalesce(o_email, auth.uid()::text);
end $$;


ALTER FUNCTION public.audit_actor(OUT o_email text, OUT o_role text) OWNER TO postgres;

--
-- Name: badge_cards(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.badge_cards(p_employee uuid) RETURNS TABLE(card_index integer, card_count integer, card_no text, building text, location text, issued_on date, expires_on date, instructor text, lines jsonb)
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  with c as (
    select * from v_certifications
    where employee_id = p_employee and status in ('Active','Expiring') and (public.perm('certificate') >= 1 or public.perm('badges') >= 1)
  ),
  person as (select min(issued_on) as first_eval, min(expires_on) as exp from c),
  s as (select max_card_lines as m from app_settings where id = 1),
  n as (
    select c.*,
           (row_number() over (partition by c.cert_building order by c.sort_order, c.equipment_type, c.brand, c.attachment, c.power_train) - 1)::int as i,
           count(*) over (partition by c.cert_building)::int as bcount
    from c
  ),
  cards as (
    select n.cert_building as building,
           (n.i / s.m) + 1 as part,
           ceil(max(n.bcount)::numeric / s.m)::int as parts,
           (array_agg(n.evaluator order by n.issued_on desc))[1] as instructor,
           jsonb_agg(jsonb_build_object('type', n.equipment_type, 'brand', n.brand, 'attachment', n.attachment,
                     'power', n.power_train, 'eval_date', n.issued_on, 'expires_on', n.expires_on, 'buildings', n.cert_building)
                     order by n.i) as lines
    from n cross join s
    group by n.cert_building, (n.i / s.m), s.m
  )
  select (row_number() over (order by k.building, k.part))::int                 as card_index,
         (count(*) over ())::int                                                 as card_count,
         'FL-' || e.bullhorn_id || '-' || k.building || case when k.parts > 1 then '-' || k.part else '' end as card_no,
         k.building,
         bu.street || ', ' || bu.city || ', ' || bu.state || ' ' || bu.zip       as location,
         p.first_eval                                                            as issued_on,
         p.exp                                                                   as expires_on,
         k.instructor,
         k.lines
  from cards k
  cross join person p
  join employees e on e.id = p_employee
  join buildings bu on bu.code = k.building
  order by k.building, k.part
$$;


ALTER FUNCTION public.badge_cards(p_employee uuid) OWNER TO postgres;

--
-- Name: can_see_building(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_see_building(p_building uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select can_see_campus((select campus_id from buildings where id = p_building))
$$;


ALTER FUNCTION public.can_see_building(p_building uuid) OWNER TO postgres;

--
-- Name: can_see_campus(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_see_campus(p_campus uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select is_admin() or (app_role() is not null and exists (
    select 1 from user_campuses uc join app_users u on u.id = uc.user_id join campuses c on c.id = uc.campus_id
    where uc.user_id = auth.uid() and u.active and uc.campus_id = p_campus
      and (u.role <> 'client' or c.client_id = u.client_id)))
$$;


ALTER FUNCTION public.can_see_campus(p_campus uuid) OWNER TO postgres;

--
-- Name: can_see_eid_folder(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_see_eid_folder(p_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from employees e
                 where e.bullhorn_id::text = (storage.foldername(p_name))[1]
                   and can_see_employee(e.id))
$$;


ALTER FUNCTION public.can_see_eid_folder(p_name text) OWNER TO postgres;

--
-- Name: can_see_employee(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_see_employee(p_employee uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select can_see_building((select home_building_id from employees where id = p_employee))
$$;


ALTER FUNCTION public.can_see_employee(p_employee uuid) OWNER TO postgres;

--
-- Name: cancel_appointment(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.cancel_appointment(p_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v appointments%rowtype; v_note text;
begin
  if perm('schedule') < 1 or app_role() = 'client' then raise exception 'Your login does not have permission to cancel evals.'; end if;
  select * into v from appointments where id = p_id for update;
  if v.id is null or not can_see_employee(v.employee_id) then raise exception 'Appointment not found.'; end if;
  if v.status in ('completed','canceled','no_show') then raise exception 'This appointment is already closed.'; end if;
  v_note := reason_check('cancel', p_reason, true, 'canceling');
  update appointments set status = 'canceled', status_note = v_note, status_changed_at = now(),
         status_changed_by = auth.uid(), updated_at = now() where id = p_id;
end $$;


ALTER FUNCTION public.cancel_appointment(p_id uuid, p_reason text) OWNER TO postgres;

--
-- Name: client_can(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.client_can(p_key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.perm(case p_key when 'emp_test' then 'tests' else p_key end) >= 1
$$;


ALTER FUNCTION public.client_can(p_key text) OWNER TO postgres;

--
-- Name: correct_eval(uuid, uuid, uuid, uuid, date, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_old   evals%rowtype;
  v_cert  certifications%rowtype;
  v_new   uuid;
  v_why   text := nullif(trim(coalesce(p_reason, '')), '');
  v_mode  text := '';
begin
  if perm('eval_correct') < 1 then
    raise exception 'Your login does not have permission to correct evals.';
  end if;
  select * into v_old from evals where id = p_eval for update;
  if v_old.id is null then raise exception 'Eval not found.'; end if;
  if not can_see_employee(v_old.employee_id) then raise exception 'You do not have access to this employee.'; end if;
  if v_old.replaced_by is not null then raise exception 'This eval was already corrected. Correct the newer one instead.'; end if;
  if v_why is null or length(v_why) < 5 then raise exception 'Enter a reason for the correction.'; end if;
  if p_eval_date is null or p_eval_date > current_date then raise exception 'Eval date cannot be in the future.'; end if;
  if not can_see_building(p_building) then raise exception 'You do not have access to that building.'; end if;
  if not exists (select 1 from evaluators where id = p_evaluator and active) then raise exception 'Pick an active evaluator.'; end if;
  if (p_building, p_config, p_evaluator, p_eval_date, p_passed)
     is not distinct from (v_old.building_id, v_old.config_id, v_old.evaluator_id, v_old.eval_date, v_old.passed) then
    raise exception 'Nothing was changed.';
  end if;

  -- Undo what the old eval did
  if v_old.passed then
    select * into v_cert from certifications where eval_id = v_old.id;
    if v_cert.id is not null then
      -- Certs this one replaced go back to how they were (or point to whatever replaced this one)
      update certifications set superseded_by = v_cert.superseded_by where superseded_by = v_cert.id;
      update certifications
         set voided_at = coalesce(voided_at, now()), void_reason = 'Corrected: ' || v_why
       where id = v_cert.id;
    end if;
  else
    update certifications
       set voided_at = null, void_reason = null, voided_by_eval = null
     where employee_id = v_old.employee_id
       and config_id = v_old.config_id
       and (voided_by_eval = v_old.id
            or (voided_by_eval is null and void_reason = 'Failed eval on ' || to_char(v_old.eval_date, 'MM/DD/YYYY')));
  end if;

  -- Record the corrected eval (it issues or voids certs the normal way)
  if p_building = v_old.building_id and p_config = v_old.config_id then v_mode := v_mode || ' same_equipment'; end if;
  if v_old.source = 'migration' or (v_old.source = 'correction' and v_old.written_test_id is null) then v_mode := v_mode || ' from_history'; end if;
  perform set_config('app.eval_correction', 'on' || v_mode, true);

  insert into evals (employee_id, building_id, config_id, evaluator_id, eval_date, passed, notes, source, corrects)
  values (v_old.employee_id, p_building, p_config, p_evaluator, p_eval_date, p_passed,
          'Correction: ' || v_why, 'correction', v_old.id)
  returning id into v_new;

  perform set_config('app.eval_correction', '', true);

  update evals
     set corrected_at = now(), corrected_by = auth.uid(), correction_reason = v_why, replaced_by = v_new
   where id = v_old.id;

  return v_new;
end $$;


ALTER FUNCTION public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) OWNER TO postgres;

--
-- Name: eval_completed(uuid, uuid, uuid, date, uuid, text, uuid[], uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid DEFAULT NULL::uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_appt appointments%rowtype; v_to uuid[]; v_items jsonb; v_pass int; v_fail int; v_emp text; v_data jsonb; v_title text; v_ovr uuid;
begin
  if perm('evals') < 1 or coalesce(array_length(p_evals, 1), 0) = 0 or exists (
       select 1 from unnest(p_evals) i left join evals x on x.id = i
        where x.id is null or x.employee_id <> p_employee or x.building_id <> p_building or x.eval_date <> p_date
           or x.created_by is distinct from auth.uid() or x.created_at < now() - interval '10 minutes')
     or exists (select 1 from notifications n where n.kind = 'completed' and n.data->'eval_ids' ?| p_evals::text[]) then
    raise exception 'Results can only be sent for evals you just saved.';
  end if;
  if p_appt is not null then
    select * into v_appt from appointments where id = p_appt and employee_id = p_employee and status in ('accepted','requested','proposed');
  end if;
  if v_appt.id is null then
    select * into v_appt from appointments
     where employee_id = p_employee and building_id = p_building and appt_date = p_date and status in ('accepted','requested','proposed')
     order by (status = 'accepted') desc, appt_time limit 1;
  end if;
  select max(x.override_id::text)::uuid into v_ovr from evals x where x.id = any(p_evals);

  select coalesce(jsonb_agg(jsonb_build_object('equipment', concat_ws(' · ', q.equipment_type, q.brand, q.attachment, q.power_train), 'passed', x.passed)
                            order by x.passed, q.equipment_type), '[]'),
         count(*) filter (where x.passed), count(*) filter (where not x.passed)
    into v_items, v_pass, v_fail
    from evals x join v_equipment q on q.config_id = x.config_id where x.id = any(p_evals);
  if v_pass + v_fail = 0 then return; end if;

  select e.first_name || ' ' || e.last_name into v_emp from employees e where e.id = p_employee;
  v_data := jsonb_build_object(
    'eval_date', p_date, 'items', v_items, 'passed_count', v_pass, 'failed_count', v_fail, 'any_fail', v_fail > 0,
    'notes', nullif(trim(coalesce(p_notes, '')), ''),
    'evaluator', (select full_name from evaluators where id = p_evaluator),
    'cert_type', (select name from cert_types where id = p_cert_type), 'cert_type_id', p_cert_type,
    'building', (select code from buildings where id = p_building),
    'eid', (select bullhorn_id from employees where id = p_employee),
    'scheduled', v_appt.id is not null, 'eval_ids', to_jsonb(p_evals::text[]),
    'override_id', v_ovr, 'pending_approval', v_ovr is not null and v_pass > 0);
  v_title := case when v_fail = 0 then 'Passed: ' when v_pass = 0 then 'Failed: ' else 'Results: ' end || v_emp
             || ' · ' || (v_data->>'building') || case when v_pass > 0 and v_fail > 0 then ' (' || v_pass || ' pass, ' || v_fail || ' fail)' else '' end
             || case when v_ovr is not null and v_pass > 0 then ' · pending approval' else '' end;

  if v_appt.id is not null then
    update appointments set status = 'completed', status_note = 'Eval recorded: ' || v_pass || ' pass, ' || v_fail || ' fail',
           status_changed_at = now(), status_changed_by = auth.uid(), proposed_date = null, proposed_time = null, updated_at = now()
     where id = v_appt.id;
    v_to := array[v_appt.requested_by];
    if v_ovr is not null then update eval_overrides set appointment_id = v_appt.id where id = v_ovr; end if;
  end if;
  if v_to is null or v_appt.requested_by is null or v_appt.requested_by = auth.uid() then
    v_to := coalesce(v_to, '{}') || array(
      select u.id from app_users u
      join user_campuses uc on uc.user_id = u.id
      join buildings b on b.campus_id = uc.campus_id and b.id = p_building
      cross join app_settings s
      where u.active and u.role = 'staff' and coalesce((s.role_perms -> 'staff' ->> 'calendar')::int, 1) >= 1);
  end if;
  perform notify_users(v_to, 'completed', v_appt.id, p_employee, v_title, v_data->>'notes', v_data);
end $$;


ALTER FUNCTION public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid) OWNER TO postgres;

--
-- Name: eval_options(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.eval_options() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object('override_enabled', override_enabled, 'scan_due_days', scan_due_days)
  from app_settings where id = 1 and (select app_role()) is not null
$$;


ALTER FUNCTION public.eval_options() OWNER TO postgres;

--
-- Name: file_purged(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.file_purged(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not is_admin() then raise exception 'Only an admin can purge files.'; end if;
  update removed_files set purged_at = now(), purged_by = auth.uid() where id = p_id and purged_at is null and restored_at is null;
end $$;


ALTER FUNCTION public.file_purged(p_id uuid) OWNER TO postgres;

--
-- Name: file_removed(text, uuid, text, text, text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean DEFAULT false) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid; v_emp uuid; v_cur text; v_reason text;
begin
  if not is_admin() then raise exception 'Only an admin can remove files.'; end if;
  if p_held is null or p_held not like '\_removed/%' then raise exception 'File was not moved to the holding folder.'; end if;
  v_reason := reason_check('file_remove', p_reason, true, 'removing the file');
  if p_kind = 'record' then
    select employee_id, file_path into v_emp, v_cur from written_tests where id = p_record for update;
    if v_emp is null then raise exception 'Record not found.'; end if;
    if v_cur is distinct from p_original then raise exception 'That file is no longer on this record. Refresh and try again.'; end if;
    update written_tests set file_path = null, file_removed_at = now(), file_removed_reason = v_reason where id = p_record;
  elsif p_kind = 'photo' then
    select id, photo_path into v_emp, v_cur from employees where id = p_record for update;
    if v_emp is null then raise exception 'Employee not found.'; end if;
    if v_cur is distinct from p_original then raise exception 'That photo is no longer on file. Refresh and try again.'; end if;
    update employees set photo_path = null where id = p_record;
  else
    raise exception 'Unknown file type.';
  end if;
  insert into removed_files (kind, bucket, original_path, held_path, record_id, employee_id, reason, removed_by,
                             purge_after, purged_at, purged_by)
  values (p_kind, case when p_kind = 'photo' then 'employee-photos' else 'employee-documents' end, p_original, p_held,
          case when p_kind = 'record' then p_record end, v_emp, v_reason, auth.uid(),
          case when p_purge_now then now() else now() + interval '30 days' end,
          null, null)
  returning id into v_id;
  return v_id;
end $$;


ALTER FUNCTION public.file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean) OWNER TO postgres;

--
-- Name: file_restored(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.file_restored(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r removed_files%rowtype;
begin
  if not is_admin() then raise exception 'Only an admin can restore files.'; end if;
  select * into r from removed_files where id = p_id for update;
  if r.id is null or r.purged_at is not null or r.restored_at is not null then raise exception 'This file can no longer be restored.'; end if;
  if r.kind = 'record' then
    if exists (select 1 from written_tests where id = r.record_id and coalesce(file_path, '') <> '') then
      raise exception 'This record already has a new file. Remove that one first if this is the right file.'; end if;
    update written_tests set file_path = r.original_path, file_removed_at = null, file_removed_reason = null where id = r.record_id;
  else
    if exists (select 1 from employees where id = r.employee_id and coalesce(photo_path, '') <> '') then
      raise exception 'This employee already has a new photo. Remove that one first if this is the right photo.'; end if;
    update employees set photo_path = r.original_path where id = r.employee_id;
  end if;
  update removed_files set restored_at = now(), restored_by = auth.uid() where id = p_id;
end $$;


ALTER FUNCTION public.file_restored(p_id uuid) OWNER TO postgres;

--
-- Name: gate_timing(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.gate_timing(p_doc uuid, p_building uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(
    (select r.timing from doc_gate_rules r where r.doc_type_id = p_doc and r.building_id = p_building),
    (select case when d.gates_schedule then 'schedule' when d.gates_eval then 'eval' else 'none' end from doc_types d where d.id = p_doc),
    'none')
$$;


ALTER FUNCTION public.gate_timing(p_doc uuid, p_building uuid) OWNER TO postgres;

--
-- Name: import_roster(jsonb, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.import_roster(p_rows jsonb, p_commit boolean DEFAULT false) RETURNS TABLE(row_no integer, eid text, employee_name text, building text, action text, message text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  r          record;
  v_eid      bigint;
  v_first    text;
  v_last     text;
  v_bcode    text;
  v_agency   text;
  v_bld      buildings%rowtype;
  v_ag       uuid;
  v_emp      employees%rowtype;
  v_names    int;
  v_lastrow  int;
  v_action   text;
  v_msg      text;
  v_changes  text[];
begin
  if perm('import') < 1 then
    raise exception 'Your login does not have permission to import a roster.';
  end if;

  -- Normalize the input once
  drop table if exists _in;
  create temp table _in on commit drop as
  select (x->>'row')::int                                         as row_no,
         nullif(regexp_replace(coalesce(x->>'eid',''), '\s|\.0+$', '', 'g'), '') as eid_txt,
         nullif(regexp_replace(trim(coalesce(x->>'first_name','')), '\s+', ' ', 'g'), '') as first_name,
         nullif(regexp_replace(trim(coalesce(x->>'last_name','')),  '\s+', ' ', 'g'), '') as last_name,
         nullif(upper(trim(coalesce(x->>'building',''))), '')     as bcode,
         nullif(upper(trim(coalesce(x->>'agency',''))), '')       as agency
  from jsonb_array_elements(p_rows) x;

  for r in select * from _in order by 1 loop
    v_action := null; v_msg := null; v_changes := '{}';
    v_first := r.first_name; v_last := r.last_name; v_bcode := r.bcode;
    v_agency := coalesce(r.agency, 'KIMCO');

    -- EID
    if r.eid_txt is null or r.eid_txt !~ '^\d{1,12}$' then
      row_no := r.row_no; eid := r.eid_txt; employee_name := concat_ws(' ', v_first, v_last); building := v_bcode;
      action := 'error'; message := 'EID is missing or not a number.'; return next; continue;
    end if;
    v_eid := r.eid_txt::bigint;

    -- Duplicates inside the file
    select count(distinct lower(coalesce(first_name,'') || ' ' || coalesce(last_name,''))), max(i.row_no)
      into v_names, v_lastrow
      from _in i where i.eid_txt = r.eid_txt;
    if v_names > 1 then
      v_action := 'error'; v_msg := 'This EID is on different names in the file. Fix the EID before importing.';
    elsif v_lastrow <> r.row_no then
      v_action := 'skip'; v_msg := format('Listed again on row %s. That row is used.', v_lastrow);
    end if;

    -- Required fields
    if v_action is null and (v_first is null or v_last is null) then
      v_action := 'error'; v_msg := 'First and last name are required.';
    end if;

    -- Building
    if v_action is null then
      if v_bcode is null then
        v_action := 'error'; v_msg := 'Building is required.';
      elsif v_bcode = 'B28' then
        v_action := 'error'; v_msg := 'B28 is no longer used. Pick B128, B528 or B628.';
      else
        select * into v_bld from buildings b where upper(b.code) = v_bcode and b.active;
        if v_bld.id is null then
          v_action := 'error'; v_msg := format('Building %s is not set up. Add it in the admin panel first.', v_bcode);
        elsif not can_see_campus(v_bld.campus_id) then
          v_action := 'error'; v_msg := format('You do not have access to building %s.', v_bcode);
        end if;
      end if;
    end if;

    -- Agency
    if v_action is null then
      select a.id into v_ag from agencies a where upper(a.name) = v_agency and a.active;
      if v_ag is null then
        v_action := 'error'; v_msg := format('Agency %s is not set up. Add it in the admin panel first.', v_agency);
      end if;
    end if;

    -- Compare with what is already in the app
    if v_action is null then
      select * into v_emp from employees e where e.bullhorn_id = v_eid;
      if v_emp.id is null then
        v_action := 'new'; v_msg := 'New employee.';
      elsif not can_see_employee(v_emp.id) then
        v_action := 'error'; v_msg := 'This EID belongs to an employee at a campus you do not have access to.';
      elsif v_emp.status = 'terminated' then
        v_action := 'skip'; v_msg := 'Marked terminated in the app. Not changed by import.';
      else
        if lower(v_emp.first_name) <> lower(v_first) or lower(v_emp.last_name) <> lower(v_last) then
          v_changes := v_changes || format('name was %s %s', v_emp.first_name, v_emp.last_name);
        end if;
        if v_emp.agency_id <> v_ag then
          v_changes := v_changes || 'agency changed';
        end if;
        if v_emp.home_building_id <> v_bld.id then
          v_action := 'transfer';
          v_msg := format('Moves from %s to %s.', (select code from buildings where id = v_emp.home_building_id), v_bld.code);
          if array_length(v_changes, 1) > 0 then v_msg := v_msg || ' Also: ' || array_to_string(v_changes, ', ') || '.'; end if;
        elsif array_length(v_changes, 1) > 0 then
          v_action := 'update'; v_msg := 'Update: ' || array_to_string(v_changes, ', ') || '.';
        else
          v_action := 'no change'; v_msg := 'Already up to date.';
        end if;
      end if;
    end if;

    -- Save
    if p_commit and v_action in ('new','update','transfer') then
      if v_action = 'new' then
        insert into employees (bullhorn_id, first_name, last_name, agency_id, home_building_id, source)
        values (v_eid, v_first, v_last, v_ag, v_bld.id, 'import');
      else
        update employees set first_name = v_first, last_name = v_last, agency_id = v_ag where id = v_emp.id;
        if v_action = 'transfer' then
          insert into transfers (employee_id, to_building_id, notes) values (v_emp.id, v_bld.id, 'Roster import');
        end if;
      end if;
    end if;

    row_no := r.row_no; eid := r.eid_txt; employee_name := concat_ws(' ', v_first, v_last);
    building := v_bcode; action := v_action; message := v_msg;
    return next;
    v_bld := null; v_emp := null; v_ag := null;
  end loop;
end $_$;


ALTER FUNCTION public.import_roster(p_rows jsonb, p_commit boolean) OWNER TO postgres;

--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(app_role() = 'admin', false)
$$;


ALTER FUNCTION public.is_admin() OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: badges; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.badges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    card_no text NOT NULL,
    issued_on date NOT NULL,
    expires_on date NOT NULL,
    lines jsonb NOT NULL,
    reprint_number integer NOT NULL,
    printed_by uuid DEFAULT auth.uid(),
    printed_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.badges OWNER TO postgres;

--
-- Name: issue_badge(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.issue_badge(p_employee uuid) RETURNS public.badges
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_card record; v_row badges;
begin
  if coalesce(app_role(), '') not in ('admin','staff') or not can_see_employee(p_employee) then
    raise exception 'You do not have access to print badges for this employee.';
  end if;

  select * into v_card from v_badge_card where employee_id = p_employee;
  if v_card is null then raise exception 'Employee not found.'; end if;
  if not v_card.can_print then raise exception 'Cannot print: %', v_card.print_issue; end if;

  insert into badges (employee_id, card_no, issued_on, expires_on, lines, reprint_number)
  values (p_employee, v_card.card_no, v_card.issued_on, v_card.expires_on, v_card.lines,
          (select count(*) + 1 from badges where employee_id = p_employee))
  returning * into v_row;
  return v_row;
end $$;


ALTER FUNCTION public.issue_badge(p_employee uuid) OWNER TO postgres;

--
-- Name: issue_badges(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.issue_badges(p_employee uuid) RETURNS SETOF public.badges
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_emp employees%rowtype; c record; v_row badges;
begin
  if perm('badges') < 2 or not can_see_employee(p_employee) then
    raise exception 'You do not have access to print badges for this employee.';
  end if;
  select * into v_emp from employees where id = p_employee;
  if v_emp.status <> 'active' then raise exception '% % is not active.', v_emp.first_name, v_emp.last_name; end if;
  if v_emp.photo_path is null then raise exception '% % has no photo. Upload one first.', v_emp.first_name, v_emp.last_name; end if;
  if not exists (select 1 from badge_cards(p_employee)) then
    raise exception '% % has no active certifications.', v_emp.first_name, v_emp.last_name;
  end if;

  for c in select * from badge_cards(p_employee) loop
    insert into badges (employee_id, card_no, issued_on, expires_on, lines, reprint_number)
    values (p_employee, c.card_no, c.issued_on, c.expires_on, c.lines,
            (select count(*) + 1 from badges b where b.employee_id = p_employee and b.card_no = c.card_no))
    returning * into v_row;
    return next v_row;
  end loop;
end $$;


ALTER FUNCTION public.issue_badges(p_employee uuid) OWNER TO postgres;

--
-- Name: kudos_can_see(text, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.kudos_can_see(p_type text, p_target uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select app_role() is not null and app_role() <> 'client' and case
    when p_type = 'message' then exists (
      select 1 from appointment_messages m join appointments a on a.id = m.appointment_id
      where m.id = p_target and (is_admin() or a.evaluator_id in (select my_evaluator_ids())
            or ((perm('calendar') >= 1 or perm('schedule') >= 1) and can_see_employee(a.employee_id))))
    when p_type = 'eval' then exists (select 1 from evals x where x.id = p_target
            and (is_admin() or x.evaluator_id in (select my_evaluator_ids()) or x.created_by = auth.uid() or can_see_employee(x.employee_id)))
         or exists (select 1 from notifications n where n.user_id = auth.uid() and n.kind = 'completed' and n.data->'eval_ids' ? p_target::text)
    else false end
$$;


ALTER FUNCTION public.kudos_can_see(p_type text, p_target uuid) OWNER TO postgres;

--
-- Name: log_event(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.log_event(p_action text, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_email text; v_role text;
begin
  if auth.uid() is null then return; end if;
  if p_action not in ('Signed in','Signed out','Password reset sent','Password changed') then
    raise exception 'Unknown event.';
  end if;
  select o_email, o_role into v_email, v_role from audit_actor();
  insert into audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
  values ('auth', auth.uid(), auth.uid()::text, p_action, v_email, v_role, left(p_note, 300));
end $$;


ALTER FUNCTION public.log_event(p_action text, p_note text) OWNER TO postgres;

--
-- Name: log_print(text, uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.log_print(p_what text, p_employee uuid DEFAULT NULL::uuid, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_email text; v_role text;
begin
  if auth.uid() is null or app_role() is null then return; end if;
  if p_what not in ('Printed employee record', 'Printed certificate', 'Printed dashboard', 'Printed report') then
    raise exception 'Unknown print type.';
  end if;
  if p_employee is not null and not can_see_employee(p_employee) then
    raise exception 'You do not have access to this employee.';
  end if;
  select o_email, o_role into v_email, v_role from audit_actor();
  insert into audit_log (table_name, row_id, row_key, action, user_email, user_role, employee_id, note)
  values ('print', p_employee, coalesce(p_employee::text, p_what), p_what, v_email, v_role, p_employee, left(p_note, 300));
end $$;


ALTER FUNCTION public.log_print(p_what text, p_employee uuid, p_note text) OWNER TO postgres;

--
-- Name: missing_gates(uuid, uuid, text, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date DEFAULT CURRENT_DATE) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(array_agg(d.name order by d.sort_order), '{}')
  from doc_types d
  where d.active and d.is_test
    and (d.client_id is null or d.client_id = (select c.client_id from buildings b join campuses c on c.id = b.campus_id where b.id = p_building))
    and ((p_gate = 'eval'     and gate_timing(d.id, p_building) in ('eval','schedule'))
      or (p_gate = 'schedule' and gate_timing(d.id, p_building) = 'schedule'))
    and not exists (select 1 from written_tests w where w.employee_id = p_employee and w.doc_type_id = d.id and w.passed and w.test_date <= p_on)
$$;


ALTER FUNCTION public.missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date) OWNER TO postgres;

--
-- Name: my_building_ids(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_building_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select b.id from buildings b where is_admin()
  union
  select b.id from buildings b
    join campuses c on c.id = b.campus_id
    join user_campuses uc on uc.campus_id = b.campus_id and uc.user_id = auth.uid()
    join app_users u on u.id = uc.user_id and u.active
   where app_role() is not null and (u.role <> 'client' or c.client_id = u.client_id)
$$;


ALTER FUNCTION public.my_building_ids() OWNER TO postgres;

--
-- Name: my_employee_ids(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_employee_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select e.id from employees e where e.home_building_id in (select my_building_ids())
$$;


ALTER FUNCTION public.my_employee_ids() OWNER TO postgres;

--
-- Name: my_evaluator_ids(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_evaluator_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select id from evaluators where user_id = auth.uid() and app_role() is not null
$$;


ALTER FUNCTION public.my_evaluator_ids() OWNER TO postgres;

--
-- Name: my_login_state(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_login_state() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object('role', u.role, 'active', u.active,
                            'needs_mfa', u.role = 'admin' and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2')
  from app_users u where u.id = auth.uid()
$$;


ALTER FUNCTION public.my_login_state() OWNER TO postgres;

--
-- Name: my_sent(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_sent(p_limit integer DEFAULT 200) RETURNS TABLE(sent_at timestamp with time zone, kind text, title text, body text, data jsonb, appointment_id uuid, employee_id uuid, appt_status text, recipients text[], recipient_count integer, seen_count integer, last_seen_at timestamp with time zone, awaiting_reply boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with mine as (
    select n.*, coalesce(u.full_name, u.email) as to_name
    from notifications n join app_users u on u.id = n.user_id
    where n.actor_id = auth.uid()
      and (select app_role()) is not null and (select app_role()) <> 'client'
  )
  select m.created_at, m.kind, m.title, m.body, (array_agg(m.data))[1],
         m.appointment_id, m.employee_id, a.status,
         array_agg(m.to_name order by m.to_name), count(*)::int,
         count(m.read_at)::int, max(m.read_at),
         coalesce((m.kind in ('request','updated') and a.status = 'requested')
               or (m.kind = 'proposed' and a.status = 'proposed'), false)
  from mine m
  left join appointments a on a.id = m.appointment_id
  group by m.created_at, m.kind, m.title, m.body, m.appointment_id, m.employee_id, a.status
  order by m.created_at desc
  limit greatest(1, least(coalesce(p_limit, 200), 500))
$$;


ALTER FUNCTION public.my_sent(p_limit integer) OWNER TO postgres;

--
-- Name: notify_users(uuid[], text, uuid, uuid, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.notify_users(p_users uuid[], p_kind text, p_appt uuid, p_emp uuid, p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_actor text;
begin
  select coalesce(full_name, email) into v_actor from app_users where id = auth.uid();
  insert into notifications (user_id, kind, appointment_id, employee_id, title, body, data, actor_id, actor_name)
  select distinct u.id, p_kind, p_appt, p_emp, p_title, p_body, coalesce(p_data, '{}'), auth.uid(), v_actor
  from app_users u
  where u.id = any(p_users) and u.active and u.role <> 'client'
    and u.id is distinct from auth.uid();
end $$;


ALTER FUNCTION public.notify_users(p_users uuid[], p_kind text, p_appt uuid, p_emp uuid, p_title text, p_body text, p_data jsonb) OWNER TO postgres;

--
-- Name: override_eval(uuid, uuid, uuid, date, jsonb, text, uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) RETURNS TABLE(config_id uuid, passed boolean, certification_id uuid, expires_on date)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid; v_missing text[]; v_reason text := trim(coalesce(p_reason, '')); v_emp text;
begin
  if not coalesce((select override_enabled from app_settings where id = 1), false) then
    raise exception 'Overrides are turned off. An admin can turn them on in Settings.'; end if;
  if perm('evals') < 1 or app_role() = 'client' then raise exception 'Your login does not have permission to record evals.'; end if;
  if not (is_admin() or can_see_employee(p_employee) or exists (select 1 from appointments a where a.employee_id = p_employee
          and a.status in ('requested','accepted','proposed') and a.evaluator_id in (select my_evaluator_ids()))) then
    raise exception 'Employee not found.'; end if;
  if length(v_reason) < 10 then raise exception 'Explain why the override is needed (at least 10 characters).'; end if;
  if length(v_reason) > 300 then raise exception 'Keep the reason under 300 characters.'; end if;
  v_missing := missing_gates(p_employee, p_building, 'eval', p_eval_date);
  if coalesce(array_length(v_missing, 1), 0) = 0 then raise exception 'Nothing to override. The required tests are on file, so save the eval normally.'; end if;
  if not verify_my_password(p_password) then raise exception 'That password is not correct.'; end if;

  insert into eval_overrides (employee_id, building_id, evaluator_id, eval_date, appointment_id, missing, reason, requested_by)
  values (p_employee, p_building, p_evaluator, p_eval_date, p_appt, v_missing, v_reason, auth.uid()) returning id into v_id;
  perform set_config('app.override_id', v_id::text, true);
  return query select * from save_evals(p_employee, p_building, p_evaluator, p_eval_date, p_items, p_notes, p_cert_type, p_appt);
  perform set_config('app.override_id', '', true);

  select first_name || ' ' || last_name into v_emp from employees where id = p_employee;
  perform notify_users(array(select id from app_users where role = 'admin' and active), 'override', p_appt, p_employee,
    'Approval needed: override for ' || v_emp || ' · ' || (select code from buildings where id = p_building),
    v_reason, jsonb_build_object('override_id', v_id, 'missing', v_missing,
      'evaluator', (select full_name from evaluators where id = p_evaluator), 'cert_type_id', p_cert_type,
      'cert_type', (select name from cert_types where id = p_cert_type)));
end $$;


ALTER FUNCTION public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) OWNER TO postgres;

--
-- Name: password_changed(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.password_changed() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null then return; end if;
  perform log_event('Password changed');
end $$;


ALTER FUNCTION public.password_changed() OWNER TO postgres;

--
-- Name: password_reuse_ok(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.password_reuse_ok(p_new text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_n int; v_cur text;
begin
  if auth.uid() is null then return true; end if;
  if (select count(*) from password_checks where user_id = auth.uid() and checked_at > now() - interval '1 hour') >= 15 then
    raise exception 'Too many tries. Wait an hour and try again.';
  end if;
  insert into password_checks (user_id) values (auth.uid());
  delete from password_checks where checked_at < now() - interval '1 day';

  select pw_history into v_n from app_settings where id = 1;
  select encrypted_password into v_cur from auth.users where id = auth.uid();
  if v_cur is not null and v_cur <> '' and extensions.crypt(p_new, v_cur) = v_cur then return false; end if;
  return not exists (
    select 1 from (select hash from password_history where user_id = auth.uid()
                   order by changed_at desc limit greatest(v_n - 1, 0)) h
    where extensions.crypt(p_new, h.hash) = h.hash);
end $$;


ALTER FUNCTION public.password_reuse_ok(p_new text) OWNER TO postgres;

--
-- Name: password_status(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.password_status() RETURNS TABLE(must_change boolean, expired boolean, days_left integer, warn_days integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select u.must_change_password,
         (s.pw_expire_days > 0 and u.password_changed_at is not null
            and u.password_changed_at + make_interval(days => s.pw_expire_days) <= now()),
         case when s.pw_expire_days > 0 and u.password_changed_at is not null
              then greatest(0, (u.password_changed_at::date + s.pw_expire_days) - current_date) end,
         s.pw_warn_days
  from app_users u cross join app_settings s
  where u.id = auth.uid() and s.id = 1
$$;


ALTER FUNCTION public.password_status() OWNER TO postgres;

--
-- Name: perm(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.perm(p_key text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case
    when auth.uid() is null then 2
    when app_role() = 'admin' then 2
    when app_role() is null then 0
    else coalesce((select (role_perms -> app_role() ->> p_key)::int from app_settings where id = 1), 0)
  end
$$;


ALTER FUNCTION public.perm(p_key text) OWNER TO postgres;

--
-- Name: post_appt_message(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.post_appt_message(p_id uuid, p_body text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v appointments%rowtype; v_eval uuid; v_id uuid; v_body text := trim(coalesce(p_body, ''));
begin
  if app_role() is null or app_role() = 'client' then raise exception 'Your login cannot post messages.'; end if;
  if perm('messages') < 1 then raise exception 'Messages are turned off for your login. Candidate notes go in Bullhorn.'; end if;
  select * into v from appointments where id = p_id;
  if v.id is null or not (is_admin() or v.evaluator_id in (select my_evaluator_ids())
       or ((perm('calendar') >= 1 or perm('schedule') >= 1) and can_see_employee(v.employee_id))) then
    raise exception 'Appointment not found.'; end if;
  if v_body = '' then raise exception 'Type a message first.'; end if;
  if length(v_body) > 500 then raise exception 'Keep messages under 500 characters.'; end if;
  insert into appointment_messages (appointment_id, user_id, user_name, body)
  values (p_id, auth.uid(), (select coalesce(full_name, email) from app_users where id = auth.uid()), v_body) returning id into v_id;
  select user_id into v_eval from evaluators where id = v.evaluator_id;
  perform notify_users(array[v.requested_by, v_eval] || array(select distinct m.user_id from appointment_messages m where m.appointment_id = p_id),
    'message', p_id, v.employee_id, 'Message: ' || appt_label(p_id), left(v_body, 300), '{}');
  return v_id;
end $$;


ALTER FUNCTION public.post_appt_message(p_id uuid, p_body text) OWNER TO postgres;

--
-- Name: reason_check(text, text, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.reason_check(p_list text, p_text text, p_required boolean, p_what text) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v text := nullif(trim(coalesce(p_text, '')), '');
begin
  if v is null then
    if p_required then raise exception 'Pick a reason for %.', p_what; end if;
    return null;
  end if;
  if exists (select 1 from reason_codes where list = p_list and active) and not reason_ok(p_list, v) then
    raise exception 'Pick a reason for % from the list. Only choices like Other take a few words (200 characters max).', p_what;
  end if;
  return v;
end $$;


ALTER FUNCTION public.reason_check(p_list text, p_text text, p_required boolean, p_what text) OWNER TO postgres;

--
-- Name: reason_ok(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.reason_ok(p_list text, p_text text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(p_text, '') <> '' and length(p_text) <= 500 and not exists (
    select 1 from unnest(string_to_array(p_text, '; ')) part
    where not exists (
      select 1 from reason_codes r
      where r.list = p_list and r.active
        and (part = r.label
             or (r.needs_text and part like r.label || ': %' and length(substr(part, length(r.label) + 3)) between 1 and 200))))
$$;


ALTER FUNCTION public.reason_ok(p_list text, p_text text) OWNER TO postgres;

--
-- Name: record_paper_test(uuid, uuid, uuid, uuid, date, boolean, numeric, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid; v_d doc_types%rowtype; v_days int;
begin
  if app_role() is null or app_role() = 'client' or perm('evals') < 1 then
    raise exception 'Your login cannot record tests at an eval.'; end if;
  if not (is_admin() or can_see_employee(p_employee) or exists (
      select 1 from appointments a where a.employee_id = p_employee and a.status in ('requested','accepted','proposed')
        and a.evaluator_id in (select my_evaluator_ids()))) then
    raise exception 'Employee not found.'; end if;
  select * into v_d from doc_types where id = p_doc_type and active;
  if v_d.id is null or not v_d.is_test then raise exception 'Pick a test type.'; end if;
  if p_cert_type is null or not exists (select 1 from cert_types where id = p_cert_type and active) then raise exception 'Pick the certification type.'; end if;
  if p_test_date is null or p_test_date > current_date then raise exception 'The test date cannot be in the future.'; end if;
  if p_passed is null then raise exception 'Mark the test as passed or failed.'; end if;
  if p_score is not null and (p_score < 0 or p_score > 100) then raise exception 'Score must be between 0 and 100.'; end if;
  if not verify_my_password(p_password) then raise exception 'That password is not correct.'; end if;
  select scan_due_days into v_days from app_settings where id = 1;
  insert into written_tests (employee_id, doc_type_id, cert_type_id, building_id, test_date, passed, score, proctor,
                             scan_pending, scan_due_at, attested_by, attested_at, created_by)
  values (p_employee, p_doc_type, p_cert_type, p_building, p_test_date, p_passed, p_score,
          (select coalesce(full_name, email) from app_users where id = auth.uid()),
          true, now() + make_interval(days => coalesce(v_days, 1)), auth.uid(), now(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;


ALTER FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) OWNER TO postgres;

--
-- Name: respond_appointment(uuid, text, text, date, time without time zone); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text DEFAULT NULL::text, p_date date DEFAULT NULL::date, p_time time without time zone DEFAULT NULL::time without time zone) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v appointments%rowtype; v_is_eval boolean; v_is_staff boolean; v_note text;
begin
  if app_role() is null or app_role() = 'client' then raise exception 'Your login cannot respond to eval appointments.'; end if;
  select * into v from appointments where id = p_id for update;
  if v.id is null then raise exception 'Appointment not found.'; end if;
  v_is_eval  := is_admin() or v.evaluator_id in (select my_evaluator_ids());
  v_is_staff := is_admin() or (perm('schedule') >= 1 and can_see_employee(v.employee_id));
  if v.status in ('completed','canceled','no_show') then raise exception 'This appointment is closed.'; end if;

  if p_action = 'accept' and v.status = 'requested' then
    if not v_is_eval then raise exception 'Only the assigned evaluator can accept this request.'; end if;
    update appointments set status = 'accepted', status_note = null, status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_action = 'accept' and v.status = 'proposed' then
    if not v_is_staff then raise exception 'Only staff who schedule evals can accept a proposed time.'; end if;
    update appointments set appt_date = proposed_date, appt_time = proposed_time, proposed_date = null, proposed_time = null,
           status = 'accepted', status_note = 'Proposed time accepted', status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now()
     where id = p_id;
  elsif p_action = 'decline' then
    if not v_is_eval then raise exception 'Only the assigned evaluator can decline.'; end if;
    if v.status not in ('requested','accepted','proposed') then raise exception 'This appointment cannot be declined now.'; end if;
    v_note := reason_check('decline', p_note, true, 'declining');
    update appointments set status = 'declined', status_note = v_note, proposed_date = null, proposed_time = null,
           status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_action = 'propose' then
    if not v_is_eval then raise exception 'Only the assigned evaluator can propose a new time.'; end if;
    if v.status not in ('requested','accepted','proposed') then raise exception 'A new time cannot be proposed now.'; end if;
    if p_date is null or p_time is null then raise exception 'Pick the new date and time.'; end if;
    if p_date < current_date then raise exception 'The new date cannot be in the past.'; end if;
    v_note := reason_check('propose', p_note, false, 'the new time');
    update appointments set status = 'proposed', proposed_date = p_date, proposed_time = p_time, status_note = v_note,
           status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  else
    raise exception 'That action is not available for this appointment right now.';
  end if;
end $$;


ALTER FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text, p_date date, p_time time without time zone) OWNER TO postgres;

--
-- Name: review_override(uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.review_override(p_id uuid, p_approve boolean, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare o eval_overrides%rowtype; c record; v_note text := nullif(trim(coalesce(p_note, '')), ''); v_emp text; v_appt_by uuid;
begin
  if not is_admin() then raise exception 'Only an admin can approve or reject overrides.'; end if;
  select * into o from eval_overrides where id = p_id for update;
  if o.id is null then raise exception 'Override not found.'; end if;
  if o.status <> 'pending' then raise exception 'This override was already %.', o.status; end if;
  if not p_approve and v_note is null then raise exception 'Enter a reason for rejecting.'; end if;

  if p_approve then
    for c in select * from certifications where override_id = p_id and void_reason = 'Pending approval' loop
      update certifications set voided_at = null, void_reason = null where id = c.id;
      update certifications set superseded_by = c.id
       where employee_id = c.employee_id and config_id = c.config_id and building_id = c.building_id
         and id <> c.id and superseded_by is null and voided_at is null and issued_on <= c.issued_on;
    end loop;
  else
    update certifications set void_reason = 'Override rejected: ' || left(v_note, 200)
     where override_id = p_id and void_reason = 'Pending approval';
  end if;
  update eval_overrides set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note where id = p_id;

  select first_name || ' ' || last_name into v_emp from employees where id = o.employee_id;
  select requested_by into v_appt_by from appointments where id = o.appointment_id;
  perform notify_users(array[o.requested_by, v_appt_by], 'override_' || case when p_approve then 'approved' else 'rejected' end,
    o.appointment_id, o.employee_id,
    'Override ' || case when p_approve then 'approved' else 'rejected' end || ': ' || v_emp || ' · ' || (select code from buildings where id = o.building_id),
    v_note, jsonb_build_object('override_id', p_id));
end $$;


ALTER FUNCTION public.review_override(p_id uuid, p_approve boolean, p_note text) OWNER TO postgres;

--
-- Name: save_appointment(uuid, uuid, uuid, uuid, date, time without time zone, integer, uuid[], text, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid; v_old appointments%rowtype; v_status text; v_missing text[];
begin
  if perm('schedule') < 1 or app_role() = 'client' then raise exception 'Your login does not have permission to schedule evals.'; end if;
  if not can_see_employee(p_employee) then raise exception 'You do not have access to this employee.'; end if;
  if (select status from employees where id = p_employee) <> 'active' then raise exception 'Only active employees can be scheduled.'; end if;
  if not exists (select 1 from buildings where id = p_building and active) or not can_see_building(p_building) then
    raise exception 'Pick an active building you have access to.'; end if;
  if not exists (select 1 from evaluators where id = p_evaluator and active) then raise exception 'Pick an active evaluator.'; end if;
  if p_cert_type is null or not exists (select 1 from cert_types where id = p_cert_type and active) then raise exception 'Pick the certification type.'; end if;
  if p_date is null or p_time is null then raise exception 'Pick a date and time.'; end if;
  if p_id is null and p_date < current_date then raise exception 'The date cannot be in the past.'; end if;
  if exists (select 1 from unnest(coalesce(p_configs, '{}')) c
             where not exists (select 1 from building_equipment be where be.building_id = p_building and be.config_id = c and be.active)) then
    raise exception 'Some of the equipment picked is not set up at this building.'; end if;
  v_missing := missing_gates(p_employee, p_building, 'schedule');
  if array_length(v_missing, 1) > 0 then
    raise exception 'Needs a passed % on file before an eval can be scheduled.', array_to_string(v_missing, ' and ');
  end if;

  if p_id is null then
    insert into appointments (employee_id, building_id, evaluator_id, appt_date, appt_time, duration_min, config_ids, notes, requested_by, status_changed_by, cert_type_id)
    values (p_employee, p_building, p_evaluator, p_date, p_time, coalesce(p_duration, 60), coalesce(p_configs, '{}'), nullif(trim(p_notes), ''), auth.uid(), auth.uid(), p_cert_type)
    returning id into v_id;
  else
    select * into v_old from appointments where id = p_id for update;
    if v_old.id is null or not can_see_employee(v_old.employee_id) then raise exception 'Appointment not found.'; end if;
    if v_old.status in ('completed','canceled','no_show') then raise exception 'This appointment is closed and cannot be changed.'; end if;
    v_status := case when (p_evaluator, p_date, p_time) is distinct from (v_old.evaluator_id, v_old.appt_date, v_old.appt_time)
                     then 'requested' else v_old.status end;
    update appointments
       set employee_id = p_employee, building_id = p_building, evaluator_id = p_evaluator, appt_date = p_date, appt_time = p_time,
           duration_min = coalesce(p_duration, 60), config_ids = coalesce(p_configs, '{}'), notes = nullif(trim(p_notes), ''),
           cert_type_id = p_cert_type, status = v_status,
           status_changed_at = case when v_status <> v_old.status then now() else status_changed_at end,
           status_changed_by = case when v_status <> v_old.status then auth.uid() else status_changed_by end,
           updated_at = now()
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end $$;


ALTER FUNCTION public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) OWNER TO postgres;

--
-- Name: save_evals(uuid, uuid, uuid, date, jsonb, text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text DEFAULT NULL::text, p_cert_type uuid DEFAULT NULL::uuid, p_appt uuid DEFAULT NULL::uuid) RETURNS TABLE(config_id uuid, passed boolean, certification_id uuid, expires_on date)
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$            -- runs as the user: security rules apply
declare it jsonb; v_eval uuid; v_ids uuid[] := '{}';
begin
  if public.perm('evals') < 1 then raise exception 'Your login does not have permission to record evals.'; end if;
  if p_cert_type is null or not exists (select 1 from public.cert_types where id = p_cert_type and active) then
    raise exception 'Pick the certification type.'; end if;
  if p_eval_date > current_date then raise exception 'Eval date cannot be in the future.'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Mark at least one piece of equipment as Pass or Fail.'; end if;
  if not exists (select 1 from public.evaluators e where e.id = p_evaluator and e.active) then raise exception 'Pick an active evaluator.'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    insert into public.evals (employee_id, building_id, config_id, evaluator_id, eval_date, passed, notes, cert_type_id)
    values (p_employee, p_building, (it->>'config_id')::uuid, p_evaluator, p_eval_date, (it->>'passed')::boolean, p_notes, p_cert_type)
    returning id into v_eval;
    v_ids := v_ids || v_eval;
    config_id := (it->>'config_id')::uuid;
    passed := (it->>'passed')::boolean;
    select c.id, c.expires_on into certification_id, expires_on from public.certifications c where c.eval_id = v_eval;
    return next;
  end loop;
  perform public.eval_completed(p_employee, p_building, p_evaluator, p_eval_date, p_cert_type, p_notes, v_ids, p_appt);
end $$;


ALTER FUNCTION public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid) OWNER TO postgres;

--
-- Name: set_employee_photo(bigint, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.set_employee_photo(p_eid bigint, p_path text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid;
begin
  if perm('photo_upload') < 1 then
    raise exception 'Your login does not have permission to upload photos.';
  end if;
  select id into v_id from employees where bullhorn_id = p_eid;
  if v_id is null then raise exception 'No employee with EID %.', p_eid; end if;
  if not can_see_employee(v_id) then raise exception 'You do not have access to this employee.'; end if;
  if p_path not like p_eid::text || '/%' then raise exception 'Photo path must start with the EID folder.'; end if;
  update employees set photo_path = p_path where id = v_id;
end $$;


ALTER FUNCTION public.set_employee_photo(p_eid bigint, p_path text) OWNER TO postgres;

--
-- Name: setting_term_years(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.setting_term_years() RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select cert_term_years from app_settings where id = 1
$$;


ALTER FUNCTION public.setting_term_years() OWNER TO postgres;

--
-- Name: tg_appt_notes(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_appt_notes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or perm('appt_notes') >= 1 then
    if new.notes is not null and length(new.notes) > 300 and (tg_op = 'INSERT' or new.notes is distinct from old.notes) then
      raise exception 'Keep appointment notes under 300 characters. Candidate notes go in Bullhorn.';
    end if;
    return new;
  end if;
  new.notes := case when tg_op = 'INSERT' then null else old.notes end;
  return new;
end $$;


ALTER FUNCTION public.tg_appt_notes() OWNER TO postgres;

--
-- Name: tg_appt_notify(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_appt_notify() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_eval uuid; v_old_eval uuid; v_lbl text := appt_label(new.id); v_ct text;
        v_data jsonb; v_moved boolean;
begin
  select user_id into v_eval from evaluators where id = new.evaluator_id;
  select name into v_ct from cert_types where id = new.cert_type_id;
  v_data := jsonb_build_object('cert_type', v_ct, 'cert_type_id', new.cert_type_id, 'status', new.status);

  if tg_op = 'INSERT' then
    perform notify_users(array[v_eval], 'request', new.id, new.employee_id, 'New eval request: ' || v_lbl, new.notes, v_data);
    return new;
  end if;

  v_moved := (new.appt_date, new.appt_time) is distinct from (old.appt_date, old.appt_time);
  if new.evaluator_id is distinct from old.evaluator_id then
    select user_id into v_old_eval from evaluators where id = old.evaluator_id;
    perform notify_users(array[v_old_eval], 'canceled', new.id, new.employee_id, 'Eval moved to another evaluator: ' || v_lbl, null, v_data);
  end if;

  if new.status = 'completed' then
    return new;   -- results go out from the eval itself
  elsif new.status = 'requested' and (old.status <> 'requested' or v_moved or new.evaluator_id is distinct from old.evaluator_id) then
    perform notify_users(array[v_eval], case when new.evaluator_id is distinct from old.evaluator_id then 'request' else 'updated' end,
      new.id, new.employee_id, case when new.evaluator_id is distinct from old.evaluator_id then 'New eval request: ' else 'Eval request changed: ' end || v_lbl, new.notes, v_data);
  elsif new.status <> old.status then
    if new.status = 'accepted' then
      perform notify_users(array[new.requested_by, v_eval], 'accepted', new.id, new.employee_id, 'Accepted: ' || v_lbl, new.status_note, v_data);
    elsif new.status = 'declined' then
      perform notify_users(array[new.requested_by], 'declined', new.id, new.employee_id, 'Declined: ' || v_lbl, new.status_note, v_data);
    elsif new.status = 'proposed' then
      perform notify_users(array[new.requested_by], 'proposed', new.id, new.employee_id,
        'New time proposed: ' || v_lbl || ' → ' || to_char(new.proposed_date, 'Mon FMDD') || ' ' || to_char(new.proposed_time, 'FMHH12:MI AM'), new.status_note,
        v_data || jsonb_build_object('proposed_date', new.proposed_date, 'proposed_time', new.proposed_time));
    elsif new.status in ('canceled', 'no_show') then
      perform notify_users(array[new.requested_by, v_eval], 'canceled', new.id, new.employee_id,
        case when new.status = 'canceled' then 'Canceled: ' else 'No show: ' end || v_lbl, new.status_note, v_data);
    end if;
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_appt_notify() OWNER TO postgres;

--
-- Name: tg_audit(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_audit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_uuid text := '^[0-9a-fA-F-]{36}$';
  v_email text; v_role text;
begin
  -- Skip saves that changed nothing but the timestamp
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return new;
  end if;
  select o_email, o_role into v_email, v_role from audit_actor();
  insert into audit_log (table_name, row_id, row_key, action, old_row, new_row, user_email, user_role, employee_id)
  values (tg_table_name,
          case when v_row->>'id' ~ v_uuid then (v_row->>'id')::uuid end,
          coalesce(v_row->>'id', concat_ws('/', v_row->>'building_id', v_row->>'config_id', v_row->>'user_id', v_row->>'campus_id')),
          tg_op, v_old, v_new, v_email, v_role,
          case when tg_table_name = 'employees' and v_row->>'id' ~ v_uuid then (v_row->>'id')::uuid
               when v_row->>'employee_id' ~ v_uuid then (v_row->>'employee_id')::uuid end);
  return coalesce(new, old);
end $_$;


ALTER FUNCTION public.tg_audit() OWNER TO postgres;

--
-- Name: tg_audit_locked(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_audit_locked() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  raise exception 'The activity log cannot be changed or deleted.';
end $$;


ALTER FUNCTION public.tg_audit_locked() OWNER TO postgres;

--
-- Name: tg_campus_client(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_campus_client() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.client_id is not null then select name into new.client_name from public.clients where id = new.client_id; end if;
  if new.client_id is null and coalesce(new.client_name, '') <> '' then select id into new.client_id from public.clients where name = trim(new.client_name); end if;
  return new;
end $$;


ALTER FUNCTION public.tg_campus_client() OWNER TO postgres;

--
-- Name: tg_client_campus_check(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_client_campus_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_role text; v_client uuid;
begin
  select role, client_id into v_role, v_client from app_users where id = new.user_id;
  if v_role = 'client' and not exists (select 1 from campuses c where c.id = new.campus_id and c.client_id = v_client) then
    raise exception 'A client login can only be given campuses that belong to its own client.';
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_client_campus_check() OWNER TO postgres;

--
-- Name: tg_client_user_check(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_client_user_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.role = 'client' then
    if new.client_id is null then raise exception 'Pick the client for this client login.'; end if;
    if exists (select 1 from user_campuses uc join campuses c on c.id = uc.campus_id
               where uc.user_id = new.id and c.client_id is distinct from new.client_id) then
      raise exception 'This login has campuses from another client. Remove them first.';
    end if;
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_client_user_check() OWNER TO postgres;

--
-- Name: tg_eid_locked(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_eid_locked() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.bullhorn_id is distinct from old.bullhorn_id then
    raise exception 'The Employee ID cannot be changed after it is created.';
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_eid_locked() OWNER TO postgres;

--
-- Name: tg_employee_status(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_employee_status() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.status is distinct from old.status then
    new.status_date := coalesce(nullif(new.status_date, old.status_date), current_date);
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_employee_status() OWNER TO postgres;

--
-- Name: tg_employee_terminated(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_employee_terminated() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.status = 'terminated' and old.status <> 'terminated' then
    update certifications
       set voided_at = now(), void_reason = 'Terminated'
     where employee_id = new.id and voided_at is null;
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_employee_terminated() OWNER TO postgres;

--
-- Name: tg_eval_feedback(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_eval_feedback() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or new.source in ('migration','import','api','correction') then return new; end if;
  if perm('eval_feedback') < 1 then new.notes := null; return new; end if;
  new.notes := reason_check('eval_feedback', new.notes, false, 'eval feedback');
  return new;
end $$;


ALTER FUNCTION public.tg_eval_feedback() OWNER TO postgres;

--
-- Name: tg_eval_issue_cert(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_eval_issue_cert() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_new uuid;
begin
  if new.passed and new.override_id is not null then
    insert into certifications (employee_id, eval_id, config_id, building_id, issued_on, expires_on, voided_at, void_reason, override_id)
    values (new.employee_id, new.id, new.config_id, new.building_id, new.eval_date,
            (new.eval_date + make_interval(years => setting_term_years()))::date, now(), 'Pending approval', new.override_id);
    return new;
  end if;
  if new.passed then
    insert into certifications (employee_id, eval_id, config_id, building_id, issued_on, expires_on)
    values (new.employee_id, new.id, new.config_id, new.building_id, new.eval_date,
            (new.eval_date + make_interval(years => setting_term_years()))::date)
    returning id into v_new;
    update certifications set superseded_by = v_new
     where employee_id = new.employee_id and config_id = new.config_id and building_id = new.building_id
       and id <> v_new and superseded_by is null and voided_at is null and issued_on <= new.eval_date;
  else
    update certifications
       set voided_at = now(), void_reason = 'Failed eval on ' || to_char(new.eval_date, 'MM/DD/YYYY'), voided_by_eval = new.id
     where employee_id = new.employee_id and config_id = new.config_id
       and superseded_by is null and voided_at is null and issued_on <= new.eval_date;
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_eval_issue_cert() OWNER TO postgres;

--
-- Name: tg_eval_keep_cert_type(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_eval_keep_cert_type() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.source = 'correction' and new.cert_type_id is null and new.corrects is not null then
    select cert_type_id into new.cert_type_id from public.evals where id = new.corrects;
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_eval_keep_cert_type() OWNER TO postgres;

--
-- Name: tg_eval_lock(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_eval_lock() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if (new.employee_id, new.building_id, new.config_id, new.evaluator_id, new.eval_date, new.passed)
     is distinct from
     (old.employee_id, old.building_id, old.config_id, old.evaluator_id, old.eval_date, old.passed) then
    raise exception 'Evals cannot be edited after they are saved. Void the certification and record a new eval.';
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_eval_lock() OWNER TO postgres;

--
-- Name: tg_eval_validate(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_eval_validate() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_status text; v_test uuid; v_mode text := current_setting('app.eval_correction', true); v_missing text[];
        v_ovr uuid := nullif(current_setting('app.override_id', true), '')::uuid;
begin
  -- override_id can only come from override_eval
  new.override_id := case when v_ovr is not null and exists (select 1 from eval_overrides o where o.id = v_ovr and o.status = 'pending'
                            and o.requested_by = auth.uid() and o.employee_id = new.employee_id and o.building_id = new.building_id)
                          then v_ovr end;
  if new.source = 'migration' then
    if auth.uid() is not null and not is_admin() then raise exception 'Only an admin can load migration records.'; end if;
    return new;
  end if;
  if new.source = 'correction' and coalesce(v_mode, '') = '' then
    raise exception 'Corrections must be made with the Correct eval option.';
  end if;
  select status into v_status from employees where id = new.employee_id;
  if v_status is distinct from 'active' then
    raise exception 'Employee is not active. Evals can only be recorded for active employees.';
  end if;
  if not (new.source = 'correction' and v_mode like '%same_equipment%') and not exists (
      select 1 from building_equipment be join equipment_configs ec on ec.id = be.config_id
      where be.building_id = new.building_id and be.config_id = new.config_id and be.active and ec.active) then
    raise exception 'This equipment is not set up for the selected building. Add it in Admin > Equipment by Building.';
  end if;

  v_missing := missing_gates(new.employee_id, new.building_id, 'eval', new.eval_date);
  if array_length(v_missing, 1) > 0 and new.override_id is null then
    if new.source = 'correction' and v_mode like '%from_history%' then return new; end if;
    raise exception 'Missing a passed % dated on or before the eval date. Add it in Training records first.', array_to_string(v_missing, ' and ');
  end if;
  select w.id into v_test from written_tests w join doc_types d on d.id = w.doc_type_id
   where w.employee_id = new.employee_id and w.passed and w.test_date <= new.eval_date
     and gate_timing(d.id, new.building_id) in ('eval','schedule')
   order by w.test_date desc limit 1;
  new.written_test_id := v_test;
  return new;
end $$;


ALTER FUNCTION public.tg_eval_validate() OWNER TO postgres;

--
-- Name: tg_password_changed(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_password_changed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if old.encrypted_password is not null and old.encrypted_password <> '' then
    insert into public.password_history (user_id, hash) values (old.id, old.encrypted_password);
  end if;
  update public.app_users
     set password_changed_at = now(), must_change_password = false
   where id = new.id;
  return new;
end $$;


ALTER FUNCTION public.tg_password_changed() OWNER TO postgres;

--
-- Name: tg_record_defaults(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_record_defaults() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_test boolean;
begin
  -- An older app version saves without these: treat it as a client written test, new certification, home building
  if new.doc_type_id is null then new.doc_type_id := (select id from doc_types where code = 'client_written'); end if;
  if new.cert_type_id is null then new.cert_type_id := (select id from cert_types where code = 'new'); end if;
  if new.building_id is null then new.building_id := (select home_building_id from employees where id = new.employee_id); end if;
  select is_test into v_test from doc_types where id = new.doc_type_id;
  if v_test and new.passed is null then raise exception 'Pick Passed or Failed for this test.'; end if;
  if not v_test then new.passed := null; new.score := null; end if;
  if tg_op = 'UPDATE' and (new.doc_type_id, new.cert_type_id, new.building_id, new.config_ids)
                          is distinct from (old.doc_type_id, old.cert_type_id, old.building_id, old.config_ids) then
    new.auto_labeled := false;   -- someone reviewed it
  end if;
  new.updated_at := now();
  return new;
end $$;


ALTER FUNCTION public.tg_record_defaults() OWNER TO postgres;

--
-- Name: tg_scan_uploaded(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_scan_uploaded() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if coalesce(new.file_path, '') <> '' and new.file_path is distinct from old.file_path then
    new.scan_pending := false;
    new.file_removed_at := null;
    new.file_removed_reason := null;
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_scan_uploaded() OWNER TO postgres;

--
-- Name: tg_touch(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin new.updated_at := now(); return new; end $$;


ALTER FUNCTION public.tg_touch() OWNER TO postgres;

--
-- Name: tg_transfer_after(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_transfer_after() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  update employees set home_building_id = new.to_building_id where id = new.employee_id;
  return new;
end $$;


ALTER FUNCTION public.tg_transfer_after() OWNER TO postgres;

--
-- Name: tg_transfer_before(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.tg_transfer_before() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  select home_building_id into new.from_building_id from employees where id = new.employee_id;
  if new.from_building_id = new.to_building_id then
    raise exception 'Employee is already assigned to that building.';
  end if;
  return new;
end $$;


ALTER FUNCTION public.tg_transfer_before() OWNER TO postgres;

--
-- Name: toggle_kudos(text, uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.toggle_kudos(p_type text, p_target uuid, p_emoji text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_to uuid[]; v_lbl text; v_appt uuid; v_emp uuid; v_icon text;
begin
  if perm('kudos') < 1 then raise exception 'Kudos are turned off for your login.'; end if;
  if p_emoji not in ('thumbs','clap','check','smile') then raise exception 'Pick a reaction.'; end if;
  if not kudos_can_see(p_type, p_target) then raise exception 'That item is not available to you.'; end if;
  if exists (select 1 from kudos where target_type = p_type and target_id = p_target and user_id = auth.uid() and emoji = p_emoji) then
    delete from kudos where target_type = p_type and target_id = p_target and user_id = auth.uid() and emoji = p_emoji;
    return false;
  end if;
  insert into kudos (target_type, target_id, user_id, user_name, emoji)
  values (p_type, p_target, auth.uid(), (select coalesce(full_name, email) from app_users where id = auth.uid()), p_emoji);

  v_icon := case p_emoji when 'thumbs' then '👍' when 'clap' then '👏' when 'check' then '✅' else '😊' end;
  if p_type = 'message' then
    select array[m.user_id], m.appointment_id, a.employee_id into v_to, v_appt, v_emp
      from appointment_messages m join appointments a on a.id = m.appointment_id where m.id = p_target;
    v_lbl := 'your message: ' || appt_label(v_appt);
  else
    select array[x.created_by, v.user_id], x.employee_id, e.first_name || ' ' || e.last_name || ' · ' || b.code
      into v_to, v_emp, v_lbl
      from evals x join employees e on e.id = x.employee_id join buildings b on b.id = x.building_id
      left join evaluators v on v.id = x.evaluator_id where x.id = p_target;
    v_lbl := 'eval results for ' || v_lbl;
  end if;
  perform notify_users(v_to, 'kudos', v_appt, v_emp, v_icon || ' Kudos on ' || v_lbl, null,
                       jsonb_build_object('emoji', p_emoji, 'target_type', p_type, 'target_id', p_target));
  return true;
end $$;


ALTER FUNCTION public.toggle_kudos(p_type text, p_target uuid, p_emoji text) OWNER TO postgres;

--
-- Name: user_display_name(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.user_display_name(p_user uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(u.full_name, u.email) from app_users u
  where u.id = p_user and app_role() is not null and app_role() <> 'client'
$$;


ALTER FUNCTION public.user_display_name(p_user uuid) OWNER TO postgres;

--
-- Name: verify_my_password(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.verify_my_password(p_password text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_hash text;
begin
  if auth.uid() is null then return false; end if;
  if (select count(*) from password_checks where user_id = auth.uid() and checked_at > now() - interval '1 hour') >= 15 then
    raise exception 'Too many password tries. Wait an hour and try again.';
  end if;
  insert into password_checks (user_id) values (auth.uid());
  select encrypted_password into v_hash from auth.users where id = auth.uid();
  return v_hash is not null and coalesce(p_password, '') <> '' and v_hash = extensions.crypt(p_password, v_hash);
end $$;


ALTER FUNCTION public.verify_my_password(p_password text) OWNER TO postgres;

--
-- Name: agencies; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.agencies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.agencies OWNER TO postgres;

--
-- Name: app_settings; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.app_settings (
    id integer DEFAULT 1 NOT NULL,
    cert_term_years integer DEFAULT 3 NOT NULL,
    alert_days integer DEFAULT 30 NOT NULL,
    max_card_lines integer DEFAULT 8 NOT NULL,
    card_title text DEFAULT 'FORKLIFT OPERATOR''S LICENSE'::text NOT NULL,
    card_legal_text text NOT NULL,
    issuing_authority text DEFAULT 'Kimco Staffing'::text NOT NULL,
    logo_path text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    client_view jsonb DEFAULT '{"photos": true, "emp_test": true, "report_due": true, "test_scans": true, "certificate": true, "report_gaps": false, "dash_kpi_due": true, "dash_activity": false, "dash_kpi_test": false, "dash_kpi_photo": false, "dash_kpi_print": false, "dash_kpi_active": true, "dash_kpi_nocert": true, "report_activity": false, "dash_kpi_current": true, "dash_kpi_expired": true, "dash_recert_list": true, "report_certified": true, "certificate_print": false}'::jsonb NOT NULL,
    role_perms jsonb,
    pw_expire_days integer DEFAULT 180 NOT NULL,
    pw_warn_days integer DEFAULT 14 NOT NULL,
    pw_history integer DEFAULT 5 NOT NULL,
    scan_due_days integer DEFAULT 1 NOT NULL,
    override_enabled boolean DEFAULT false NOT NULL,
    CONSTRAINT app_settings_alert_days_check CHECK (((alert_days >= 1) AND (alert_days <= 365))),
    CONSTRAINT app_settings_cert_term_years_check CHECK (((cert_term_years >= 1) AND (cert_term_years <= 10))),
    CONSTRAINT app_settings_id_check CHECK ((id = 1)),
    CONSTRAINT app_settings_max_card_lines_check CHECK (((max_card_lines >= 1) AND (max_card_lines <= 12))),
    CONSTRAINT app_settings_pw_check CHECK ((((pw_expire_days >= 0) AND (pw_expire_days <= 730)) AND ((pw_warn_days >= 0) AND (pw_warn_days <= 60)) AND ((pw_history >= 1) AND (pw_history <= 24)))),
    CONSTRAINT app_settings_scan_due_check CHECK (((scan_due_days >= 0) AND (scan_due_days <= 30)))
);


ALTER TABLE public.app_settings OWNER TO postgres;

--
-- Name: app_users; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.app_users (
    id uuid NOT NULL,
    full_name text NOT NULL,
    email text NOT NULL,
    role text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    must_change_password boolean DEFAULT true NOT NULL,
    password_changed_at timestamp with time zone,
    client_id uuid,
    CONSTRAINT app_users_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'evaluator'::text, 'staff'::text, 'client'::text])))
);


ALTER TABLE public.app_users OWNER TO postgres;

--
-- Name: appointment_messages; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.appointment_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    appointment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_name text,
    CONSTRAINT appointment_messages_body_check CHECK (((length(body) >= 1) AND (length(body) <= 2000)))
);


ALTER TABLE public.appointment_messages OWNER TO postgres;

--
-- Name: appointments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.appointments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    building_id uuid NOT NULL,
    evaluator_id uuid NOT NULL,
    appt_date date NOT NULL,
    appt_time time without time zone NOT NULL,
    duration_min integer DEFAULT 60 NOT NULL,
    config_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    notes text,
    status text DEFAULT 'requested'::text NOT NULL,
    status_note text,
    status_changed_at timestamp with time zone DEFAULT now() NOT NULL,
    status_changed_by uuid,
    requested_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    cert_type_id uuid,
    proposed_date date,
    proposed_time time without time zone,
    CONSTRAINT appointments_duration_min_check CHECK (((duration_min >= 15) AND (duration_min <= 480))),
    CONSTRAINT appointments_status_check CHECK ((status = ANY (ARRAY['requested'::text, 'accepted'::text, 'declined'::text, 'proposed'::text, 'completed'::text, 'canceled'::text, 'no_show'::text])))
);


ALTER TABLE public.appointments OWNER TO postgres;

--
-- Name: attachments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.attachments OWNER TO postgres;

--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    table_name text NOT NULL,
    row_id uuid,
    action text NOT NULL,
    changed_by uuid DEFAULT auth.uid(),
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    old_row jsonb,
    new_row jsonb,
    row_key text,
    user_email text,
    user_role text,
    employee_id uuid,
    note text
);


ALTER TABLE public.audit_log OWNER TO postgres;

--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.audit_log_id_seq OWNER TO postgres;

--
-- Name: audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.audit_log_id_seq OWNED BY public.audit_log.id;


--
-- Name: brands; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.brands (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.brands OWNER TO postgres;

--
-- Name: building_equipment; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.building_equipment (
    building_id uuid NOT NULL,
    config_id uuid NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.building_equipment OWNER TO postgres;

--
-- Name: buildings; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.buildings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    campus_id uuid NOT NULL,
    street text NOT NULL,
    city text NOT NULL,
    state text DEFAULT 'CA'::text NOT NULL,
    zip text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.buildings OWNER TO postgres;

--
-- Name: campuses; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.campuses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    client_name text DEFAULT 'Maersk'::text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    client_id uuid
);


ALTER TABLE public.campuses OWNER TO postgres;

--
-- Name: cert_types; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.cert_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    code text,
    sort_order integer DEFAULT 100 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    icon text,
    color text
);


ALTER TABLE public.cert_types OWNER TO postgres;

--
-- Name: certifications; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.certifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    eval_id uuid NOT NULL,
    config_id uuid NOT NULL,
    building_id uuid NOT NULL,
    issued_on date NOT NULL,
    expires_on date NOT NULL,
    superseded_by uuid,
    voided_at timestamp with time zone,
    void_reason text,
    bullhorn_cert_id bigint,
    bullhorn_synced_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    voided_by_eval uuid,
    override_id uuid
);


ALTER TABLE public.certifications OWNER TO postgres;

--
-- Name: clients; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.clients OWNER TO postgres;

--
-- Name: doc_gate_rules; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.doc_gate_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    doc_type_id uuid NOT NULL,
    building_id uuid NOT NULL,
    timing text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT doc_gate_rules_timing_check CHECK ((timing = ANY (ARRAY['none'::text, 'eval'::text, 'schedule'::text])))
);


ALTER TABLE public.doc_gate_rules OWNER TO postgres;

--
-- Name: doc_types; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.doc_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    code text,
    client_id uuid,
    is_test boolean DEFAULT false NOT NULL,
    gates_eval boolean DEFAULT false NOT NULL,
    gates_schedule boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 100 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.doc_types OWNER TO postgres;

--
-- Name: employees; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.employees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bullhorn_id bigint NOT NULL,
    first_name text NOT NULL,
    last_name text NOT NULL,
    agency_id uuid NOT NULL,
    home_building_id uuid NOT NULL,
    photo_path text,
    status text DEFAULT 'active'::text NOT NULL,
    status_date date DEFAULT CURRENT_DATE NOT NULL,
    source text DEFAULT 'manual'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employees_bullhorn_id_positive CHECK ((bullhorn_id > 0)),
    CONSTRAINT employees_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'import'::text, 'api'::text, 'migration'::text]))),
    CONSTRAINT employees_status_check CHECK ((status = ANY (ARRAY['active'::text, 'terminated'::text])))
);


ALTER TABLE public.employees OWNER TO postgres;

--
-- Name: equipment_configs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.equipment_configs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type_id uuid NOT NULL,
    brand_id uuid NOT NULL,
    attachment_id uuid NOT NULL,
    power_train_id uuid NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.equipment_configs OWNER TO postgres;

--
-- Name: equipment_types; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.equipment_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.equipment_types OWNER TO postgres;

--
-- Name: eval_overrides; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.eval_overrides (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    building_id uuid NOT NULL,
    evaluator_id uuid,
    eval_date date NOT NULL,
    appointment_id uuid,
    missing text[] DEFAULT '{}'::text[] NOT NULL,
    reason text NOT NULL,
    requested_by uuid NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    review_note text,
    CONSTRAINT eval_overrides_reason_check CHECK (((length(reason) >= 10) AND (length(reason) <= 300))),
    CONSTRAINT eval_overrides_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);


ALTER TABLE public.eval_overrides OWNER TO postgres;

--
-- Name: evals; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    building_id uuid NOT NULL,
    config_id uuid NOT NULL,
    evaluator_id uuid NOT NULL,
    eval_date date NOT NULL,
    passed boolean NOT NULL,
    written_test_id uuid,
    notes text,
    source text DEFAULT 'manual'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    corrected_at timestamp with time zone,
    corrected_by uuid,
    correction_reason text,
    replaced_by uuid,
    corrects uuid,
    cert_type_id uuid,
    override_id uuid,
    CONSTRAINT evals_eval_date_check CHECK ((eval_date <= CURRENT_DATE)),
    CONSTRAINT evals_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'import'::text, 'api'::text, 'migration'::text, 'correction'::text])))
);


ALTER TABLE public.evals OWNER TO postgres;

--
-- Name: evaluators; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evaluators (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    full_name text NOT NULL,
    campus_id uuid,
    user_id uuid,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.evaluators OWNER TO postgres;

--
-- Name: kudos; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.kudos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    target_type text NOT NULL,
    target_id uuid NOT NULL,
    user_id uuid NOT NULL,
    user_name text,
    emoji text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT kudos_emoji_check CHECK ((emoji = ANY (ARRAY['thumbs'::text, 'clap'::text, 'check'::text, 'smile'::text]))),
    CONSTRAINT kudos_target_type_check CHECK ((target_type = ANY (ARRAY['eval'::text, 'message'::text])))
);


ALTER TABLE public.kudos OWNER TO postgres;

--
-- Name: notifications; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    kind text NOT NULL,
    appointment_id uuid,
    employee_id uuid,
    title text NOT NULL,
    body text,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    actor_id uuid,
    actor_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone
);


ALTER TABLE public.notifications OWNER TO postgres;

--
-- Name: password_checks; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.password_checks (
    user_id uuid NOT NULL,
    checked_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.password_checks OWNER TO postgres;

--
-- Name: password_history; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.password_history (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    hash text NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.password_history OWNER TO postgres;

--
-- Name: password_history_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.password_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.password_history_id_seq OWNER TO postgres;

--
-- Name: password_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.password_history_id_seq OWNED BY public.password_history.id;


--
-- Name: power_trains; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.power_trains (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.power_trains OWNER TO postgres;

--
-- Name: reason_codes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.reason_codes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    list text NOT NULL,
    label text NOT NULL,
    needs_text boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 100 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reason_codes_label_check CHECK ((((length(label) >= 1) AND (length(label) <= 80)) AND (POSITION((';'::text) IN (label)) = 0) AND (POSITION((':'::text) IN (label)) = 0))),
    CONSTRAINT reason_codes_list_check CHECK ((list = ANY (ARRAY['decline'::text, 'cancel'::text, 'propose'::text, 'eval_feedback'::text, 'file_remove'::text])))
);


ALTER TABLE public.reason_codes OWNER TO postgres;

--
-- Name: removed_files; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.removed_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    bucket text NOT NULL,
    original_path text NOT NULL,
    held_path text NOT NULL,
    record_id uuid,
    employee_id uuid,
    reason text NOT NULL,
    removed_by uuid,
    removed_at timestamp with time zone DEFAULT now() NOT NULL,
    purge_after timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    purged_at timestamp with time zone,
    purged_by uuid,
    restored_at timestamp with time zone,
    restored_by uuid,
    CONSTRAINT removed_files_bucket_check CHECK ((bucket = ANY (ARRAY['employee-documents'::text, 'employee-photos'::text]))),
    CONSTRAINT removed_files_kind_check CHECK ((kind = ANY (ARRAY['record'::text, 'photo'::text])))
);


ALTER TABLE public.removed_files OWNER TO postgres;

--
-- Name: transfers; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.transfers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    from_building_id uuid,
    to_building_id uuid NOT NULL,
    effective_date date DEFAULT CURRENT_DATE NOT NULL,
    notes text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.transfers OWNER TO postgres;

--
-- Name: user_campuses; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.user_campuses (
    user_id uuid NOT NULL,
    campus_id uuid NOT NULL
);


ALTER TABLE public.user_campuses OWNER TO postgres;

--
-- Name: v_activity; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_activity WITH (security_invoker='true') AS
 SELECT a.id,
    a.changed_at,
    a.user_email,
    a.user_role,
    a.table_name,
    a.action,
    a.note,
    a.row_key,
    a.employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    a.old_row,
    a.new_row
   FROM (public.audit_log a
     LEFT JOIN public.employees e ON ((e.id = a.employee_id)));


ALTER VIEW public.v_activity OWNER TO postgres;

--
-- Name: v_appointments; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_appointments WITH (security_invoker='true') AS
 SELECT a.id,
    a.appt_date,
    a.appt_time,
    a.duration_min,
    a.status,
    a.status_note,
    a.status_changed_at,
    a.notes,
    a.config_ids,
    a.created_at,
    a.updated_at,
    a.employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    e.status AS employee_status,
    a.building_id,
    b.code AS building,
    c.name AS campus,
    b.campus_id,
    a.evaluator_id,
    v.full_name AS evaluator,
    v.user_id AS evaluator_user_id,
    a.requested_by,
    public.user_display_name(a.requested_by) AS requested_by_name,
    a.cert_type_id,
    ct.name AS cert_type,
        CASE
            WHEN (a.status = ANY (ARRAY['completed'::text, 'canceled'::text, 'no_show'::text])) THEN '{}'::text[]
            ELSE public.missing_gates(a.employee_id, a.building_id, 'eval'::text, a.appt_date)
        END AS due_at_visit,
    a.proposed_date,
    a.proposed_time,
    ct.code AS cert_type_code,
    ct.icon AS cert_icon,
    ct.color AS cert_color,
    ( SELECT count(*) AS count
           FROM public.appointment_messages m
          WHERE (m.appointment_id = a.id)) AS message_count
   FROM (((((public.appointments a
     JOIN public.employees e ON ((e.id = a.employee_id)))
     JOIN public.buildings b ON ((b.id = a.building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     JOIN public.evaluators v ON ((v.id = a.evaluator_id)))
     LEFT JOIN public.cert_types ct ON ((ct.id = a.cert_type_id)))
  WHERE ((( SELECT public.app_role() AS app_role) IS NOT NULL) AND (( SELECT public.app_role() AS app_role) <> 'client'::text) AND ((((( SELECT public.perm('calendar'::text) AS perm) >= 1) OR (( SELECT public.perm('schedule'::text) AS perm) >= 1)) AND (a.employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids))) OR (a.evaluator_id IN ( SELECT public.my_evaluator_ids() AS my_evaluator_ids))));


ALTER VIEW public.v_appointments OWNER TO postgres;

--
-- Name: v_equipment; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_equipment WITH (security_invoker='true') AS
 SELECT ec.id AS config_id,
    t.name AS equipment_type,
    b.name AS brand,
    a.name AS attachment,
    p.name AS power_train,
    t.sort_order,
    ec.active
   FROM ((((public.equipment_configs ec
     JOIN public.equipment_types t ON ((t.id = ec.type_id)))
     JOIN public.brands b ON ((b.id = ec.brand_id)))
     JOIN public.attachments a ON ((a.id = ec.attachment_id)))
     JOIN public.power_trains p ON ((p.id = ec.power_train_id)));


ALTER VIEW public.v_equipment OWNER TO postgres;

--
-- Name: v_certifications; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_certifications WITH (security_invoker='true') AS
 SELECT ce.id AS certification_id,
    em.id AS employee_id,
    em.bullhorn_id,
    em.first_name,
    em.last_name,
    em.status AS employee_status,
    hb.code AS home_building,
    hc.name AS home_campus,
    bu.code AS cert_building,
    cc.name AS cert_campus,
    e.equipment_type,
    e.brand,
    e.attachment,
    e.power_train,
    e.sort_order,
    ce.issued_on,
    ce.expires_on,
    (ce.expires_on - CURRENT_DATE) AS days_left,
        CASE
            WHEN ((ce.override_id IS NOT NULL) AND (ce.voided_at IS NOT NULL) AND (ce.void_reason = 'Pending approval'::text)) THEN 'Pending approval'::text
            WHEN (ce.voided_at IS NOT NULL) THEN 'Void'::text
            WHEN (ce.superseded_by IS NOT NULL) THEN 'Superseded'::text
            WHEN (ce.expires_on <= CURRENT_DATE) THEN 'Expired'::text
            WHEN ((ce.expires_on - CURRENT_DATE) <= s.alert_days) THEN 'Expiring'::text
            ELSE 'Active'::text
        END AS status,
    ev.full_name AS evaluator,
    ce.void_reason,
    ce.bullhorn_cert_id,
    ce.bullhorn_synced_at,
    ce.override_id
   FROM (((((((((public.certifications ce
     JOIN public.employees em ON ((em.id = ce.employee_id)))
     JOIN public.buildings hb ON ((hb.id = em.home_building_id)))
     JOIN public.campuses hc ON ((hc.id = hb.campus_id)))
     JOIN public.buildings bu ON ((bu.id = ce.building_id)))
     JOIN public.campuses cc ON ((cc.id = bu.campus_id)))
     JOIN public.v_equipment e ON ((e.config_id = ce.config_id)))
     JOIN public.evals x ON ((x.id = ce.eval_id)))
     JOIN public.evaluators ev ON ((ev.id = x.evaluator_id)))
     CROSS JOIN public.app_settings s);


ALTER VIEW public.v_certifications OWNER TO postgres;

--
-- Name: written_tests; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.written_tests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    test_date date NOT NULL,
    passed boolean,
    score numeric(5,2),
    proctor text,
    file_path text,
    expires_on date,
    notes text,
    source text DEFAULT 'manual'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    doc_type_id uuid NOT NULL,
    cert_type_id uuid NOT NULL,
    building_id uuid NOT NULL,
    config_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    auto_labeled boolean DEFAULT false NOT NULL,
    scan_pending boolean DEFAULT false NOT NULL,
    scan_due_at timestamp with time zone,
    attested_by uuid,
    attested_at timestamp with time zone,
    file_removed_at timestamp with time zone,
    file_removed_reason text,
    CONSTRAINT written_tests_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'import'::text, 'api'::text, 'migration'::text]))),
    CONSTRAINT written_tests_test_date_check CHECK ((test_date <= CURRENT_DATE))
);


ALTER TABLE public.written_tests OWNER TO postgres;

--
-- Name: v_written_test_status; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_written_test_status WITH (security_invoker='true') AS
 SELECT DISTINCT ON (em.id) em.id AS employee_id,
    em.bullhorn_id,
    em.first_name,
    em.last_name,
    wt.id AS written_test_id,
    wt.test_date,
    NULL::date AS expires_on,
    NULL::integer AS days_left,
        CASE
            WHEN (wt.id IS NULL) THEN 'Missing'::text
            ELSE 'On file'::text
        END AS status
   FROM (public.employees em
     LEFT JOIN ( SELECT w.id,
            w.employee_id,
            w.test_date,
            w.passed,
            w.score,
            w.proctor,
            w.file_path,
            w.expires_on,
            w.notes,
            w.source,
            w.created_by,
            w.created_at,
            w.updated_at,
            w.doc_type_id,
            w.cert_type_id,
            w.building_id,
            w.config_ids,
            w.auto_labeled
           FROM (public.written_tests w
             JOIN public.doc_types d ON ((d.id = w.doc_type_id)))
          WHERE (w.passed AND d.gates_eval)) wt ON ((wt.employee_id = em.id)))
  ORDER BY em.id, wt.test_date DESC NULLS LAST;


ALTER VIEW public.v_written_test_status OWNER TO postgres;

--
-- Name: v_attention; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_attention WITH (security_invoker='true') AS
 SELECT v_certifications.employee_id,
    v_certifications.bullhorn_id,
    v_certifications.first_name,
    v_certifications.last_name,
    v_certifications.home_campus AS campus,
    v_certifications.cert_building AS building,
    'Certification'::text AS item,
    ((((v_certifications.equipment_type || ' / '::text) || v_certifications.brand) || ' / '::text) || v_certifications.attachment) AS detail,
    v_certifications.expires_on,
    v_certifications.days_left,
    v_certifications.status
   FROM public.v_certifications
  WHERE ((v_certifications.status = ANY (ARRAY['Expiring'::text, 'Expired'::text])) AND (v_certifications.employee_status = 'active'::text))
UNION ALL
 SELECT w.employee_id,
    w.bullhorn_id,
    w.first_name,
    w.last_name,
    c.name AS campus,
    b.code AS building,
    'Written test'::text AS item,
    'Scan not uploaded'::text AS detail,
    NULL::date AS expires_on,
    NULL::integer AS days_left,
    w.status
   FROM (((public.v_written_test_status w
     JOIN public.employees em ON ((em.id = w.employee_id)))
     JOIN public.buildings b ON ((b.id = em.home_building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
  WHERE ((w.status = 'Missing'::text) AND (em.status = 'active'::text));


ALTER VIEW public.v_attention OWNER TO postgres;

--
-- Name: v_badge_card; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_badge_card AS
SELECT
    NULL::uuid AS employee_id,
    NULL::text AS card_no,
    NULL::text AS employee_name,
    NULL::bigint AS eid,
    NULL::text AS agency,
    NULL::text AS home_building,
    NULL::text AS location,
    NULL::text AS campus,
    NULL::text AS photo_path,
    NULL::date AS issued_on,
    NULL::date AS expires_on,
    NULL::bigint AS line_count,
    NULL::jsonb AS lines,
    NULL::text AS instructor,
    NULL::boolean AS can_print,
    NULL::text AS print_issue;


ALTER VIEW public.v_badge_card OWNER TO postgres;

--
-- Name: v_badge_last_print; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_badge_last_print WITH (security_invoker='true') AS
 SELECT employee_id,
    max(printed_at) AS last_printed,
    count(*) AS times_printed
   FROM public.badges
  GROUP BY employee_id;


ALTER VIEW public.v_badge_last_print OWNER TO postgres;

--
-- Name: v_building_equipment; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_building_equipment WITH (security_invoker='true') AS
 SELECT bu.id AS building_id,
    bu.code AS building,
    c.name AS campus,
    e.config_id,
    e.equipment_type,
    e.brand,
    e.attachment,
    e.power_train,
    (be.active AND e.active AND bu.active) AS available
   FROM (((public.building_equipment be
     JOIN public.buildings bu ON ((bu.id = be.building_id)))
     JOIN public.campuses c ON ((c.id = bu.campus_id)))
     JOIN public.v_equipment e ON ((e.config_id = be.config_id)));


ALTER VIEW public.v_building_equipment OWNER TO postgres;

--
-- Name: v_bullhorn_cert_export; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_bullhorn_cert_export WITH (security_invoker='true') AS
 SELECT c.certification_id,
    c.bullhorn_id AS candidate_id,
    (((((((('Forklift - '::text || c.equipment_type) || ' ('::text) || c.brand) || ', '::text) || c.attachment) || ', '::text) || c.power_train) || ')'::text) AS credential,
    c.issued_on AS date_certified,
    c.expires_on AS expiration_date,
    s.issuing_authority,
    ((c.cert_building || ' - '::text) || c.cert_campus) AS locations,
    c.status,
    c.bullhorn_cert_id,
    c.bullhorn_synced_at
   FROM (public.v_certifications c
     CROSS JOIN public.app_settings s)
  WHERE (c.status = ANY (ARRAY['Active'::text, 'Expiring'::text, 'Void'::text]));


ALTER VIEW public.v_bullhorn_cert_export OWNER TO postgres;

--
-- Name: v_eval_log; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_eval_log WITH (security_invoker='true') AS
 SELECT x.id AS eval_id,
    x.eval_date,
    x.passed,
    x.source,
    x.notes,
    x.created_at,
    e.id AS employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    bu.code AS building,
    ca.name AS campus,
    q.equipment_type,
    q.brand,
    q.attachment,
    q.power_train,
    ev.full_name AS evaluator,
    x.building_id,
    x.config_id,
    x.evaluator_id,
    x.corrected_at,
    x.correction_reason,
    x.replaced_by,
    x.corrects,
    ct.name AS cert_type
   FROM ((((((public.evals x
     JOIN public.employees e ON ((e.id = x.employee_id)))
     JOIN public.buildings bu ON ((bu.id = x.building_id)))
     JOIN public.campuses ca ON ((ca.id = bu.campus_id)))
     JOIN public.v_equipment q ON ((q.config_id = x.config_id)))
     JOIN public.evaluators ev ON ((ev.id = x.evaluator_id)))
     LEFT JOIN public.cert_types ct ON ((ct.id = x.cert_type_id)))
  WHERE public.client_can('report_activity'::text);


ALTER VIEW public.v_eval_log OWNER TO postgres;

--
-- Name: v_overrides; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_overrides WITH (security_invoker='true') AS
 SELECT o.id,
    o.requested_at,
    o.status,
    o.eval_date,
    o.employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    b.code AS building,
    c.name AS campus,
    v.full_name AS evaluator,
    o.missing,
    o.reason,
    public.user_display_name(o.requested_by) AS requested_by_name,
    o.reviewed_at,
    public.user_display_name(o.reviewed_by) AS reviewed_by_name,
    o.review_note,
    o.appointment_id,
    ( SELECT count(*) AS count
           FROM public.certifications ce
          WHERE (ce.override_id = o.id)) AS cert_count,
    ( SELECT string_agg((concat_ws(' · '::text, q.equipment_type, q.brand, q.attachment, q.power_train) ||
                CASE
                    WHEN x.passed THEN ' (pass)'::text
                    ELSE ' (fail)'::text
                END), '; '::text) AS string_agg
           FROM (public.evals x
             JOIN public.v_equipment q ON ((q.config_id = x.config_id)))
          WHERE (x.override_id = o.id)) AS equipment
   FROM ((((public.eval_overrides o
     JOIN public.employees e ON ((e.id = o.employee_id)))
     JOIN public.buildings b ON ((b.id = o.building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     LEFT JOIN public.evaluators v ON ((v.id = o.evaluator_id)))
  WHERE (( SELECT public.is_admin() AS is_admin) OR (o.requested_by = ( SELECT auth.uid() AS uid)));


ALTER VIEW public.v_overrides OWNER TO postgres;

--
-- Name: v_person_status; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_person_status WITH (security_invoker='true') AS
 WITH act AS (
         SELECT v.employee_id,
            min(v.issued_on) AS first_eval,
            min(v.expires_on) AS expires_on,
            count(*) AS lines,
            count(DISTINCT v.cert_building) AS bldgs,
            string_agg(DISTINCT v.cert_building, ', '::text) AS bldg_list
           FROM public.v_certifications v
          WHERE (v.status = ANY (ARRAY['Active'::text, 'Expiring'::text]))
          GROUP BY v.employee_id
        ), xp AS (
         SELECT v.employee_id,
            count(*) AS expired_lines
           FROM public.v_certifications v
          WHERE (v.status = 'Expired'::text)
          GROUP BY v.employee_id
        ), lp AS (
         SELECT bd.employee_id,
            max(bd.printed_at) AS last_printed
           FROM public.badges bd
          GROUP BY bd.employee_id
        ), wt AS (
         SELECT DISTINCT w.employee_id
           FROM (public.written_tests w
             JOIN public.doc_types d ON ((d.id = w.doc_type_id)))
          WHERE (w.passed AND d.gates_eval)
        )
 SELECT e.id AS employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    e.status AS employee_status,
    e.status_date,
    b.code AS building,
    c.name AS campus,
    (e.photo_path IS NOT NULL) AS has_photo,
    (wt.employee_id IS NOT NULL) AS has_test,
    a.first_eval,
    a.expires_on,
    (a.expires_on - CURRENT_DATE) AS days_left,
    COALESCE(a.lines, (0)::bigint) AS active_lines,
    COALESCE(a.bldgs, (0)::bigint) AS cert_buildings,
    a.bldg_list,
    COALESCE(xp.expired_lines, (0)::bigint) AS expired_lines,
        CASE
            WHEN (COALESCE(a.lines, (0)::bigint) = 0) THEN 'No active certs'::text
            WHEN ((a.expires_on - CURRENT_DATE) <= s.alert_days) THEN 'Recert due'::text
            ELSE 'Current'::text
        END AS cert_status,
    lp.last_printed
   FROM (((((((public.employees e
     JOIN public.buildings b ON ((b.id = e.home_building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     CROSS JOIN public.app_settings s)
     LEFT JOIN act a ON ((a.employee_id = e.id)))
     LEFT JOIN xp ON ((xp.employee_id = e.id)))
     LEFT JOIN lp ON ((lp.employee_id = e.id)))
     LEFT JOIN wt ON ((wt.employee_id = e.id)));


ALTER VIEW public.v_person_status OWNER TO postgres;

--
-- Name: v_records; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_records WITH (security_invoker='true') AS
 SELECT w.id,
    w.employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    e.status AS employee_status,
    w.test_date AS record_date,
    w.passed,
    w.score,
    w.proctor,
    w.file_path,
    w.notes,
    w.auto_labeled,
    w.config_ids,
    w.doc_type_id,
    d.name AS doc_type,
    d.is_test,
    d.gates_eval,
    d.gates_schedule,
    w.cert_type_id,
    ct.name AS cert_type,
    w.building_id,
    b.code AS building,
    c.name AS campus,
    cl.name AS client,
    w.created_at,
    w.updated_at,
    w.scan_pending,
    w.scan_due_at,
        CASE
            WHEN (w.scan_pending AND (w.scan_due_at < now())) THEN 'Overdue'::text
            WHEN w.scan_pending THEN 'Missing'::text
            ELSE NULL::text
        END AS scan_status,
    w.file_removed_at,
    w.file_removed_reason
   FROM ((((((public.written_tests w
     JOIN public.employees e ON ((e.id = w.employee_id)))
     JOIN public.doc_types d ON ((d.id = w.doc_type_id)))
     JOIN public.cert_types ct ON ((ct.id = w.cert_type_id)))
     JOIN public.buildings b ON ((b.id = w.building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     LEFT JOIN public.clients cl ON ((cl.id = c.client_id)));


ALTER VIEW public.v_records OWNER TO postgres;

--
-- Name: v_removed_files; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.v_removed_files WITH (security_invoker='true') AS
 SELECT r.id,
    r.kind,
    r.bucket,
    r.original_path,
    r.held_path,
    r.record_id,
    r.employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    r.reason,
    r.removed_at,
    COALESCE(u.full_name, u.email) AS removed_by_name,
    r.purge_after,
    r.purged_at,
    r.restored_at,
        CASE
            WHEN (r.restored_at IS NOT NULL) THEN 'Restored'::text
            WHEN (r.purged_at IS NOT NULL) THEN 'Purged'::text
            WHEN (r.purge_after <= now()) THEN 'Due for purge'::text
            ELSE 'Held'::text
        END AS status,
    ( SELECT d.name
           FROM (public.written_tests w
             JOIN public.doc_types d ON ((d.id = w.doc_type_id)))
          WHERE (w.id = r.record_id)) AS record_type,
    ( SELECT w.test_date
           FROM public.written_tests w
          WHERE (w.id = r.record_id)) AS record_date
   FROM ((public.removed_files r
     LEFT JOIN public.employees e ON ((e.id = r.employee_id)))
     LEFT JOIN public.app_users u ON ((u.id = r.removed_by)))
  WHERE ( SELECT public.is_admin() AS is_admin);


ALTER VIEW public.v_removed_files OWNER TO postgres;

--
-- Name: audit_log id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_log ALTER COLUMN id SET DEFAULT nextval('public.audit_log_id_seq'::regclass);


--
-- Name: password_history id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.password_history ALTER COLUMN id SET DEFAULT nextval('public.password_history_id_seq'::regclass);


--
-- Name: agencies agencies_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.agencies
    ADD CONSTRAINT agencies_name_key UNIQUE (name);


--
-- Name: agencies agencies_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.agencies
    ADD CONSTRAINT agencies_pkey PRIMARY KEY (id);


--
-- Name: app_settings app_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);


--
-- Name: app_users app_users_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_pkey PRIMARY KEY (id);


--
-- Name: appointment_messages appointment_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointment_messages
    ADD CONSTRAINT appointment_messages_pkey PRIMARY KEY (id);


--
-- Name: appointments appointments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_pkey PRIMARY KEY (id);


--
-- Name: attachments attachments_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_name_key UNIQUE (name);


--
-- Name: attachments attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: badges badges_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.badges
    ADD CONSTRAINT badges_pkey PRIMARY KEY (id);


--
-- Name: brands brands_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_name_key UNIQUE (name);


--
-- Name: brands brands_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_pkey PRIMARY KEY (id);


--
-- Name: building_equipment building_equipment_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.building_equipment
    ADD CONSTRAINT building_equipment_pkey PRIMARY KEY (building_id, config_id);


--
-- Name: buildings buildings_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.buildings
    ADD CONSTRAINT buildings_code_key UNIQUE (code);


--
-- Name: buildings buildings_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.buildings
    ADD CONSTRAINT buildings_pkey PRIMARY KEY (id);


--
-- Name: campuses campuses_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.campuses
    ADD CONSTRAINT campuses_name_key UNIQUE (name);


--
-- Name: campuses campuses_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.campuses
    ADD CONSTRAINT campuses_pkey PRIMARY KEY (id);


--
-- Name: cert_types cert_types_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.cert_types
    ADD CONSTRAINT cert_types_code_key UNIQUE (code);


--
-- Name: cert_types cert_types_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.cert_types
    ADD CONSTRAINT cert_types_name_key UNIQUE (name);


--
-- Name: cert_types cert_types_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.cert_types
    ADD CONSTRAINT cert_types_pkey PRIMARY KEY (id);


--
-- Name: certifications certifications_eval_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_eval_id_key UNIQUE (eval_id);


--
-- Name: certifications certifications_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_pkey PRIMARY KEY (id);


--
-- Name: clients clients_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_name_key UNIQUE (name);


--
-- Name: clients clients_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_pkey PRIMARY KEY (id);


--
-- Name: doc_gate_rules doc_gate_rules_doc_type_id_building_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_gate_rules
    ADD CONSTRAINT doc_gate_rules_doc_type_id_building_id_key UNIQUE (doc_type_id, building_id);


--
-- Name: doc_gate_rules doc_gate_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_gate_rules
    ADD CONSTRAINT doc_gate_rules_pkey PRIMARY KEY (id);


--
-- Name: doc_types doc_types_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_types
    ADD CONSTRAINT doc_types_code_key UNIQUE (code);


--
-- Name: doc_types doc_types_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_types
    ADD CONSTRAINT doc_types_name_key UNIQUE (name);


--
-- Name: doc_types doc_types_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_types
    ADD CONSTRAINT doc_types_pkey PRIMARY KEY (id);


--
-- Name: employees employees_bullhorn_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_bullhorn_id_key UNIQUE (bullhorn_id);


--
-- Name: employees employees_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);


--
-- Name: equipment_configs equipment_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_configs
    ADD CONSTRAINT equipment_configs_pkey PRIMARY KEY (id);


--
-- Name: equipment_configs equipment_configs_type_id_brand_id_attachment_id_power_trai_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_configs
    ADD CONSTRAINT equipment_configs_type_id_brand_id_attachment_id_power_trai_key UNIQUE (type_id, brand_id, attachment_id, power_train_id);


--
-- Name: equipment_types equipment_types_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_types
    ADD CONSTRAINT equipment_types_name_key UNIQUE (name);


--
-- Name: equipment_types equipment_types_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_types
    ADD CONSTRAINT equipment_types_pkey PRIMARY KEY (id);


--
-- Name: eval_overrides eval_overrides_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.eval_overrides
    ADD CONSTRAINT eval_overrides_pkey PRIMARY KEY (id);


--
-- Name: evals evals_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_pkey PRIMARY KEY (id);


--
-- Name: evaluators evaluators_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evaluators
    ADD CONSTRAINT evaluators_pkey PRIMARY KEY (id);


--
-- Name: kudos kudos_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.kudos
    ADD CONSTRAINT kudos_pkey PRIMARY KEY (id);


--
-- Name: kudos kudos_target_type_target_id_user_id_emoji_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.kudos
    ADD CONSTRAINT kudos_target_type_target_id_user_id_emoji_key UNIQUE (target_type, target_id, user_id, emoji);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: password_history password_history_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.password_history
    ADD CONSTRAINT password_history_pkey PRIMARY KEY (id);


--
-- Name: power_trains power_trains_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.power_trains
    ADD CONSTRAINT power_trains_name_key UNIQUE (name);


--
-- Name: power_trains power_trains_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.power_trains
    ADD CONSTRAINT power_trains_pkey PRIMARY KEY (id);


--
-- Name: reason_codes reason_codes_list_label_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.reason_codes
    ADD CONSTRAINT reason_codes_list_label_key UNIQUE (list, label);


--
-- Name: reason_codes reason_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.reason_codes
    ADD CONSTRAINT reason_codes_pkey PRIMARY KEY (id);


--
-- Name: removed_files removed_files_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.removed_files
    ADD CONSTRAINT removed_files_pkey PRIMARY KEY (id);


--
-- Name: transfers transfers_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transfers
    ADD CONSTRAINT transfers_pkey PRIMARY KEY (id);


--
-- Name: user_campuses user_campuses_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_campuses
    ADD CONSTRAINT user_campuses_pkey PRIMARY KEY (user_id, campus_id);


--
-- Name: written_tests written_tests_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.written_tests
    ADD CONSTRAINT written_tests_pkey PRIMARY KEY (id);


--
-- Name: appointments_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX appointments_date_idx ON public.appointments USING btree (appt_date);


--
-- Name: appointments_emp_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX appointments_emp_idx ON public.appointments USING btree (employee_id);


--
-- Name: appointments_eval_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX appointments_eval_idx ON public.appointments USING btree (evaluator_id, appt_date);


--
-- Name: appt_messages_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX appt_messages_idx ON public.appointment_messages USING btree (appointment_id, created_at);


--
-- Name: audit_log_emp_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX audit_log_emp_idx ON public.audit_log USING btree (employee_id);


--
-- Name: audit_log_user_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX audit_log_user_idx ON public.audit_log USING btree (changed_by);


--
-- Name: audit_log_when_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX audit_log_when_idx ON public.audit_log USING btree (changed_at DESC);


--
-- Name: badges_employee_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX badges_employee_id_idx ON public.badges USING btree (employee_id);


--
-- Name: buildings_campus_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX buildings_campus_id_idx ON public.buildings USING btree (campus_id);


--
-- Name: certifications_employee_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX certifications_employee_id_idx ON public.certifications USING btree (employee_id);


--
-- Name: certifications_expires_on_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX certifications_expires_on_idx ON public.certifications USING btree (expires_on) WHERE ((voided_at IS NULL) AND (superseded_by IS NULL));


--
-- Name: employees_home_building_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX employees_home_building_id_idx ON public.employees USING btree (home_building_id);


--
-- Name: employees_last_name_first_name_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX employees_last_name_first_name_idx ON public.employees USING btree (last_name, first_name);


--
-- Name: evals_employee_id_eval_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX evals_employee_id_eval_date_idx ON public.evals USING btree (employee_id, eval_date DESC);


--
-- Name: evaluators_user_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX evaluators_user_idx ON public.evaluators USING btree (user_id) WHERE (user_id IS NOT NULL);


--
-- Name: kudos_target_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX kudos_target_idx ON public.kudos USING btree (target_type, target_id);


--
-- Name: notifications_actor_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notifications_actor_idx ON public.notifications USING btree (actor_id, created_at DESC);


--
-- Name: notifications_unread_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notifications_unread_idx ON public.notifications USING btree (user_id) WHERE (read_at IS NULL);


--
-- Name: notifications_user_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notifications_user_idx ON public.notifications USING btree (user_id, created_at DESC);


--
-- Name: password_history_user_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX password_history_user_idx ON public.password_history USING btree (user_id, changed_at DESC);


--
-- Name: removed_files_open_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX removed_files_open_idx ON public.removed_files USING btree (purge_after) WHERE ((purged_at IS NULL) AND (restored_at IS NULL));


--
-- Name: transfers_employee_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX transfers_employee_id_idx ON public.transfers USING btree (employee_id);


--
-- Name: written_tests_employee_id_test_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX written_tests_employee_id_test_date_idx ON public.written_tests USING btree (employee_id, test_date DESC);


--
-- Name: written_tests_type_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX written_tests_type_idx ON public.written_tests USING btree (doc_type_id);


--
-- Name: v_badge_card _RETURN; Type: RULE; Schema: public; Owner: postgres
--

CREATE OR REPLACE VIEW public.v_badge_card WITH (security_invoker='true') AS
 WITH lines AS (
         SELECT c.certification_id,
            c.employee_id,
            c.bullhorn_id,
            c.first_name,
            c.last_name,
            c.employee_status,
            c.home_building,
            c.home_campus,
            c.cert_building,
            c.cert_campus,
            c.equipment_type,
            c.brand,
            c.attachment,
            c.power_train,
            c.sort_order,
            c.issued_on,
            c.expires_on,
            c.days_left,
            c.status,
            c.evaluator,
            c.void_reason,
            c.bullhorn_cert_id,
            c.bullhorn_synced_at,
            row_number() OVER (PARTITION BY c.employee_id ORDER BY c.sort_order, c.equipment_type, c.brand, c.issued_on) AS line_no
           FROM public.v_certifications c
          WHERE (c.status = ANY (ARRAY['Active'::text, 'Expiring'::text]))
        )
 SELECT em.id AS employee_id,
    ('FL-'::text || em.bullhorn_id) AS card_no,
    ((em.first_name || ' '::text) || em.last_name) AS employee_name,
    em.bullhorn_id AS eid,
    ag.name AS agency,
    hb.code AS home_building,
    ((((((hb.street || ', '::text) || hb.city) || ', '::text) || hb.state) || ' '::text) || hb.zip) AS location,
    hc.name AS campus,
    em.photo_path,
    min(l.issued_on) AS issued_on,
    min(l.expires_on) AS expires_on,
    count(l.*) AS line_count,
    COALESCE(jsonb_agg(jsonb_build_object('line', l.line_no, 'type', l.equipment_type, 'brand', l.brand, 'attachment', l.attachment, 'power', l.power_train, 'eval_date', l.issued_on, 'building', l.cert_building, 'evaluator', l.evaluator) ORDER BY l.line_no) FILTER (WHERE (l.line_no <= s.max_card_lines)), '[]'::jsonb) AS lines,
    (array_agg(l.evaluator ORDER BY l.issued_on DESC))[1] AS instructor,
    ((em.status = 'active'::text) AND (em.photo_path IS NOT NULL) AND (count(l.*) > 0)) AS can_print,
        CASE
            WHEN (em.status <> 'active'::text) THEN 'Employee is not active'::text
            WHEN (count(l.*) = 0) THEN 'No active certifications'::text
            WHEN (em.photo_path IS NULL) THEN 'Photo missing'::text
            WHEN (count(l.*) > s.max_card_lines) THEN 'More lines than fit on the card'::text
            ELSE NULL::text
        END AS print_issue
   FROM (((((public.employees em
     JOIN public.agencies ag ON ((ag.id = em.agency_id)))
     JOIN public.buildings hb ON ((hb.id = em.home_building_id)))
     JOIN public.campuses hc ON ((hc.id = hb.campus_id)))
     CROSS JOIN public.app_settings s)
     LEFT JOIN lines l ON ((l.employee_id = em.id)))
  GROUP BY em.id, ag.name, hb.code, hb.street, hb.city, hb.state, hb.zip, hc.name, s.max_card_lines;


--
-- Name: appointments appt_notes; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER appt_notes BEFORE INSERT OR UPDATE OF notes ON public.appointments FOR EACH ROW EXECUTE FUNCTION public.tg_appt_notes();


--
-- Name: appointments appt_notify; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER appt_notify AFTER INSERT OR UPDATE ON public.appointments FOR EACH ROW EXECUTE FUNCTION public.tg_appt_notify();


--
-- Name: agencies audit_agencies; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_agencies AFTER INSERT OR DELETE OR UPDATE ON public.agencies FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: app_settings audit_app_settings; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_app_settings AFTER INSERT OR DELETE OR UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: app_users audit_app_users; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_app_users AFTER INSERT OR DELETE OR UPDATE ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: appointment_messages audit_appointment_messages; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_appointment_messages AFTER INSERT OR DELETE OR UPDATE ON public.appointment_messages FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: appointments audit_appointments; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_appointments AFTER INSERT OR DELETE OR UPDATE ON public.appointments FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: attachments audit_attachments; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_attachments AFTER INSERT OR DELETE OR UPDATE ON public.attachments FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: badges audit_badges; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_badges AFTER INSERT OR DELETE OR UPDATE ON public.badges FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: brands audit_brands; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_brands AFTER INSERT OR DELETE OR UPDATE ON public.brands FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: building_equipment audit_building_equipment; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_building_equipment AFTER INSERT OR DELETE OR UPDATE ON public.building_equipment FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: buildings audit_buildings; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_buildings AFTER INSERT OR DELETE OR UPDATE ON public.buildings FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: campuses audit_campuses; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_campuses AFTER INSERT OR DELETE OR UPDATE ON public.campuses FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: cert_types audit_cert_types; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_cert_types AFTER INSERT OR DELETE OR UPDATE ON public.cert_types FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: certifications audit_certifications; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_certifications AFTER INSERT OR DELETE OR UPDATE ON public.certifications FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: clients audit_clients; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_clients AFTER INSERT OR DELETE OR UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: doc_gate_rules audit_doc_gate_rules; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_doc_gate_rules AFTER INSERT OR DELETE OR UPDATE ON public.doc_gate_rules FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: doc_types audit_doc_types; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_doc_types AFTER INSERT OR DELETE OR UPDATE ON public.doc_types FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: employees audit_employees; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_employees AFTER INSERT OR DELETE OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: equipment_configs audit_equipment_configs; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_equipment_configs AFTER INSERT OR DELETE OR UPDATE ON public.equipment_configs FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: equipment_types audit_equipment_types; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_equipment_types AFTER INSERT OR DELETE OR UPDATE ON public.equipment_types FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: eval_overrides audit_eval_overrides; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_eval_overrides AFTER INSERT OR DELETE OR UPDATE ON public.eval_overrides FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: evals audit_evals; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_evals AFTER INSERT OR DELETE OR UPDATE ON public.evals FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: evaluators audit_evaluators; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_evaluators AFTER INSERT OR DELETE OR UPDATE ON public.evaluators FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: audit_log audit_locked; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_locked BEFORE DELETE OR UPDATE ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.tg_audit_locked();


--
-- Name: audit_log audit_no_truncate; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON public.audit_log FOR EACH STATEMENT EXECUTE FUNCTION public.tg_audit_locked();


--
-- Name: power_trains audit_power_trains; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_power_trains AFTER INSERT OR DELETE OR UPDATE ON public.power_trains FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: reason_codes audit_reason_codes; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_reason_codes AFTER INSERT OR DELETE OR UPDATE ON public.reason_codes FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: removed_files audit_removed_files; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_removed_files AFTER INSERT OR DELETE OR UPDATE ON public.removed_files FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: transfers audit_transfers; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_transfers AFTER INSERT OR DELETE OR UPDATE ON public.transfers FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: user_campuses audit_user_campuses; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_user_campuses AFTER INSERT OR DELETE OR UPDATE ON public.user_campuses FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: written_tests audit_written_tests; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER audit_written_tests AFTER INSERT OR DELETE OR UPDATE ON public.written_tests FOR EACH ROW EXECUTE FUNCTION public.tg_audit();


--
-- Name: campuses campus_client; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER campus_client BEFORE INSERT OR UPDATE ON public.campuses FOR EACH ROW EXECUTE FUNCTION public.tg_campus_client();


--
-- Name: user_campuses client_campus_check; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER client_campus_check BEFORE INSERT OR UPDATE ON public.user_campuses FOR EACH ROW EXECUTE FUNCTION public.tg_client_campus_check();


--
-- Name: app_users client_user_check; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER client_user_check BEFORE INSERT OR UPDATE OF role, client_id ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.tg_client_user_check();


--
-- Name: employees eid_locked; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER eid_locked BEFORE UPDATE OF bullhorn_id ON public.employees FOR EACH ROW EXECUTE FUNCTION public.tg_eid_locked();


--
-- Name: employees employee_status_date; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER employee_status_date BEFORE UPDATE OF status ON public.employees FOR EACH ROW EXECUTE FUNCTION public.tg_employee_status();


--
-- Name: employees employee_terminated; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER employee_terminated AFTER UPDATE OF status ON public.employees FOR EACH ROW EXECUTE FUNCTION public.tg_employee_terminated();


--
-- Name: evals eval_feedback; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER eval_feedback BEFORE INSERT ON public.evals FOR EACH ROW EXECUTE FUNCTION public.tg_eval_feedback();


--
-- Name: evals eval_issue_cert; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER eval_issue_cert AFTER INSERT ON public.evals FOR EACH ROW EXECUTE FUNCTION public.tg_eval_issue_cert();


--
-- Name: evals eval_keep_cert_type; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER eval_keep_cert_type BEFORE INSERT ON public.evals FOR EACH ROW EXECUTE FUNCTION public.tg_eval_keep_cert_type();


--
-- Name: evals eval_lock; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER eval_lock BEFORE UPDATE ON public.evals FOR EACH ROW EXECUTE FUNCTION public.tg_eval_lock();


--
-- Name: evals eval_validate; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER eval_validate BEFORE INSERT ON public.evals FOR EACH ROW EXECUTE FUNCTION public.tg_eval_validate();


--
-- Name: written_tests record_defaults; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER record_defaults BEFORE INSERT OR UPDATE ON public.written_tests FOR EACH ROW EXECUTE FUNCTION public.tg_record_defaults();


--
-- Name: written_tests scan_uploaded; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER scan_uploaded BEFORE UPDATE ON public.written_tests FOR EACH ROW EXECUTE FUNCTION public.tg_scan_uploaded();


--
-- Name: app_settings touch_app_settings; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_app_settings BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: app_users touch_app_users; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_app_users BEFORE UPDATE ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: attachments touch_attachments; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_attachments BEFORE UPDATE ON public.attachments FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: brands touch_brands; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_brands BEFORE UPDATE ON public.brands FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: buildings touch_buildings; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_buildings BEFORE UPDATE ON public.buildings FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: campuses touch_campuses; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_campuses BEFORE UPDATE ON public.campuses FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: certifications touch_certifications; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_certifications BEFORE UPDATE ON public.certifications FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: employees touch_employees; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_employees BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: equipment_configs touch_equipment_configs; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_equipment_configs BEFORE UPDATE ON public.equipment_configs FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: equipment_types touch_equipment_types; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_equipment_types BEFORE UPDATE ON public.equipment_types FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: evals touch_evals; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_evals BEFORE UPDATE ON public.evals FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: evaluators touch_evaluators; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_evaluators BEFORE UPDATE ON public.evaluators FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: power_trains touch_power_trains; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_power_trains BEFORE UPDATE ON public.power_trains FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: written_tests touch_written_tests; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch_written_tests BEFORE UPDATE ON public.written_tests FOR EACH ROW EXECUTE FUNCTION public.tg_touch();


--
-- Name: transfers transfer_after; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER transfer_after AFTER INSERT ON public.transfers FOR EACH ROW EXECUTE FUNCTION public.tg_transfer_after();


--
-- Name: transfers transfer_before; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER transfer_before BEFORE INSERT ON public.transfers FOR EACH ROW EXECUTE FUNCTION public.tg_transfer_before();


--
-- Name: app_users app_users_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id);


--
-- Name: app_users app_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: appointment_messages appointment_messages_appointment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointment_messages
    ADD CONSTRAINT appointment_messages_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES public.appointments(id) ON DELETE CASCADE;


--
-- Name: appointment_messages appointment_messages_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointment_messages
    ADD CONSTRAINT appointment_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id);


--
-- Name: appointments appointments_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id);


--
-- Name: appointments appointments_cert_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_cert_type_id_fkey FOREIGN KEY (cert_type_id) REFERENCES public.cert_types(id);


--
-- Name: appointments appointments_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: appointments appointments_evaluator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_evaluator_id_fkey FOREIGN KEY (evaluator_id) REFERENCES public.evaluators(id);


--
-- Name: badges badges_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.badges
    ADD CONSTRAINT badges_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: building_equipment building_equipment_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.building_equipment
    ADD CONSTRAINT building_equipment_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id);


--
-- Name: building_equipment building_equipment_config_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.building_equipment
    ADD CONSTRAINT building_equipment_config_id_fkey FOREIGN KEY (config_id) REFERENCES public.equipment_configs(id);


--
-- Name: buildings buildings_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.buildings
    ADD CONSTRAINT buildings_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.campuses(id);


--
-- Name: campuses campuses_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.campuses
    ADD CONSTRAINT campuses_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id);


--
-- Name: certifications certifications_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id);


--
-- Name: certifications certifications_config_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_config_id_fkey FOREIGN KEY (config_id) REFERENCES public.equipment_configs(id);


--
-- Name: certifications certifications_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: certifications certifications_eval_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_eval_id_fkey FOREIGN KEY (eval_id) REFERENCES public.evals(id) ON DELETE CASCADE;


--
-- Name: certifications certifications_override_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_override_id_fkey FOREIGN KEY (override_id) REFERENCES public.eval_overrides(id);


--
-- Name: certifications certifications_superseded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_superseded_by_fkey FOREIGN KEY (superseded_by) REFERENCES public.certifications(id);


--
-- Name: certifications certifications_voided_by_eval_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.certifications
    ADD CONSTRAINT certifications_voided_by_eval_fkey FOREIGN KEY (voided_by_eval) REFERENCES public.evals(id);


--
-- Name: doc_gate_rules doc_gate_rules_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_gate_rules
    ADD CONSTRAINT doc_gate_rules_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id) ON DELETE CASCADE;


--
-- Name: doc_gate_rules doc_gate_rules_doc_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_gate_rules
    ADD CONSTRAINT doc_gate_rules_doc_type_id_fkey FOREIGN KEY (doc_type_id) REFERENCES public.doc_types(id) ON DELETE CASCADE;


--
-- Name: doc_types doc_types_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_types
    ADD CONSTRAINT doc_types_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id);


--
-- Name: employees employees_agency_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_agency_id_fkey FOREIGN KEY (agency_id) REFERENCES public.agencies(id);


--
-- Name: employees employees_home_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_home_building_id_fkey FOREIGN KEY (home_building_id) REFERENCES public.buildings(id);


--
-- Name: equipment_configs equipment_configs_attachment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_configs
    ADD CONSTRAINT equipment_configs_attachment_id_fkey FOREIGN KEY (attachment_id) REFERENCES public.attachments(id);


--
-- Name: equipment_configs equipment_configs_brand_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_configs
    ADD CONSTRAINT equipment_configs_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id);


--
-- Name: equipment_configs equipment_configs_power_train_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_configs
    ADD CONSTRAINT equipment_configs_power_train_id_fkey FOREIGN KEY (power_train_id) REFERENCES public.power_trains(id);


--
-- Name: equipment_configs equipment_configs_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.equipment_configs
    ADD CONSTRAINT equipment_configs_type_id_fkey FOREIGN KEY (type_id) REFERENCES public.equipment_types(id);


--
-- Name: eval_overrides eval_overrides_appointment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.eval_overrides
    ADD CONSTRAINT eval_overrides_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES public.appointments(id) ON DELETE SET NULL;


--
-- Name: eval_overrides eval_overrides_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.eval_overrides
    ADD CONSTRAINT eval_overrides_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id);


--
-- Name: eval_overrides eval_overrides_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.eval_overrides
    ADD CONSTRAINT eval_overrides_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: eval_overrides eval_overrides_evaluator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.eval_overrides
    ADD CONSTRAINT eval_overrides_evaluator_id_fkey FOREIGN KEY (evaluator_id) REFERENCES public.evaluators(id);


--
-- Name: eval_overrides eval_overrides_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.eval_overrides
    ADD CONSTRAINT eval_overrides_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.app_users(id);


--
-- Name: eval_overrides eval_overrides_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.eval_overrides
    ADD CONSTRAINT eval_overrides_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.app_users(id);


--
-- Name: evals evals_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id);


--
-- Name: evals evals_cert_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_cert_type_id_fkey FOREIGN KEY (cert_type_id) REFERENCES public.cert_types(id);


--
-- Name: evals evals_config_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_config_id_fkey FOREIGN KEY (config_id) REFERENCES public.equipment_configs(id);


--
-- Name: evals evals_corrects_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_corrects_fkey FOREIGN KEY (corrects) REFERENCES public.evals(id);


--
-- Name: evals evals_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: evals evals_evaluator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_evaluator_id_fkey FOREIGN KEY (evaluator_id) REFERENCES public.evaluators(id);


--
-- Name: evals evals_override_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_override_id_fkey FOREIGN KEY (override_id) REFERENCES public.eval_overrides(id);


--
-- Name: evals evals_replaced_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_replaced_by_fkey FOREIGN KEY (replaced_by) REFERENCES public.evals(id);


--
-- Name: evals evals_written_test_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evals
    ADD CONSTRAINT evals_written_test_id_fkey FOREIGN KEY (written_test_id) REFERENCES public.written_tests(id);


--
-- Name: evaluators evaluators_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evaluators
    ADD CONSTRAINT evaluators_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.campuses(id);


--
-- Name: kudos kudos_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.kudos
    ADD CONSTRAINT kudos_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_appointment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES public.appointments(id) ON DELETE SET NULL;


--
-- Name: notifications notifications_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: removed_files removed_files_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.removed_files
    ADD CONSTRAINT removed_files_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;


--
-- Name: removed_files removed_files_purged_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.removed_files
    ADD CONSTRAINT removed_files_purged_by_fkey FOREIGN KEY (purged_by) REFERENCES public.app_users(id);


--
-- Name: removed_files removed_files_removed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.removed_files
    ADD CONSTRAINT removed_files_removed_by_fkey FOREIGN KEY (removed_by) REFERENCES public.app_users(id);


--
-- Name: removed_files removed_files_restored_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.removed_files
    ADD CONSTRAINT removed_files_restored_by_fkey FOREIGN KEY (restored_by) REFERENCES public.app_users(id);


--
-- Name: transfers transfers_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transfers
    ADD CONSTRAINT transfers_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: transfers transfers_from_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transfers
    ADD CONSTRAINT transfers_from_building_id_fkey FOREIGN KEY (from_building_id) REFERENCES public.buildings(id);


--
-- Name: transfers transfers_to_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transfers
    ADD CONSTRAINT transfers_to_building_id_fkey FOREIGN KEY (to_building_id) REFERENCES public.buildings(id);


--
-- Name: user_campuses user_campuses_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_campuses
    ADD CONSTRAINT user_campuses_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.campuses(id);


--
-- Name: user_campuses user_campuses_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_campuses
    ADD CONSTRAINT user_campuses_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: written_tests written_tests_attested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.written_tests
    ADD CONSTRAINT written_tests_attested_by_fkey FOREIGN KEY (attested_by) REFERENCES public.app_users(id);


--
-- Name: written_tests written_tests_building_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.written_tests
    ADD CONSTRAINT written_tests_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id);


--
-- Name: written_tests written_tests_cert_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.written_tests
    ADD CONSTRAINT written_tests_cert_type_id_fkey FOREIGN KEY (cert_type_id) REFERENCES public.cert_types(id);


--
-- Name: written_tests written_tests_doc_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.written_tests
    ADD CONSTRAINT written_tests_doc_type_id_fkey FOREIGN KEY (doc_type_id) REFERENCES public.doc_types(id);


--
-- Name: written_tests written_tests_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.written_tests
    ADD CONSTRAINT written_tests_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: agencies; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.agencies ENABLE ROW LEVEL SECURITY;

--
-- Name: agencies agencies admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "agencies admin" ON public.agencies TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: agencies agencies read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "agencies read" ON public.agencies FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: app_settings; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: app_settings app_settings admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "app_settings admin" ON public.app_settings TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: app_settings app_settings read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "app_settings read" ON public.app_settings FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: app_users; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

--
-- Name: app_users app_users admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "app_users admin" ON public.app_users TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: app_users app_users self; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "app_users self" ON public.app_users FOR SELECT TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin)));


--
-- Name: appointment_messages; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.appointment_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: appointments; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

--
-- Name: appointments appointments read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "appointments read" ON public.appointments FOR SELECT TO authenticated USING (((( SELECT public.app_role() AS app_role) IS DISTINCT FROM 'client'::text) AND ((( SELECT public.perm('calendar'::text) AS perm) >= 1) OR (( SELECT public.perm('schedule'::text) AS perm) >= 1) OR (evaluator_id IN ( SELECT public.my_evaluator_ids() AS my_evaluator_ids))) AND ((employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids)) OR (evaluator_id IN ( SELECT public.my_evaluator_ids() AS my_evaluator_ids)))));


--
-- Name: appointment_messages appt messages read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "appt messages read" ON public.appointment_messages FOR SELECT TO authenticated USING ((appointment_id IN ( SELECT a.id
   FROM public.appointments a)));


--
-- Name: attachments; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

--
-- Name: attachments attachments admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "attachments admin" ON public.attachments TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: attachments attachments read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "attachments read" ON public.attachments FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: audit_log audit read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "audit read" ON public.audit_log FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: audit_log; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

--
-- Name: badges; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;

--
-- Name: badges badges read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "badges read" ON public.badges FOR SELECT TO authenticated USING ((employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids)));


--
-- Name: brands; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;

--
-- Name: brands brands admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "brands admin" ON public.brands TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: brands brands read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "brands read" ON public.brands FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: building_equipment; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.building_equipment ENABLE ROW LEVEL SECURITY;

--
-- Name: building_equipment building_equipment admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "building_equipment admin" ON public.building_equipment TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: building_equipment building_equipment read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "building_equipment read" ON public.building_equipment FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: buildings; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.buildings ENABLE ROW LEVEL SECURITY;

--
-- Name: buildings buildings admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "buildings admin" ON public.buildings TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: buildings buildings read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "buildings read" ON public.buildings FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: campuses; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.campuses ENABLE ROW LEVEL SECURITY;

--
-- Name: campuses campuses admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "campuses admin" ON public.campuses TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: campuses campuses read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "campuses read" ON public.campuses FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: cert_types; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.cert_types ENABLE ROW LEVEL SECURITY;

--
-- Name: cert_types cert_types admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "cert_types admin" ON public.cert_types TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: cert_types cert_types read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "cert_types read" ON public.cert_types FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: certifications; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.certifications ENABLE ROW LEVEL SECURITY;

--
-- Name: certifications certifications admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "certifications admin" ON public.certifications FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: certifications certifications read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "certifications read" ON public.certifications FOR SELECT TO authenticated USING ((employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids)));


--
-- Name: clients; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

--
-- Name: clients clients admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "clients admin" ON public.clients TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: clients clients read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "clients read" ON public.clients FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: doc_gate_rules; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.doc_gate_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: doc_types; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.doc_types ENABLE ROW LEVEL SECURITY;

--
-- Name: doc_types doc_types admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "doc_types admin" ON public.doc_types TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: doc_types doc_types read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "doc_types read" ON public.doc_types FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: employees; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

--
-- Name: employees employees insert; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "employees insert" ON public.employees FOR INSERT TO authenticated WITH CHECK ((((public.perm('employees'::text) = 2) OR (public.perm('import'::text) >= 1) OR (public.perm('add_employee'::text) >= 1)) AND public.can_see_building(home_building_id)));


--
-- Name: employees employees read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "employees read" ON public.employees FOR SELECT TO authenticated USING ((home_building_id IN ( SELECT public.my_building_ids() AS my_building_ids)));


--
-- Name: employees employees update; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "employees update" ON public.employees FOR UPDATE TO authenticated USING (((public.perm('employees'::text) = 2) AND public.can_see_building(home_building_id))) WITH CHECK (((public.perm('employees'::text) = 2) AND public.can_see_building(home_building_id)));


--
-- Name: equipment_configs; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.equipment_configs ENABLE ROW LEVEL SECURITY;

--
-- Name: equipment_configs equipment_configs admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "equipment_configs admin" ON public.equipment_configs TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: equipment_configs equipment_configs read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "equipment_configs read" ON public.equipment_configs FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: equipment_types; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.equipment_types ENABLE ROW LEVEL SECURITY;

--
-- Name: equipment_types equipment_types admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "equipment_types admin" ON public.equipment_types TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: equipment_types equipment_types read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "equipment_types read" ON public.equipment_types FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: eval_overrides; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.eval_overrides ENABLE ROW LEVEL SECURITY;

--
-- Name: evals; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.evals ENABLE ROW LEVEL SECURITY;

--
-- Name: evals evals insert; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "evals insert" ON public.evals FOR INSERT TO authenticated WITH CHECK (((public.perm('evals'::text) >= 1) AND public.can_see_employee(employee_id)));


--
-- Name: evals evals read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "evals read" ON public.evals FOR SELECT TO authenticated USING ((employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids)));


--
-- Name: evals evals update; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "evals update" ON public.evals FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: evaluators; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.evaluators ENABLE ROW LEVEL SECURITY;

--
-- Name: evaluators evaluators admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "evaluators admin" ON public.evaluators TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: evaluators evaluators read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "evaluators read" ON public.evaluators FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: doc_gate_rules gate rules admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "gate rules admin" ON public.doc_gate_rules TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: doc_gate_rules gate rules read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "gate rules read" ON public.doc_gate_rules FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: kudos; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.kudos ENABLE ROW LEVEL SECURITY;

--
-- Name: kudos kudos read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "kudos read" ON public.kudos FOR SELECT TO authenticated USING (public.kudos_can_see(target_type, target_id));


--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications notifications mark read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "notifications mark read" ON public.notifications FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: notifications notifications own; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "notifications own" ON public.notifications FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT public.app_role() AS app_role) IS DISTINCT FROM 'client'::text) AND (( SELECT public.app_role() AS app_role) IS NOT NULL)));


--
-- Name: eval_overrides overrides read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "overrides read" ON public.eval_overrides FOR SELECT TO authenticated USING ((( SELECT public.is_admin() AS is_admin) OR (requested_by = ( SELECT auth.uid() AS uid))));


--
-- Name: password_checks; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.password_checks ENABLE ROW LEVEL SECURITY;

--
-- Name: password_history; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.password_history ENABLE ROW LEVEL SECURITY;

--
-- Name: power_trains; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.power_trains ENABLE ROW LEVEL SECURITY;

--
-- Name: power_trains power_trains admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "power_trains admin" ON public.power_trains TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: power_trains power_trains read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "power_trains read" ON public.power_trains FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: reason_codes reason codes admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "reason codes admin" ON public.reason_codes TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: reason_codes reason codes read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "reason codes read" ON public.reason_codes FOR SELECT TO authenticated USING ((( SELECT public.app_role() AS app_role) IS NOT NULL));


--
-- Name: reason_codes; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.reason_codes ENABLE ROW LEVEL SECURITY;

--
-- Name: removed_files removed files admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "removed files admin" ON public.removed_files FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: removed_files; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.removed_files ENABLE ROW LEVEL SECURITY;

--
-- Name: transfers; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.transfers ENABLE ROW LEVEL SECURITY;

--
-- Name: transfers transfers insert; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "transfers insert" ON public.transfers FOR INSERT TO authenticated WITH CHECK (((public.perm('employees'::text) = 2) AND public.can_see_employee(employee_id) AND public.can_see_building(to_building_id)));


--
-- Name: transfers transfers read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "transfers read" ON public.transfers FOR SELECT TO authenticated USING ((employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids)));


--
-- Name: user_campuses; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.user_campuses ENABLE ROW LEVEL SECURITY;

--
-- Name: user_campuses user_campuses admin; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "user_campuses admin" ON public.user_campuses TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: user_campuses user_campuses self; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "user_campuses self" ON public.user_campuses FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin)));


--
-- Name: written_tests; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.written_tests ENABLE ROW LEVEL SECURITY;

--
-- Name: written_tests written_tests insert; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "written_tests insert" ON public.written_tests FOR INSERT TO authenticated WITH CHECK (((public.perm('tests'::text) = 2) AND public.can_see_employee(employee_id)));


--
-- Name: written_tests written_tests read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "written_tests read" ON public.written_tests FOR SELECT TO authenticated USING ((employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids)));


--
-- Name: written_tests written_tests update; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "written_tests update" ON public.written_tests FOR UPDATE TO authenticated USING (((public.perm('tests'::text) = 2) AND public.can_see_employee(employee_id))) WITH CHECK ((public.perm('tests'::text) = 2));


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: pg_database_owner
--

GRANT USAGE ON SCHEMA public TO authenticated;


--
-- Name: FUNCTION add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid) TO authenticated;


--
-- Name: FUNCTION admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid) TO authenticated;


--
-- Name: FUNCTION app_role(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.app_role() TO authenticated;


--
-- Name: FUNCTION appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid) TO authenticated;


--
-- Name: FUNCTION appt_label(p_appt uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.appt_label(p_appt uuid) FROM PUBLIC;


--
-- Name: FUNCTION badge_cards(p_employee uuid); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.badge_cards(p_employee uuid) TO authenticated;


--
-- Name: FUNCTION can_see_building(p_building uuid); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.can_see_building(p_building uuid) TO authenticated;


--
-- Name: FUNCTION can_see_campus(p_campus uuid); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.can_see_campus(p_campus uuid) TO authenticated;


--
-- Name: FUNCTION can_see_employee(p_employee uuid); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.can_see_employee(p_employee uuid) TO authenticated;


--
-- Name: FUNCTION cancel_appointment(p_id uuid, p_reason text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.cancel_appointment(p_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cancel_appointment(p_id uuid, p_reason text) TO authenticated;


--
-- Name: FUNCTION client_can(p_key text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.client_can(p_key text) TO authenticated;


--
-- Name: FUNCTION correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) TO authenticated;


--
-- Name: FUNCTION eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid) TO authenticated;


--
-- Name: FUNCTION eval_options(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.eval_options() FROM PUBLIC;
GRANT ALL ON FUNCTION public.eval_options() TO authenticated;


--
-- Name: FUNCTION file_purged(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.file_purged(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.file_purged(p_id uuid) TO authenticated;


--
-- Name: FUNCTION file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean) TO authenticated;


--
-- Name: FUNCTION file_restored(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.file_restored(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.file_restored(p_id uuid) TO authenticated;


--
-- Name: FUNCTION gate_timing(p_doc uuid, p_building uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.gate_timing(p_doc uuid, p_building uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.gate_timing(p_doc uuid, p_building uuid) TO authenticated;


--
-- Name: FUNCTION import_roster(p_rows jsonb, p_commit boolean); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.import_roster(p_rows jsonb, p_commit boolean) TO authenticated;


--
-- Name: FUNCTION is_admin(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.is_admin() TO authenticated;


--
-- Name: TABLE badges; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.badges TO authenticated;


--
-- Name: FUNCTION issue_badge(p_employee uuid); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.issue_badge(p_employee uuid) TO authenticated;


--
-- Name: FUNCTION issue_badges(p_employee uuid); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.issue_badges(p_employee uuid) TO authenticated;


--
-- Name: FUNCTION kudos_can_see(p_type text, p_target uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.kudos_can_see(p_type text, p_target uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kudos_can_see(p_type text, p_target uuid) TO authenticated;


--
-- Name: FUNCTION log_event(p_action text, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.log_event(p_action text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_event(p_action text, p_note text) TO authenticated;


--
-- Name: FUNCTION log_print(p_what text, p_employee uuid, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.log_print(p_what text, p_employee uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_print(p_what text, p_employee uuid, p_note text) TO authenticated;


--
-- Name: FUNCTION missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date) TO authenticated;


--
-- Name: FUNCTION my_building_ids(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_building_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_building_ids() TO authenticated;


--
-- Name: FUNCTION my_employee_ids(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_employee_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_employee_ids() TO authenticated;


--
-- Name: FUNCTION my_evaluator_ids(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_evaluator_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_evaluator_ids() TO authenticated;


--
-- Name: FUNCTION my_login_state(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_login_state() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_login_state() TO authenticated;


--
-- Name: FUNCTION my_sent(p_limit integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_sent(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_sent(p_limit integer) TO authenticated;


--
-- Name: FUNCTION notify_users(p_users uuid[], p_kind text, p_appt uuid, p_emp uuid, p_title text, p_body text, p_data jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.notify_users(p_users uuid[], p_kind text, p_appt uuid, p_emp uuid, p_title text, p_body text, p_data jsonb) FROM PUBLIC;


--
-- Name: FUNCTION override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) TO authenticated;


--
-- Name: FUNCTION password_changed(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.password_changed() FROM PUBLIC;
GRANT ALL ON FUNCTION public.password_changed() TO authenticated;


--
-- Name: FUNCTION password_reuse_ok(p_new text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.password_reuse_ok(p_new text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.password_reuse_ok(p_new text) TO authenticated;


--
-- Name: FUNCTION password_status(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.password_status() FROM PUBLIC;
GRANT ALL ON FUNCTION public.password_status() TO authenticated;


--
-- Name: FUNCTION perm(p_key text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.perm(p_key text) TO authenticated;


--
-- Name: FUNCTION post_appt_message(p_id uuid, p_body text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.post_appt_message(p_id uuid, p_body text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.post_appt_message(p_id uuid, p_body text) TO authenticated;


--
-- Name: FUNCTION reason_check(p_list text, p_text text, p_required boolean, p_what text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.reason_check(p_list text, p_text text, p_required boolean, p_what text) FROM PUBLIC;


--
-- Name: FUNCTION reason_ok(p_list text, p_text text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.reason_ok(p_list text, p_text text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reason_ok(p_list text, p_text text) TO authenticated;


--
-- Name: FUNCTION record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) TO authenticated;


--
-- Name: FUNCTION respond_appointment(p_id uuid, p_action text, p_note text, p_date date, p_time time without time zone); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text, p_date date, p_time time without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text, p_date date, p_time time without time zone) TO authenticated;


--
-- Name: FUNCTION review_override(p_id uuid, p_approve boolean, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.review_override(p_id uuid, p_approve boolean, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.review_override(p_id uuid, p_approve boolean, p_note text) TO authenticated;


--
-- Name: FUNCTION save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) TO authenticated;


--
-- Name: FUNCTION save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid) TO authenticated;


--
-- Name: FUNCTION set_employee_photo(p_eid bigint, p_path text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.set_employee_photo(p_eid bigint, p_path text) TO authenticated;


--
-- Name: FUNCTION setting_term_years(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.setting_term_years() TO authenticated;


--
-- Name: FUNCTION tg_audit(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_audit() TO authenticated;


--
-- Name: FUNCTION tg_employee_status(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_employee_status() TO authenticated;


--
-- Name: FUNCTION tg_employee_terminated(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_employee_terminated() TO authenticated;


--
-- Name: FUNCTION tg_eval_issue_cert(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_eval_issue_cert() TO authenticated;


--
-- Name: FUNCTION tg_eval_lock(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_eval_lock() TO authenticated;


--
-- Name: FUNCTION tg_eval_validate(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_eval_validate() TO authenticated;


--
-- Name: FUNCTION tg_touch(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_touch() TO authenticated;


--
-- Name: FUNCTION tg_transfer_after(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_transfer_after() TO authenticated;


--
-- Name: FUNCTION tg_transfer_before(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.tg_transfer_before() TO authenticated;


--
-- Name: FUNCTION toggle_kudos(p_type text, p_target uuid, p_emoji text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.toggle_kudos(p_type text, p_target uuid, p_emoji text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.toggle_kudos(p_type text, p_target uuid, p_emoji text) TO authenticated;


--
-- Name: FUNCTION verify_my_password(p_password text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.user_display_name(p_user uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_display_name(p_user uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.verify_my_password(p_password text) FROM PUBLIC;


--
-- Name: TABLE agencies; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.agencies TO authenticated;


--
-- Name: TABLE app_settings; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.app_settings TO authenticated;


--
-- Name: TABLE app_users; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.app_users TO authenticated;


--
-- Name: TABLE appointment_messages; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.appointment_messages TO authenticated;


--
-- Name: TABLE appointments; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.appointments TO authenticated;


--
-- Name: TABLE attachments; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.attachments TO authenticated;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.audit_log TO authenticated;


--
-- Name: SEQUENCE audit_log_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.audit_log_id_seq TO authenticated;


--
-- Name: TABLE brands; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.brands TO authenticated;


--
-- Name: TABLE building_equipment; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.building_equipment TO authenticated;


--
-- Name: TABLE buildings; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.buildings TO authenticated;


--
-- Name: TABLE campuses; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.campuses TO authenticated;


--
-- Name: TABLE cert_types; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.cert_types TO authenticated;


--
-- Name: TABLE certifications; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.certifications TO authenticated;


--
-- Name: TABLE clients; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.clients TO authenticated;


--
-- Name: TABLE doc_gate_rules; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.doc_gate_rules TO authenticated;


--
-- Name: TABLE doc_types; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.doc_types TO authenticated;


--
-- Name: TABLE employees; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.employees TO authenticated;


--
-- Name: TABLE equipment_configs; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.equipment_configs TO authenticated;


--
-- Name: TABLE equipment_types; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.equipment_types TO authenticated;


--
-- Name: TABLE eval_overrides; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.eval_overrides TO authenticated;


--
-- Name: TABLE evals; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.evals TO authenticated;


--
-- Name: TABLE evaluators; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.evaluators TO authenticated;


--
-- Name: TABLE kudos; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.kudos TO authenticated;


--
-- Name: TABLE notifications; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.read_at; Type: ACL; Schema: public; Owner: postgres
--

GRANT UPDATE(read_at) ON TABLE public.notifications TO authenticated;


--
-- Name: TABLE power_trains; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.power_trains TO authenticated;


--
-- Name: TABLE reason_codes; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.reason_codes TO authenticated;


--
-- Name: TABLE removed_files; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.removed_files TO authenticated;


--
-- Name: TABLE transfers; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.transfers TO authenticated;


--
-- Name: TABLE user_campuses; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_campuses TO authenticated;


--
-- Name: TABLE v_activity; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_activity TO authenticated;


--
-- Name: TABLE v_appointments; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.v_appointments TO authenticated;


--
-- Name: TABLE v_equipment; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_equipment TO authenticated;


--
-- Name: TABLE v_certifications; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_certifications TO authenticated;


--
-- Name: TABLE written_tests; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.written_tests TO authenticated;


--
-- Name: TABLE v_written_test_status; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_written_test_status TO authenticated;


--
-- Name: TABLE v_attention; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_attention TO authenticated;


--
-- Name: TABLE v_badge_card; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_badge_card TO authenticated;


--
-- Name: TABLE v_badge_last_print; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_badge_last_print TO authenticated;


--
-- Name: TABLE v_building_equipment; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_building_equipment TO authenticated;


--
-- Name: TABLE v_bullhorn_cert_export; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_bullhorn_cert_export TO authenticated;


--
-- Name: TABLE v_eval_log; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_eval_log TO authenticated;


--
-- Name: TABLE v_overrides; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.v_overrides TO authenticated;


--
-- Name: TABLE v_person_status; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_person_status TO authenticated;


--
-- Name: TABLE v_records; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.v_records TO authenticated;


--
-- Name: TABLE v_removed_files; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.v_removed_files TO authenticated;


-- ---------------------------------------------------------------------
-- PART 2: built-in settings rows
-- ---------------------------------------------------------------------
set search_path = public, extensions;

INSERT INTO public.app_settings (id, cert_term_years, alert_days, max_card_lines, card_title, card_legal_text, issuing_authority, logo_path, updated_at, client_view, role_perms, pw_expire_days, pw_warn_days, pw_history, scan_due_days, override_enabled) VALUES (1, 3, 30, 8, 'FORKLIFT OPERATOR''S LICENSE', 'This employee has successfully fulfilled all the theoretical and practical training and evaluation requirements of the Maersk powered industrial trucks training program and is hereby authorized to operate the equipment listed below. The Maersk training program meets the requirements of OSHA and CA Code of Regulations Title 8, Section 3668. Certificate expires upon termination of employment.', 'Kimco Staffing', NULL, '2026-11-28 13:02:52.497759-08', '{"photos": true, "emp_test": true, "report_due": true, "test_scans": true, "certificate": true, "report_gaps": false, "dash_kpi_due": true, "dash_activity": false, "dash_kpi_test": false, "dash_kpi_photo": false, "dash_kpi_print": false, "dash_kpi_active": true, "dash_kpi_nocert": true, "report_activity": false, "dash_kpi_current": true, "dash_kpi_expired": true, "dash_recert_list": true, "report_certified": true, "certificate_print": false}', '{"staff": {"evals": 0, "kudos": 1, "tests": 2, "badges": 2, "import": 1, "photos": 1, "calendar": 1, "messages": 0, "schedule": 1, "dashboard": 1, "employees": 2, "appt_notes": 0, "report_due": 1, "test_scans": 1, "certificate": 1, "report_gaps": 1, "add_employee": 1, "dash_kpi_due": 1, "eval_correct": 0, "photo_upload": 1, "dash_activity": 1, "dash_kpi_test": 1, "eval_feedback": 0, "dash_kpi_photo": 1, "dash_kpi_print": 1, "dash_kpi_active": 1, "dash_kpi_nocert": 1, "report_activity": 1, "dash_kpi_current": 1, "dash_kpi_expired": 1, "dash_recert_list": 1, "report_certified": 1, "certificate_print": 0}, "client": {"evals": 0, "kudos": 0, "tests": 1, "badges": 0, "import": 0, "photos": 1, "calendar": 0, "messages": 0, "schedule": 0, "dashboard": 1, "employees": 1, "appt_notes": 0, "report_due": 1, "test_scans": 1, "certificate": 1, "report_gaps": 0, "add_employee": 0, "dash_kpi_due": 1, "eval_correct": 0, "photo_upload": 0, "dash_activity": 0, "dash_kpi_test": 0, "eval_feedback": 0, "dash_kpi_photo": 0, "dash_kpi_print": 0, "dash_kpi_active": 1, "dash_kpi_nocert": 1, "report_activity": 0, "dash_kpi_current": 1, "dash_kpi_expired": 1, "dash_recert_list": 1, "report_certified": 1, "certificate_print": 0}, "evaluator": {"evals": 1, "kudos": 1, "tests": 2, "badges": 2, "import": 0, "photos": 1, "calendar": 1, "messages": 0, "schedule": 0, "dashboard": 1, "employees": 1, "appt_notes": 0, "report_due": 1, "test_scans": 1, "certificate": 1, "report_gaps": 1, "add_employee": 1, "dash_kpi_due": 1, "eval_correct": 0, "photo_upload": 1, "dash_activity": 1, "dash_kpi_test": 1, "eval_feedback": 1, "dash_kpi_photo": 1, "dash_kpi_print": 1, "dash_kpi_active": 1, "dash_kpi_nocert": 1, "report_activity": 1, "dash_kpi_current": 1, "dash_kpi_expired": 1, "dash_recert_list": 1, "report_certified": 1, "certificate_print": 0}}', 180, 14, 5, 1, false);
INSERT INTO public.cert_types (id, name, code, sort_order, active, created_at, updated_at, icon, color) VALUES ('9963f913-47a1-472c-8bd1-fd2843c4256b', 'New Certification', 'new', 10, true, '2026-11-28 13:02:52.251378-08', '2026-11-28 13:02:52.251378-08', 'star', 'green');
INSERT INTO public.cert_types (id, name, code, sort_order, active, created_at, updated_at, icon, color) VALUES ('ebd0be46-217d-4e68-a8ef-5ebc0a04b5e0', 'Post-Incident Certification', 'post_incident', 20, true, '2026-11-28 13:02:52.251378-08', '2026-11-28 13:02:52.251378-08', 'alert-triangle', 'red');
INSERT INTO public.cert_types (id, name, code, sort_order, active, created_at, updated_at, icon, color) VALUES ('56c9d274-9b5b-41a4-8da0-c29f5e5a0b51', 'Equipment Add-On', 'add_on', 30, true, '2026-11-28 13:02:52.251378-08', '2026-11-28 13:02:52.251378-08', 'forklift', 'blue');
INSERT INTO public.cert_types (id, name, code, sort_order, active, created_at, updated_at, icon, color) VALUES ('0a559b98-e03b-42da-96f5-ffee04c81d9b', 'Site-Specific Certification', 'site_specific', 40, true, '2026-11-28 13:02:52.251378-08', '2026-11-28 13:02:52.251378-08', 'map-pin', 'purple');
INSERT INTO public.cert_types (id, name, code, sort_order, active, created_at, updated_at, icon, color) VALUES ('146176a8-d7b5-4aa3-aabc-f359e30c3f0d', 'Recertification', 'recert', 15, true, '2026-11-28 13:02:52.363213-08', '2026-11-28 13:02:52.363213-08', 'alert-circle', 'amber');
INSERT INTO public.doc_types (id, name, code, client_id, is_test, gates_eval, gates_schedule, sort_order, active, created_at, updated_at) VALUES ('40d62b24-078b-4e67-aaf3-ba653c0be14a', 'Kimco forklift test', 'kimco_test', NULL, true, false, false, 10, true, '2026-11-28 13:02:52.250714-08', '2026-11-28 13:02:52.250714-08');
INSERT INTO public.doc_types (id, name, code, client_id, is_test, gates_eval, gates_schedule, sort_order, active, created_at, updated_at) VALUES ('56a6befb-a124-4b07-b6dc-b4411b569daf', 'Client written test', 'client_written', NULL, true, true, false, 20, true, '2026-11-28 13:02:52.250714-08', '2026-11-28 13:02:52.250714-08');
INSERT INTO public.doc_types (id, name, code, client_id, is_test, gates_eval, gates_schedule, sort_order, active, created_at, updated_at) VALUES ('62318a16-1c66-40eb-a333-9a8fb575349e', 'Training sign-in sheet', NULL, NULL, false, false, false, 30, true, '2026-11-28 13:02:52.250714-08', '2026-11-28 13:02:52.250714-08');
INSERT INTO public.doc_types (id, name, code, client_id, is_test, gates_eval, gates_schedule, sort_order, active, created_at, updated_at) VALUES ('c8466b3b-60ec-4997-afa8-abde323a6d2d', 'Eval form', NULL, NULL, false, false, false, 40, true, '2026-11-28 13:02:52.250714-08', '2026-11-28 13:02:52.250714-08');
INSERT INTO public.doc_types (id, name, code, client_id, is_test, gates_eval, gates_schedule, sort_order, active, created_at, updated_at) VALUES ('36323b03-90ef-428c-ac1e-3219ff276af4', 'Other', 'other', NULL, false, false, false, 90, true, '2026-11-28 13:02:52.250714-08', '2026-11-28 13:02:52.250714-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('acd1a500-2937-49d4-a8ac-1cd136708a72', 'decline', 'Employee unavailable', false, 10, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('3beaebcf-d765-4a17-8c72-402b022ba0cd', 'decline', 'Evaluator unavailable', false, 20, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('a3d03945-9590-4daa-81d1-38e1c501aca7', 'decline', 'Equipment down', false, 30, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('6a5e69cd-f9d3-41dc-946c-6f0ee0a93f3d', 'decline', 'Building or site issue', false, 40, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('138f25c2-fea9-42c5-8b23-b58bfd49eedc', 'decline', 'Weather', false, 50, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('3935f59a-2e92-4075-9458-1de064d821c6', 'decline', 'Other', true, 90, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('2dcedb16-f2dc-43b0-98f0-de49578b3621', 'cancel', 'Employee rescheduled', false, 10, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('e403f7a0-a1b6-4013-ba3c-c6c774f90ac1', 'cancel', 'Employee no longer assigned', false, 20, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('9412698a-e235-4851-942a-8306ca99ac7a', 'cancel', 'Employee terminated', false, 30, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('cbee343e-5185-427f-8fb8-d68180b6455a', 'cancel', 'Equipment down', false, 40, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('4a26db57-bea9-4ea6-ad31-a62ab6b0bd9b', 'cancel', 'Scheduled in error', false, 50, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('9ff404aa-099e-47f9-bbf9-a95b188ddb78', 'cancel', 'Other', true, 90, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('3c74081f-3372-4447-9554-5533b430a399', 'propose', 'Evaluator unavailable at that time', false, 10, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('b361f4f4-3d79-4715-97e7-d653e9bd9e01', 'propose', 'Equipment down at that time', false, 20, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('1b70074f-b9fe-4396-ad36-c57bfd6ff1e6', 'propose', 'Building or site issue', false, 30, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('0d093805-dc15-4e6c-8b2d-b6fb0a065250', 'propose', 'Other', true, 90, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('582dc8ac-2b7a-457b-8a3f-589c75ac4239', 'eval_feedback', 'Ready, no concerns', false, 10, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('8d1b77eb-9de1-4600-8435-bb3773a139bc', 'eval_feedback', 'Needs retraining', true, 20, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('c4f06b10-360d-45e3-8093-75b80842babd', 'eval_feedback', 'Safety concern', true, 30, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('e053a9bc-fd60-4e33-b866-1f713583dc90', 'eval_feedback', 'Did not complete eval', true, 40, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('60a6d3a0-e762-42bd-9e84-f7f070026aa5', 'eval_feedback', 'Language support needed', false, 50, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('39da8c0a-479e-4db6-9b2f-5459d5e662f8', 'eval_feedback', 'Other', true, 90, true, '2026-11-28 13:02:52.461176-08', '2026-11-28 13:02:52.461176-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('681ed670-6eb6-473f-b92f-f4e4a479d8d6', 'file_remove', 'Wrong person', false, 10, true, '2026-11-28 13:02:52.597503-08', '2026-11-28 13:02:52.597503-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('147b6ebc-8c07-42c3-ab22-5388100cb03e', 'file_remove', 'Wrong document', false, 20, true, '2026-11-28 13:02:52.597503-08', '2026-11-28 13:02:52.597503-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('63df317d-7a76-48c6-9042-f0b78d344e22', 'file_remove', 'Duplicate', false, 30, true, '2026-11-28 13:02:52.597503-08', '2026-11-28 13:02:52.597503-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('cc5910ad-ca87-429f-bd9c-cdac8a8a111b', 'file_remove', 'Unreadable', false, 40, true, '2026-11-28 13:02:52.597503-08', '2026-11-28 13:02:52.597503-08');
INSERT INTO public.reason_codes (id, list, label, needs_text, sort_order, active, created_at, updated_at) VALUES ('70728379-427a-4712-a966-41f2ee8e6478', 'file_remove', 'Other', true, 90, true, '2026-11-28 13:02:52.597503-08', '2026-11-28 13:02:52.597503-08');

update public.app_settings set role_perms = '{"staff":{"schedule":1,"calendar":1,"combos_view":1,"eval_correct":0,"add_employee":1,"evals":0,"tests":2,"badges":2,"import":1,"photos":1,"dashboard":1,"employees":2,"report_due":1,"test_scans":1,"certificate":1,"report_gaps":1,"dash_kpi_due":1,"photo_upload":1,"dash_activity":1,"dash_kpi_test":1,"dash_kpi_photo":1,"dash_kpi_print":1,"dash_kpi_active":1,"dash_kpi_nocert":1,"report_activity":1,"dash_kpi_current":1,"dash_kpi_expired":1,"dash_recert_list":1,"report_certified":1,"certificate_print":0,"messages":0,"appt_notes":0,"eval_feedback":0,"kudos":1},"client":{"schedule":0,"calendar":0,"combos_view":0,"eval_correct":0,"add_employee":0,"evals":0,"tests":1,"badges":0,"import":0,"photos":1,"dashboard":1,"employees":1,"report_due":1,"test_scans":1,"certificate":1,"report_gaps":0,"dash_kpi_due":1,"photo_upload":0,"dash_activity":0,"dash_kpi_test":0,"dash_kpi_photo":0,"dash_kpi_print":0,"dash_kpi_active":1,"dash_kpi_nocert":1,"report_activity":0,"dash_kpi_current":1,"dash_kpi_expired":1,"dash_recert_list":1,"report_certified":1,"certificate_print":0,"messages":0,"appt_notes":0,"eval_feedback":0,"kudos":0},"evaluator":{"schedule":0,"calendar":1,"combos_view":1,"eval_correct":0,"add_employee":1,"evals":1,"tests":2,"badges":2,"import":0,"photos":1,"dashboard":1,"employees":1,"report_due":1,"test_scans":1,"certificate":1,"report_gaps":1,"dash_kpi_due":1,"photo_upload":1,"dash_activity":1,"dash_kpi_test":1,"dash_kpi_photo":1,"dash_kpi_print":1,"dash_kpi_active":1,"dash_kpi_nocert":1,"report_activity":1,"dash_kpi_current":1,"dash_kpi_expired":1,"dash_recert_list":1,"report_certified":1,"certificate_print":0,"messages":0,"appt_notes":0,"eval_feedback":1,"kudos":1}}'::jsonb where id = 1;


-- ---------------------------------------------------------------------
-- PART 3: sign-in hook (password history and expiry)
-- ---------------------------------------------------------------------
drop trigger if exists on_password_changed on auth.users;
create trigger on_password_changed after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function public.tg_password_changed();

-- ---------------------------------------------------------------------
-- PART 4: private file storage with size and type limits
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('employee-photos',    'employee-photos',    false, 2097152,  array['image/jpeg','image/png']),
  ('employee-documents', 'employee-documents', false, 10485760, array['application/pdf','image/jpeg','image/png']),
  ('app-assets',         'app-assets',         false, 2097152,  array['image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "assets read" on storage.objects;
create policy "assets read" on storage.objects for select to authenticated
  using (bucket_id = 'app-assets' and public.app_role() is not null);
drop policy if exists "assets admin" on storage.objects;
create policy "assets admin" on storage.objects for all to authenticated
  using (bucket_id = 'app-assets' and public.is_admin()) with check (bucket_id = 'app-assets' and public.is_admin());
drop policy if exists "photos read" on storage.objects;
create policy "photos read" on storage.objects for select to authenticated
  using (bucket_id = 'employee-photos' and public.can_see_eid_folder(name) and public.client_can('photos'));
drop policy if exists "documents read" on storage.objects;
create policy "documents read" on storage.objects for select to authenticated
  using (bucket_id = 'employee-documents' and public.can_see_eid_folder(name) and public.client_can('test_scans'));
drop policy if exists "photos write" on storage.objects;
create policy "photos write" on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-photos' and public.perm('photo_upload') >= 1 and public.can_see_eid_folder(name));
drop policy if exists "photos replace" on storage.objects;
create policy "photos replace" on storage.objects for update to authenticated
  using (bucket_id = 'employee-photos' and public.perm('photo_upload') >= 1 and public.can_see_eid_folder(name))
  with check (bucket_id = 'employee-photos' and public.perm('photo_upload') >= 1 and public.can_see_eid_folder(name));
drop policy if exists "documents write" on storage.objects;
create policy "documents write" on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-documents' and public.perm('tests') = 2 and public.can_see_eid_folder(name));
drop policy if exists "admin employee files read" on storage.objects;
create policy "admin employee files read" on storage.objects for select to authenticated
  using (bucket_id in ('employee-photos','employee-documents') and public.is_admin());
drop policy if exists "admin employee files add" on storage.objects;
create policy "admin employee files add" on storage.objects for insert to authenticated
  with check (bucket_id in ('employee-photos','employee-documents') and public.is_admin());
drop policy if exists "admin employee files move" on storage.objects;
create policy "admin employee files move" on storage.objects for update to authenticated
  using (bucket_id in ('employee-photos','employee-documents') and public.is_admin())
  with check (bucket_id in ('employee-photos','employee-documents') and public.is_admin());
drop policy if exists "admin purge held files" on storage.objects;
create policy "admin purge held files" on storage.objects for delete to authenticated
  using (bucket_id in ('employee-photos','employee-documents') and public.is_admin() and name like '\_removed/%');

-- ---------------------------------------------------------------------
-- PART 5: live updates for the inbox, calendar and messages
-- ---------------------------------------------------------------------
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['notifications','appointments','appointment_messages'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- PART 6: access rights
-- Supabase gives anon and signed-in users full rights on new objects by default.
-- Reset everything, then grant back exactly what the app uses.
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

GRANT USAGE ON SCHEMA public TO authenticated;
REVOKE ALL ON FUNCTION public.add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.app_role() TO authenticated;
REVOKE ALL ON FUNCTION public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.appt_label(p_appt uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.badge_cards(p_employee uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_see_building(p_building uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_see_campus(p_campus uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_see_employee(p_employee uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.cancel_appointment(p_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cancel_appointment(p_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.client_can(p_key text) TO authenticated;
REVOKE ALL ON FUNCTION public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) TO authenticated;
REVOKE ALL ON FUNCTION public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.eval_options() FROM PUBLIC;
GRANT ALL ON FUNCTION public.eval_options() TO authenticated;
REVOKE ALL ON FUNCTION public.file_purged(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.file_purged(p_id uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.file_restored(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.file_restored(p_id uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.gate_timing(p_doc uuid, p_building uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.gate_timing(p_doc uuid, p_building uuid) TO authenticated;
GRANT ALL ON FUNCTION public.import_roster(p_rows jsonb, p_commit boolean) TO authenticated;
GRANT ALL ON FUNCTION public.is_admin() TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.badges TO authenticated;
GRANT ALL ON FUNCTION public.issue_badge(p_employee uuid) TO authenticated;
GRANT ALL ON FUNCTION public.issue_badges(p_employee uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.kudos_can_see(p_type text, p_target uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kudos_can_see(p_type text, p_target uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.log_event(p_action text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_event(p_action text, p_note text) TO authenticated;
REVOKE ALL ON FUNCTION public.log_print(p_what text, p_employee uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_print(p_what text, p_employee uuid, p_note text) TO authenticated;
REVOKE ALL ON FUNCTION public.missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date) TO authenticated;
REVOKE ALL ON FUNCTION public.my_building_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_building_ids() TO authenticated;
REVOKE ALL ON FUNCTION public.my_employee_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_employee_ids() TO authenticated;
REVOKE ALL ON FUNCTION public.my_evaluator_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_evaluator_ids() TO authenticated;
REVOKE ALL ON FUNCTION public.my_login_state() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_login_state() TO authenticated;
REVOKE ALL ON FUNCTION public.my_sent(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_sent(p_limit integer) TO authenticated;
REVOKE ALL ON FUNCTION public.notify_users(p_users uuid[], p_kind text, p_appt uuid, p_emp uuid, p_title text, p_body text, p_data jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) TO authenticated;
REVOKE ALL ON FUNCTION public.password_changed() FROM PUBLIC;
GRANT ALL ON FUNCTION public.password_changed() TO authenticated;
REVOKE ALL ON FUNCTION public.password_reuse_ok(p_new text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.password_reuse_ok(p_new text) TO authenticated;
REVOKE ALL ON FUNCTION public.password_status() FROM PUBLIC;
GRANT ALL ON FUNCTION public.password_status() TO authenticated;
GRANT ALL ON FUNCTION public.perm(p_key text) TO authenticated;
REVOKE ALL ON FUNCTION public.post_appt_message(p_id uuid, p_body text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.post_appt_message(p_id uuid, p_body text) TO authenticated;
REVOKE ALL ON FUNCTION public.reason_check(p_list text, p_text text, p_required boolean, p_what text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reason_ok(p_list text, p_text text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reason_ok(p_list text, p_text text) TO authenticated;
REVOKE ALL ON FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) TO authenticated;
REVOKE ALL ON FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text, p_date date, p_time time without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text, p_date date, p_time time without time zone) TO authenticated;
REVOKE ALL ON FUNCTION public.review_override(p_id uuid, p_approve boolean, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.review_override(p_id uuid, p_approve boolean, p_note text) TO authenticated;
REVOKE ALL ON FUNCTION public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid) TO authenticated;
GRANT ALL ON FUNCTION public.set_employee_photo(p_eid bigint, p_path text) TO authenticated;
GRANT ALL ON FUNCTION public.setting_term_years() TO authenticated;
GRANT ALL ON FUNCTION public.tg_audit() TO authenticated;
GRANT ALL ON FUNCTION public.tg_employee_status() TO authenticated;
GRANT ALL ON FUNCTION public.tg_employee_terminated() TO authenticated;
GRANT ALL ON FUNCTION public.tg_eval_issue_cert() TO authenticated;
GRANT ALL ON FUNCTION public.tg_eval_lock() TO authenticated;
GRANT ALL ON FUNCTION public.tg_eval_validate() TO authenticated;
GRANT ALL ON FUNCTION public.tg_touch() TO authenticated;
GRANT ALL ON FUNCTION public.tg_transfer_after() TO authenticated;
GRANT ALL ON FUNCTION public.tg_transfer_before() TO authenticated;
REVOKE ALL ON FUNCTION public.toggle_kudos(p_type text, p_target uuid, p_emoji text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.toggle_kudos(p_type text, p_target uuid, p_emoji text) TO authenticated;
REVOKE ALL ON FUNCTION public.user_display_name(p_user uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_display_name(p_user uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.verify_my_password(p_password text) FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON TABLE public.agencies TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.app_settings TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.app_users TO authenticated;
GRANT SELECT ON TABLE public.appointment_messages TO authenticated;
GRANT SELECT ON TABLE public.appointments TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.attachments TO authenticated;
GRANT SELECT ON TABLE public.audit_log TO authenticated;
GRANT USAGE ON SEQUENCE public.audit_log_id_seq TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.brands TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.building_equipment TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.buildings TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.campuses TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.cert_types TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.certifications TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.clients TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.doc_gate_rules TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.doc_types TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.employees TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.equipment_configs TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.equipment_types TO authenticated;
GRANT SELECT ON TABLE public.eval_overrides TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.evals TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.evaluators TO authenticated;
GRANT SELECT ON TABLE public.kudos TO authenticated;
GRANT SELECT ON TABLE public.notifications TO authenticated;
GRANT UPDATE(read_at) ON TABLE public.notifications TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.power_trains TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.reason_codes TO authenticated;
GRANT SELECT ON TABLE public.removed_files TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.transfers TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_campuses TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_activity TO authenticated;
GRANT SELECT ON TABLE public.v_appointments TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_equipment TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_certifications TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.written_tests TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_written_test_status TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_attention TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_badge_card TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_badge_last_print TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_building_equipment TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_bullhorn_cert_export TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_eval_log TO authenticated;
GRANT SELECT ON TABLE public.v_overrides TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.v_person_status TO authenticated;
GRANT SELECT ON TABLE public.v_records TO authenticated;
GRANT SELECT ON TABLE public.v_removed_files TO authenticated;

-- functions signed-in users may run (exact list from the tested build)
grant execute on function public.add_employee(p_eid text, p_first_name text, p_last_name text, p_building uuid, p_agency uuid) to authenticated;
grant execute on function public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid) to authenticated;
grant execute on function public.app_role() to authenticated;
grant execute on function public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid) to authenticated;
grant execute on function public.audit_actor(OUT o_email text, OUT o_role text) to authenticated;
grant execute on function public.badge_cards(p_employee uuid) to authenticated;
grant execute on function public.can_see_building(p_building uuid) to authenticated;
grant execute on function public.can_see_campus(p_campus uuid) to authenticated;
grant execute on function public.can_see_eid_folder(p_name text) to authenticated;
grant execute on function public.can_see_employee(p_employee uuid) to authenticated;
grant execute on function public.cancel_appointment(p_id uuid, p_reason text) to authenticated;
grant execute on function public.client_can(p_key text) to authenticated;
grant execute on function public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) to authenticated;
grant execute on function public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid) to authenticated;
grant execute on function public.eval_options() to authenticated;
grant execute on function public.file_purged(p_id uuid) to authenticated;
grant execute on function public.file_removed(p_kind text, p_record uuid, p_original text, p_held text, p_reason text, p_purge_now boolean) to authenticated;
grant execute on function public.file_restored(p_id uuid) to authenticated;
grant execute on function public.gate_timing(p_doc uuid, p_building uuid) to authenticated;
grant execute on function public.import_roster(p_rows jsonb, p_commit boolean) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.issue_badge(p_employee uuid) to authenticated;
grant execute on function public.issue_badges(p_employee uuid) to authenticated;
grant execute on function public.kudos_can_see(p_type text, p_target uuid) to authenticated;
grant execute on function public.log_event(p_action text, p_note text) to authenticated;
grant execute on function public.log_print(p_what text, p_employee uuid, p_note text) to authenticated;
grant execute on function public.missing_gates(p_employee uuid, p_building uuid, p_gate text, p_on date) to authenticated;
grant execute on function public.my_building_ids() to authenticated;
grant execute on function public.my_employee_ids() to authenticated;
grant execute on function public.my_evaluator_ids() to authenticated;
grant execute on function public.my_login_state() to authenticated;
grant execute on function public.my_sent(p_limit integer) to authenticated;
grant execute on function public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) to authenticated;
grant execute on function public.password_changed() to authenticated;
grant execute on function public.password_reuse_ok(p_new text) to authenticated;
grant execute on function public.password_status() to authenticated;
grant execute on function public.perm(p_key text) to authenticated;
grant execute on function public.post_appt_message(p_id uuid, p_body text) to authenticated;
grant execute on function public.reason_ok(p_list text, p_text text) to authenticated;
grant execute on function public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) to authenticated;
grant execute on function public.respond_appointment(p_id uuid, p_action text, p_note text, p_date date, p_time time without time zone) to authenticated;
grant execute on function public.review_override(p_id uuid, p_approve boolean, p_note text) to authenticated;
grant execute on function public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) to authenticated;
grant execute on function public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid) to authenticated;
grant execute on function public.set_employee_photo(p_eid bigint, p_path text) to authenticated;
grant execute on function public.setting_term_years() to authenticated;
grant execute on function public.tg_appt_notes() to authenticated;
grant execute on function public.tg_appt_notify() to authenticated;
grant execute on function public.tg_audit() to authenticated;
grant execute on function public.tg_audit_locked() to authenticated;
grant execute on function public.tg_campus_client() to authenticated;
grant execute on function public.tg_client_campus_check() to authenticated;
grant execute on function public.tg_client_user_check() to authenticated;
grant execute on function public.tg_eid_locked() to authenticated;
grant execute on function public.tg_employee_status() to authenticated;
grant execute on function public.tg_employee_terminated() to authenticated;
grant execute on function public.tg_eval_feedback() to authenticated;
grant execute on function public.tg_eval_issue_cert() to authenticated;
grant execute on function public.tg_eval_keep_cert_type() to authenticated;
grant execute on function public.tg_eval_lock() to authenticated;
grant execute on function public.tg_eval_validate() to authenticated;
grant execute on function public.tg_password_changed() to authenticated;
grant execute on function public.tg_record_defaults() to authenticated;
grant execute on function public.tg_scan_uploaded() to authenticated;
grant execute on function public.tg_touch() to authenticated;
grant execute on function public.tg_transfer_after() to authenticated;
grant execute on function public.tg_transfer_before() to authenticated;
grant execute on function public.toggle_kudos(p_type text, p_target uuid, p_emoji text) to authenticated;

-- archive only, and the log is locked even for the service account
do $$ declare t text; begin
  foreach t in array array['employees','evals','written_tests','certifications','badges','transfers','appointments',
    'appointment_messages','notifications','eval_overrides','removed_files','agencies','attachments','brands',
    'building_equipment','buildings','campuses','cert_types','clients','doc_types','equipment_configs','equipment_types',
    'evaluators','power_trains','reason_codes','app_users','app_settings','audit_log'] loop
    execute format('revoke delete, truncate on public.%I from authenticated, anon', t);
  end loop;
end $$;
revoke insert, update, delete, truncate on public.audit_log from authenticated, service_role;

-- ---------------------------------------------------------------------
-- PART 7: Bullhorn sync, empty tables only (API Readiness Review, Deliverable 5)
-- Nothing writes to these until the sync is built. Admin can read them.
-- Only the server-side sync (service role) can write runs, errors and state.
-- No one can delete from them.
-- ---------------------------------------------------------------------
create table public.sync_runs (
  id           uuid primary key default gen_random_uuid(),
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  direction    text not null check (direction in ('pull_candidates','push_certifications')),
  trigger_type text not null default 'schedule' check (trigger_type in ('schedule','manual')),
  triggered_by uuid references public.app_users(id),
  since        timestamptz,
  status       text not null default 'running' check (status in ('running','success','partial','failed')),
  pulled       int not null default 0,
  added        int not null default 0,
  updated      int not null default 0,
  skipped      int not null default 0,
  failed       int not null default 0,
  error        text
);
-- only one run at a time per direction
create unique index sync_runs_one_running on public.sync_runs (direction) where status = 'running';

create table public.sync_errors (
  id          uuid primary key default gen_random_uuid(),
  run_id      uuid not null references public.sync_runs(id),
  record_type text not null check (record_type in ('candidate','placement','certification')),
  external_id text,
  message     text not null,
  payload     jsonb,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.app_users(id)
);
create index sync_errors_open on public.sync_errors (created_at desc) where resolved_at is null;

create table public.sync_state (
  direction    text primary key check (direction in ('pull_candidates','push_certifications')),
  last_good_at timestamptz,
  last_run_id  uuid references public.sync_runs(id),
  updated_at   timestamptz not null default now()
);

create table public.bullhorn_location_map (
  id                uuid primary key default gen_random_uuid(),
  bullhorn_location text not null unique,
  building_id       uuid not null references public.buildings(id),
  active            boolean not null default true,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.sync_runs enable row level security;
alter table public.sync_errors enable row level security;
alter table public.sync_state enable row level security;
alter table public.bullhorn_location_map enable row level security;

create policy "sync runs admin read" on public.sync_runs for select to authenticated using ((select public.is_admin()));
create policy "sync errors admin read" on public.sync_errors for select to authenticated using ((select public.is_admin()));
create policy "sync state admin read" on public.sync_state for select to authenticated using ((select public.is_admin()));
create policy "location map admin read" on public.bullhorn_location_map for select to authenticated using ((select public.is_admin()));
create policy "location map admin add" on public.bullhorn_location_map for insert to authenticated with check ((select public.is_admin()));
create policy "location map admin edit" on public.bullhorn_location_map for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Admin marks a sync error as fixed (the only change a person can make to the sync log)
create function public.resolve_sync_error(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only an admin can mark sync errors as fixed.'; end if;
  update sync_errors set resolved_at = now(), resolved_by = auth.uid() where id = p_id and resolved_at is null;
end $$;

-- The sync log keeps every row: no deletes or wipes, for anyone
create function public.tg_sync_no_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'Sync history cannot be deleted.';
end $$;
create trigger sync_runs_no_delete before delete on public.sync_runs for each row execute function public.tg_sync_no_delete();
create trigger sync_runs_no_truncate before truncate on public.sync_runs for each statement execute function public.tg_sync_no_delete();
create trigger sync_errors_no_delete before delete on public.sync_errors for each row execute function public.tg_sync_no_delete();
create trigger sync_errors_no_truncate before truncate on public.sync_errors for each statement execute function public.tg_sync_no_delete();

create trigger audit_bullhorn_location_map after insert or update or delete on public.bullhorn_location_map
  for each row execute function public.tg_audit();
create trigger touch_bullhorn_location_map before update on public.bullhorn_location_map
  for each row execute function public.tg_touch();

revoke all on public.sync_runs, public.sync_errors, public.sync_state, public.bullhorn_location_map from anon, authenticated;
grant select on public.sync_runs, public.sync_errors, public.sync_state to authenticated;
grant select, insert, update on public.bullhorn_location_map to authenticated;
grant select, insert, update on public.sync_runs, public.sync_errors, public.sync_state to service_role;
grant select on public.bullhorn_location_map to service_role;
revoke delete, truncate on public.sync_runs, public.sync_errors, public.sync_state, public.bullhorn_location_map from service_role;
revoke all on function public.resolve_sync_error(uuid) from public, anon;
grant execute on function public.resolve_sync_error(uuid) to authenticated;
revoke all on function public.tg_sync_no_delete() from public, anon;

notify pgrst, 'reload schema';
select 'Setup complete' as result,
       (select count(*) from pg_tables where schemaname = 'public') as tables,
       (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity) as tables_without_rls,
       (select count(*) from public.employees) as employees;

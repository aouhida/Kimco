-- ============================================================================
-- R2: multi-client structure (defects D1, D2, D10, D11; requirements R-304 to R-315, R-326, R-011)
--
-- WHAT THIS CHANGES (plain words)
--   1. Accounts (table clients) get a short code (for example for card numbers and
--      export file names) and optional overrides: certification term, alert days,
--      card title, authorization statement, logo, max lines per card, allow overrides.
--      An empty override means "use the Kimco-wide value in app_settings".
--      Existing accounts get a code made from their name. Review them after running
--      this script and rename any you do not like (the code only affects NEW card numbers).
--   2. Groups (table campuses) get a time zone (default America/Los_Angeles), the account
--      becomes required, the old "Maersk" default is removed, and group names are unique
--      per account instead of across the whole system.
--   3. Locations (table buildings) get client_id (filled automatically from the group) and
--      lose the "CA" state default. Codes stay unique per group, as script 46 made them.
--   4. Three helpers: client_of_building(), client_setting(), today_at().
--   5. Every place that looked a location up by its CODE ALONE now uses the location ID:
--      badge_cards, import_roster, appointment_conflicts, v_certifications, v_person_status.
--      Views and functions also return the location ID so screens can compare IDs.
--   6. Term, alert days, card lines and override-allowed are read from the account that owns
--      the location (tg_eval_issue_cert, v_certifications, v_person_status, badge_cards,
--      override_eval).
--   7. "Today" checks use the time zone of the location involved instead of Pacific time
--      (save_appointment, reschedule_group, respond_appointment, respond_group_some,
--      save_evals, correct_eval, record_paper_test, employee status date).
--   8. The B28 rule is removed from import_roster. import_roster now takes an optional
--      account (client) argument.
--
-- WHAT THIS DOES NOT CHANGE
--   No table or column is dropped. No row is deleted. Existing data keeps working:
--   the current account keeps its groups, locations, codes, badge text and 3-year term.
--   Row-level security stays on. Nothing is granted to the anonymous role.
--   Password expiry (password_status) still counts days in Pacific time, because a login
--   has no location. This is listed in the deviations list.
--
-- Safe to run more than once. Run R1 first. Run R3 after this script.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Accounts: code and overrides
-- ---------------------------------------------------------------------------
alter table public.clients add column if not exists code text;
alter table public.clients add column if not exists cert_term_years integer;
alter table public.clients add column if not exists alert_days integer;
alter table public.clients add column if not exists max_card_lines integer;
alter table public.clients add column if not exists card_title text;
alter table public.clients add column if not exists card_legal_text text;
alter table public.clients add column if not exists logo_path text;
alter table public.clients add column if not exists override_enabled boolean;

do $$
declare r record; v_base text; v_code text; v_n int;
begin
  for r in select id, name from public.clients where code is null order by created_at, name loop
    v_base := left(upper(regexp_replace(r.name, '[^A-Za-z0-9]', '', 'g')), 3);
    if length(v_base) < 2 then v_base := 'ACC'; end if;
    v_code := v_base; v_n := 1;
    while exists (select 1 from public.clients c where upper(c.code) = v_code) loop
      v_n := v_n + 1; v_code := v_base || v_n::text;
    end loop;
    update public.clients set code = v_code where id = r.id;
  end loop;
end $$;

alter table public.clients alter column code set not null;
create unique index if not exists clients_code_key on public.clients (upper(code));

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clients_code_format') then
    alter table public.clients add constraint clients_code_format check (code ~ '^[A-Z0-9]{2,8}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clients_term_check') then
    alter table public.clients add constraint clients_term_check check (cert_term_years is null or cert_term_years between 1 and 10);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clients_alert_check') then
    alter table public.clients add constraint clients_alert_check check (alert_days is null or alert_days between 0 and 365);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clients_lines_check') then
    alter table public.clients add constraint clients_lines_check check (max_card_lines is null or max_card_lines between 1 and 30);
  end if;
end $$;

-- Codes are stored in capitals.
create or replace function public.tg_client_code() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  new.code := upper(trim(new.code));
  return new;
end $$;
drop trigger if exists client_code on public.clients;
create trigger client_code before insert or update of code on public.clients for each row execute function public.tg_client_code();

-- ---------------------------------------------------------------------------
-- 2. Groups (campuses): time zone, required account, unique per account
-- ---------------------------------------------------------------------------
alter table public.campuses add column if not exists timezone text not null default 'America/Los_Angeles';
alter table public.campuses alter column client_name drop default;

create or replace function public.tg_campus_timezone() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if not exists (select 1 from pg_timezone_names z where z.name = new.timezone) then
    raise exception 'Time zone "%" is not valid. Use a name like America/Chicago.', new.timezone;
  end if;
  return new;
end $$;
drop trigger if exists campus_timezone on public.campuses;
create trigger campus_timezone before insert or update of timezone on public.campuses for each row execute function public.tg_campus_timezone();

-- Fill the account on any group that only has a name (the existing trigger does this on update)
update public.campuses set client_name = client_name where client_id is null;
do $$ begin
  if exists (select 1 from public.campuses where client_id is null) then
    raise exception 'Some groups have no account. Set the account on these groups, then run this script again: %',
      (select string_agg(name, ', ') from public.campuses where client_id is null);
  end if;
end $$;
alter table public.campuses alter column client_id set not null;

alter table public.campuses drop constraint if exists campuses_name_key;
create unique index if not exists campuses_client_name on public.campuses (client_id, lower(name));

-- ---------------------------------------------------------------------------
-- 3. Locations (buildings): account on every row, no state default
-- ---------------------------------------------------------------------------
alter table public.buildings add column if not exists client_id uuid references public.clients(id);
alter table public.buildings alter column state drop default;

update public.buildings b set client_id = c.client_id from public.campuses c where c.id = b.campus_id and b.client_id is distinct from c.client_id;
alter table public.buildings alter column client_id set not null;
create index if not exists buildings_client_id_idx on public.buildings (client_id);

create or replace function public.tg_building_client() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  select client_id into new.client_id from campuses where id = new.campus_id;
  return new;
end $$;
drop trigger if exists building_client on public.buildings;
create trigger building_client before insert or update of campus_id on public.buildings for each row execute function public.tg_building_client();

create or replace function public.tg_campus_client_moved() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.client_id is distinct from old.client_id then
    update buildings set client_id = new.client_id where campus_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists campus_client_moved on public.campuses;
create trigger campus_client_moved after update of client_id on public.campuses for each row execute function public.tg_campus_client_moved();

-- ---------------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------------
create or replace function public.client_of_building(p_building uuid) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select client_id from buildings where id = p_building
$$;

-- The account's value for a setting, or the Kimco-wide value when the account has none.
-- Keys: cert_term_years, alert_days, max_card_lines, card_title, card_legal_text, logo_path, override_enabled.
create or replace function public.client_setting(p_building uuid, p_key text) returns text
language sql stable security definer set search_path to 'public' as $$
  select case p_key
    when 'cert_term_years'  then coalesce(cl.cert_term_years, s.cert_term_years)::text
    when 'alert_days'       then coalesce(cl.alert_days, s.alert_days)::text
    when 'max_card_lines'   then coalesce(cl.max_card_lines, s.max_card_lines)::text
    when 'card_title'       then coalesce(cl.card_title, s.card_title)
    when 'card_legal_text'  then coalesce(cl.card_legal_text, s.card_legal_text)
    when 'logo_path'        then coalesce(cl.logo_path, s.logo_path)
    when 'override_enabled' then coalesce(cl.override_enabled, s.override_enabled)::text
    else null
  end
  from app_settings s
  left join buildings b on b.id = p_building
  left join campuses c on c.id = b.campus_id
  left join clients cl on cl.id = c.client_id
  where s.id = 1
$$;

-- Today's date at the location. The time zone belongs to the location's group.
create or replace function public.today_at(p_building uuid) returns date
language sql stable security definer set search_path to 'public' as $$
  select (now() at time zone coalesce((select c.timezone from buildings b join campuses c on c.id = b.campus_id where b.id = p_building), 'UTC'))::date
$$;

-- True unless a Client login is looking at a location outside its own account.
-- Used to hide another account's home location from a Client login.
create or replace function public.can_show_building(p_building uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select app_role() is distinct from 'client' or p_building in (select my_building_ids())
$$;

revoke all on function public.client_of_building(uuid), public.client_setting(uuid, text), public.today_at(uuid), public.can_show_building(uuid) from public, anon;
grant execute on function public.client_of_building(uuid), public.client_setting(uuid, text), public.today_at(uuid), public.can_show_building(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Stop forcing Pacific time inside functions (they use today_at(location) below)
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.save_appointment(uuid, uuid, uuid, uuid, date, time without time zone, integer, uuid[], text, uuid)',
    'public.reschedule_group(uuid, uuid, date, time without time zone, integer)',
    'public.respond_appointment(uuid, text, text, date, time without time zone)',
    'public.respond_group_some(uuid, uuid[], text, text, date, time without time zone, boolean)',
    'public.save_evals(uuid, uuid, uuid, date, jsonb, text, uuid, uuid)',
    'public.correct_eval(uuid, uuid, uuid, uuid, date, boolean, text)',
    'public.record_paper_test(uuid, uuid, uuid, uuid, date, boolean, numeric, text)',
    'public.tg_employee_status()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('alter function %s reset timezone', f);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Functions that now use the location's date and the account's settings
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.save_appointment(p_id uuid, p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_configs uuid[], p_notes text, p_cert_type uuid) RETURNS uuid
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
  if p_id is null and p_date < today_at(p_building) then raise exception 'The date cannot be in the past.'; end if;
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

CREATE OR REPLACE FUNCTION public.reschedule_group(p_group uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r record; n int := 0; v_first uuid; v_emp uuid; v_old_eval uuid; v_new_eval uuid; v_name text; v_err text;
begin
  if perm('schedule') < 1 or app_role() = 'client' then raise exception 'Your login does not have permission to schedule evals.'; end if;
  if p_date is null or p_time is null then raise exception 'Pick a date and time.'; end if;
  if p_date < today_at((select a.building_id from appointments a where a.group_id = p_group limit 1)) then raise exception 'The date cannot be in the past.'; end if;
  perform set_config('app.quiet_notify', 'on', true);
  for r in select a.* from appointments a
           where a.group_id = p_group and a.status in ('requested','accepted','proposed') order by a.created_at for update loop
    select first_name || ' ' || last_name into v_name from employees where id = r.employee_id and can_see_employee(r.employee_id);
    begin
      perform save_appointment(r.id, r.employee_id, r.building_id, p_evaluator, p_date, p_time, p_duration, r.config_ids, r.notes, r.cert_type_id);
    exception when others then
      get stacked diagnostics v_err = message_text;
      raise exception '%: %', coalesce(v_name, 'One person'), v_err;
    end;
    n := n + 1; v_first := coalesce(v_first, r.id); v_emp := coalesce(v_emp, r.employee_id);
    v_old_eval := coalesce(v_old_eval, r.evaluator_id);
  end loop;
  perform set_config('app.quiet_notify', 'off', true);
  if n = 0 then raise exception 'This group eval has no open appointments.'; end if;
  select user_id into v_new_eval from evaluators where id = p_evaluator;
  if v_old_eval is distinct from p_evaluator then
    perform notify_users(array[(select user_id from evaluators where id = v_old_eval)], 'canceled', v_first, v_emp,
      'Group eval moved to another evaluator: ' || group_label(p_group), null, jsonb_build_object('group_id', p_group));
    perform notify_users(array[v_new_eval], 'request', v_first, v_emp, 'New group eval request: ' || group_label(p_group), null,
      jsonb_build_object('group_id', p_group, 'status', 'requested'));
  else
    perform notify_users(array[v_new_eval], 'updated', v_first, v_emp, 'Group eval changed: ' || group_label(p_group), null,
      jsonb_build_object('group_id', p_group, 'status', 'requested'));
  end if;
  return n;
end $$;

CREATE OR REPLACE FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text DEFAULT NULL::text, p_date date DEFAULT NULL::date, p_time time without time zone DEFAULT NULL::time without time zone) RETURNS void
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
    if p_date < today_at(v.building_id) then raise exception 'The new date cannot be in the past.'; end if;
    v_note := reason_check('propose', p_note, false, 'the new time');
    update appointments set status = 'proposed', proposed_date = p_date, proposed_time = p_time, status_note = v_note,
           status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_action = 'no_show' then
    -- Added in file 37: the assigned Certifier (or Admin) marks that the person did not show up.
    -- The existing notify trigger tells the staff member who scheduled it, so they can reschedule.
    if not v_is_eval then raise exception 'Only the assigned evaluator can mark a no-show.'; end if;
    if v.status not in ('requested','accepted','proposed') then raise exception 'This appointment cannot be marked as a no-show now.'; end if;
    if v.appt_date > today_at(v.building_id) then raise exception 'A no-show can only be marked on or after the eval date.'; end if;
    update appointments set status = 'no_show', status_note = nullif(trim(coalesce(p_note, '')), ''), proposed_date = null, proposed_time = null,
           status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  else
    raise exception 'That action is not available for this appointment right now.';
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.save_evals(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text DEFAULT NULL::text, p_cert_type uuid DEFAULT NULL::uuid, p_appt uuid DEFAULT NULL::uuid) RETURNS TABLE(config_id uuid, passed boolean, certification_id uuid, expires_on date)
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$            -- runs as the user: security rules apply
declare it jsonb; v_eval uuid; v_ids uuid[] := '{}';
begin
  if public.perm('evals') < 1 then raise exception 'Your login does not have permission to record evals.'; end if;
  if p_cert_type is null or not exists (select 1 from public.cert_types where id = p_cert_type and active) then
    raise exception 'Pick the certification type.'; end if;
  if p_eval_date > today_at(p_building) then raise exception 'Eval date cannot be in the future.'; end if;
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

CREATE OR REPLACE FUNCTION public.correct_eval(p_eval uuid, p_building uuid, p_config uuid, p_evaluator uuid, p_eval_date date, p_passed boolean, p_reason text) RETURNS uuid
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
  if p_eval_date is null or p_eval_date > today_at(p_building) then raise exception 'Eval date cannot be in the future.'; end if;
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

CREATE OR REPLACE FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) RETURNS uuid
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
  if p_test_date is null or p_test_date > today_at(p_building) then raise exception 'The test date cannot be in the future.'; end if;
  if p_passed is null then raise exception 'Mark the test as passed or failed.'; end if;
  if p_score is not null and (p_score < 0 or p_score > 100) then raise exception 'Score must be between 0 and 100.'; end if;
  -- Added in file 38
  if test_upload_mode(p_building) = 'at_eval' then
    raise exception 'This customer requires the test file to be uploaded at the eval. Use Upload test.'; end if;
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

CREATE OR REPLACE FUNCTION public.tg_employee_status() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.status is distinct from old.status then
    new.status_date := coalesce(nullif(new.status_date, old.status_date), today_at(new.home_building_id));
  end if;
  return new;
end $$;

CREATE OR REPLACE FUNCTION public.tg_eval_issue_cert() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_new uuid;
begin
  if new.passed and new.override_id is not null then
    insert into certifications (employee_id, eval_id, config_id, building_id, issued_on, expires_on, voided_at, void_reason, override_id)
    values (new.employee_id, new.id, new.config_id, new.building_id, new.eval_date,
            (new.eval_date + make_interval(years => client_setting(new.building_id, 'cert_term_years')::int))::date, now(), 'Pending approval', new.override_id);
    return new;
  end if;
  if new.passed then
    insert into certifications (employee_id, eval_id, config_id, building_id, issued_on, expires_on)
    values (new.employee_id, new.id, new.config_id, new.building_id, new.eval_date,
            (new.eval_date + make_interval(years => client_setting(new.building_id, 'cert_term_years')::int))::date)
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

CREATE OR REPLACE FUNCTION public.override_eval(p_employee uuid, p_building uuid, p_evaluator uuid, p_eval_date date, p_items jsonb, p_notes text, p_cert_type uuid, p_appt uuid, p_reason text, p_password text) RETURNS TABLE(config_id uuid, passed boolean, certification_id uuid, expires_on date)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid; v_missing text[]; v_reason text := trim(coalesce(p_reason, '')); v_emp text;
begin
  if not coalesce(client_setting(p_building, 'override_enabled')::boolean, false) then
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

-- appointment_conflicts now also returns the location ID. The screen compares IDs, not codes (D2).
drop function if exists public.appointment_conflicts(uuid, date, time without time zone, integer, uuid);
create function public.appointment_conflicts(p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_ignore uuid default null)
returns table(id uuid, appt_time time without time zone, duration_min integer, employee text, building text, status text, building_id uuid, group_name text)
language sql stable security definer set search_path to 'public' as $$
  select a.id, a.appt_time, a.duration_min, e.first_name || ' ' || e.last_name, b.code, a.status, b.id, c.name
  from appointments a join employees e on e.id = a.employee_id join buildings b on b.id = a.building_id join campuses c on c.id = b.campus_id
  where a.evaluator_id = p_evaluator and a.appt_date = p_date
    and a.status in ('requested','accepted','proposed')
    and (p_ignore is null or a.id <> p_ignore)
    and a.appt_time < p_time + make_interval(mins => p_duration)
    and p_time < a.appt_time + make_interval(mins => a.duration_min)
    and (public.perm('schedule') >= 1 or public.perm('calendar') >= 1 or p_evaluator in (select public.my_evaluator_ids()))
  order by a.appt_time
$$;
revoke all on function public.appointment_conflicts(uuid, date, time without time zone, integer, uuid) from public, anon;
grant execute on function public.appointment_conflicts(uuid, date, time without time zone, integer, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Views: location ID and account carried through; dates and alert days per account
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_certifications WITH (security_invoker='true') AS
 SELECT ce.id AS certification_id,
    em.id AS employee_id,
    em.bullhorn_id,
    em.first_name,
    em.last_name,
    em.status AS employee_status,
    CASE WHEN public.can_show_building(em.home_building_id) THEN hb.code END AS home_building,
    CASE WHEN public.can_show_building(em.home_building_id) THEN hc.name END AS home_campus,
    bu.code AS cert_building,
    cc.name AS cert_campus,
    e.equipment_type,
    e.brand,
    e.attachment,
    e.power_train,
    e.sort_order,
    ce.issued_on,
    ce.expires_on,
    (ce.expires_on - public.today_at(ce.building_id)) AS days_left,
        CASE
            WHEN ((ce.override_id IS NOT NULL) AND (ce.voided_at IS NOT NULL) AND (ce.void_reason = 'Pending approval'::text)) THEN 'Pending approval'::text
            WHEN (ce.voided_at IS NOT NULL) THEN 'Void'::text
            WHEN (ce.superseded_by IS NOT NULL) THEN 'Superseded'::text
            WHEN (ce.expires_on <= public.today_at(ce.building_id)) THEN 'Expired'::text
            WHEN ((ce.expires_on - public.today_at(ce.building_id)) <= (public.client_setting(ce.building_id, 'alert_days'))::integer) THEN 'Expiring'::text
            ELSE 'Active'::text
        END AS status,
    ev.full_name AS evaluator,
    ce.void_reason,
    ce.bullhorn_cert_id,
    ce.bullhorn_synced_at,
    ce.override_id,
    bu.id AS cert_building_id,
    cc.id AS cert_campus_id,
    cc.client_id AS cert_client_id,
    CASE WHEN public.can_show_building(em.home_building_id) THEN em.home_building_id END AS home_building_id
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

CREATE OR REPLACE VIEW public.v_person_status WITH (security_invoker='true') AS
 WITH act AS (
         SELECT v.employee_id,
            min(v.issued_on) AS first_eval,
            min(v.expires_on) AS expires_on,
            count(*) AS lines,
            count(DISTINCT v.cert_building_id) AS bldgs,
            string_agg(DISTINCT v.cert_building, ', '::text) AS bldg_list,
            bool_or((v.status = 'Expiring'::text)) AS any_expiring,
            array_agg(DISTINCT v.cert_building_id) AS bldg_ids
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
    CASE WHEN public.can_show_building(e.home_building_id) THEN b.code END AS building,
    CASE WHEN public.can_show_building(e.home_building_id) THEN c.name END AS campus,
    (e.photo_path IS NOT NULL) AS has_photo,
    (wt.employee_id IS NOT NULL) AS has_test,
    a.first_eval,
    a.expires_on,
    (a.expires_on - public.today_at(e.home_building_id)) AS days_left,
    COALESCE(a.lines, (0)::bigint) AS active_lines,
    COALESCE(a.bldgs, (0)::bigint) AS cert_buildings,
    a.bldg_list,
    COALESCE(xp.expired_lines, (0)::bigint) AS expired_lines,
        CASE
            WHEN (COALESCE(a.lines, (0)::bigint) = 0) THEN 'No active certs'::text
            WHEN COALESCE(a.any_expiring, false) THEN 'Recert due'::text
            ELSE 'Current'::text
        END AS cert_status,
    lp.last_printed,
    a.bldg_ids AS cert_building_ids,
    CASE WHEN public.can_show_building(e.home_building_id) THEN e.home_building_id END AS home_building_id
   FROM (((((((public.employees e
     JOIN public.buildings b ON ((b.id = e.home_building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     CROSS JOIN public.app_settings s)
     LEFT JOIN act a ON ((a.employee_id = e.id)))
     LEFT JOIN xp ON ((xp.employee_id = e.id)))
     LEFT JOIN lp ON ((lp.employee_id = e.id)))
     LEFT JOIN wt ON ((wt.employee_id = e.id)));

create or replace view public.v_overrides with (security_invoker = on) as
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
          WHERE (x.override_id = o.id)) AS equipment,
    b.id AS building_id
   FROM ((((public.eval_overrides o
     JOIN public.employees e ON ((e.id = o.employee_id)))
     JOIN public.buildings b ON ((b.id = o.building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     LEFT JOIN public.evaluators v ON ((v.id = o.evaluator_id)))
  WHERE (( SELECT public.is_admin() AS is_admin) OR (o.requested_by = ( SELECT auth.uid() AS uid)));

-- ---------------------------------------------------------------------------
-- 8. import_roster: no B28 rule, optional account argument (R-322, D10)
-- ---------------------------------------------------------------------------
drop function if exists public.import_roster(jsonb, boolean);

CREATE OR REPLACE FUNCTION public.import_roster(p_rows jsonb, p_commit boolean DEFAULT false, p_client uuid DEFAULT NULL::uuid) RETURNS TABLE(row_no integer, eid text, employee_name text, building text, action text, message text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  r          record;
  v_eid      bigint;
  v_first    text;
  v_last     text;
  v_bcode    text;
  v_grp      text;
  v_n        int;
  v_agency   text;
  v_bld      buildings%rowtype;
  v_ag       uuid;
  v_emp      employees%rowtype;
  v_names    int;
  v_lastrow  int;
  v_action   text;
  v_msg      text;
  v_changes  text[];
  v_client   uuid;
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
         nullif(upper(trim(coalesce(x->>'agency',''))), '')       as agency,
         nullif(upper(trim(coalesce(x->>'group',''))), '')        as grp,
         nullif(upper(trim(coalesce(x->>'account',''))), '')      as acct
  from jsonb_array_elements(p_rows) x;

  for r in select * from _in order by 1 loop
    v_action := null; v_msg := null; v_changes := '{}';
    v_first := r.first_name; v_last := r.last_name; v_bcode := r.bcode; v_grp := r.grp;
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

    -- Account: picked on the screen, or given on the row (code or name)
    v_client := p_client;
    if v_action is null and r.acct is not null then
      select cl.id into v_client from clients cl where upper(cl.code) = r.acct or upper(cl.name) = r.acct;
      if v_client is null then
        v_action := 'error'; v_msg := format('Account %s is not set up.', r.acct);
      elsif p_client is not null and v_client <> p_client then
        v_action := 'error'; v_msg := 'This row is for a different account than the one you picked.';
      end if;
    end if;

    -- Required fields
    if v_action is null and (v_first is null or v_last is null) then
      v_action := 'error'; v_msg := 'First and last name are required.';
    end if;

    -- Building
    if v_action is null then
      if v_bcode is null then
        v_action := 'error'; v_msg := 'Location is required.';
      else
        select count(*) into v_n from buildings b join campuses c on c.id = b.campus_id
         where upper(b.code) = v_bcode and b.active and (v_grp is null or upper(c.name) = v_grp) and (v_client is null or c.client_id = v_client);
        if v_n > 1 then
          v_action := 'error'; v_msg := format('Location %s is in more than one group (%s). Pick the account first, or add an Account or Group column to the file.', v_bcode,
            (select string_agg(c.name, ', ' order by c.name) from buildings b join campuses c on c.id = b.campus_id where upper(b.code) = v_bcode and b.active and (v_client is null or c.client_id = v_client)));
        else
          select b.* into v_bld from buildings b join campuses c on c.id = b.campus_id
           where upper(b.code) = v_bcode and b.active and (v_grp is null or upper(c.name) = v_grp) and (v_client is null or c.client_id = v_client);
        end if;
        if v_action is not null then
          null;
        elsif v_bld.id is null then
          v_action := 'error'; v_msg := format('Location %s%s is not set up. Add it in Accounts and locations first.', v_bcode, coalesce(' in group ' || v_grp, ''));
        elsif not can_see_campus(v_bld.campus_id) then
          v_action := 'error'; v_msg := format('You do not have access to location %s.', v_bcode);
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

revoke all on function public.import_roster(jsonb, boolean, uuid) from public, anon;
grant execute on function public.import_roster(jsonb, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. badge_cards: one card per location ID, per-account dates, text and line limit (D1, R-303, R-312)
--    Card number: FL-{EID}-{account code}-{location code}[-part]. The location ID decides the card,
--    the code is only shown. New columns are added at the end.
-- ---------------------------------------------------------------------------
drop function if exists public.badge_cards(uuid);
create function public.badge_cards(p_employee uuid)
returns table(card_index integer, card_count integer, card_no text, building text, location text, issued_on date, expires_on date,
              instructor text, lines jsonb, building_id uuid, client_id uuid, client_code text, group_name text,
              card_title text, card_legal_text text, logo_path text, max_lines integer)
language sql stable set search_path to 'public' as $$
  with c as (
    select * from v_certifications
    where employee_id = p_employee and status in ('Active','Expiring')
      and (public.perm('certificate') >= 1 or public.perm('badges') >= 1)
  ),
  per_client as (
    select cert_client_id, min(issued_on) as first_eval, min(expires_on) as exp from c group by cert_client_id
  ),
  n as (
    select c.*,
           greatest(1, coalesce(public.client_setting(c.cert_building_id, 'max_card_lines')::int, 8)) as m,
           (row_number() over (partition by c.cert_building_id order by c.sort_order, c.equipment_type, c.brand, c.attachment, c.power_train) - 1)::int as i,
           count(*) over (partition by c.cert_building_id)::int as bcount
    from c
  ),
  cards as (
    select n.cert_building_id as bid,
           max(n.cert_client_id::text)::uuid as cid,
           max(n.cert_building) as bcode,
           max(n.m) as m,
           (n.i / n.m) + 1 as part,
           ceil(max(n.bcount)::numeric / max(n.m))::int as parts,
           (array_agg(n.evaluator order by n.issued_on desc))[1] as instructor,
           jsonb_agg(jsonb_build_object('type', n.equipment_type, 'brand', n.brand, 'attachment', n.attachment,
                     'power', n.power_train, 'eval_date', n.issued_on, 'expires_on', n.expires_on,
                     'buildings', n.cert_building, 'building_id', n.cert_building_id)
                     order by n.i) as lines
    from n
    group by n.cert_building_id, (n.i / n.m)
  )
  select (row_number() over (order by cl.code, k.bcode, k.bid, k.part))::int,
         (count(*) over ())::int,
         'FL-' || e.bullhorn_id || '-' || cl.code || '-' || k.bcode || case when k.parts > 1 then '-' || k.part else '' end,
         k.bcode,
         bu.street || ', ' || bu.city || ', ' || bu.state || ' ' || bu.zip,
         p.first_eval,
         p.exp,
         k.instructor,
         k.lines,
         k.bid,
         cl.id,
         cl.code,
         cp.name,
         public.client_setting(k.bid, 'card_title'),
         public.client_setting(k.bid, 'card_legal_text'),
         public.client_setting(k.bid, 'logo_path'),
         k.m::int
  from cards k
  join buildings bu on bu.id = k.bid
  join campuses cp on cp.id = bu.campus_id
  join clients cl on cl.id = cp.client_id
  join per_client p on p.cert_client_id = cl.id
  join employees e on e.id = p_employee
  order by cl.code, k.bcode, k.bid, k.part
$$;
revoke all on function public.badge_cards(uuid) from public, anon;
grant execute on function public.badge_cards(uuid) to authenticated;

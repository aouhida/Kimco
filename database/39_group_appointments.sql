-- 39_group_appointments.sql
-- Lets staff schedule several people in one eval (a "group eval").
--
-- What it changes (plain words):
--   1. Appointments get a group link (group_id). Each person still has their own appointment,
--      cert type, equipment, status and results. People in the same eval share the group link.
--   2. New save_group_appointment: staff schedule 2 or more people at once, same building,
--      Certifier, date and time. All the usual checks run for each person. If any person
--      fails a check, nothing is saved, and the message names that person.
--   3. New respond_group: the Certifier accepts, declines or proposes a new time once for the
--      whole group, and staff can accept a proposed time once for the whole group.
--   4. One inbox notice per group instead of one per person (group saves and group answers only).
--   5. The appointments view (v_appointments) shows the group link. Same rows, same security.
--
-- What it does not change: security rules (row-level security), single-person appointments,
-- or any existing record. Nothing is deleted.
--
-- Safe to run more than once.

-- 1. Group link
alter table public.appointments add column if not exists group_id uuid;
create index if not exists appointments_group_idx on public.appointments (group_id) where group_id is not null;

-- 2. View: same as file 35, plus group_id at the end
create or replace view public.v_appointments with (security_invoker = on) as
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
          WHERE (m.appointment_id = a.id)) AS message_count,
    a.group_id
   FROM (((((public.appointments a
     JOIN public.employees e ON ((e.id = a.employee_id)))
     JOIN public.buildings b ON ((b.id = a.building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     JOIN public.evaluators v ON ((v.id = a.evaluator_id)))
     LEFT JOIN public.cert_types ct ON ((ct.id = a.cert_type_id)))
  WHERE ((( SELECT public.app_role() AS app_role) IS NOT NULL) AND (( SELECT public.app_role() AS app_role) <> 'client'::text) AND ((((( SELECT public.perm('calendar'::text) AS perm) >= 1) OR (( SELECT public.perm('schedule'::text) AS perm) >= 1)) AND (a.employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids))) OR (a.evaluator_id IN ( SELECT public.my_evaluator_ids() AS my_evaluator_ids))));



-- 3. Notices: same as before, but quiet while a group save or group answer is running
CREATE OR REPLACE FUNCTION public.tg_appt_notify() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_eval uuid; v_old_eval uuid; v_lbl text := appt_label(new.id); v_ct text;
        v_data jsonb; v_moved boolean;
begin
  -- Added in file 39: group saves and group answers send one notice for the whole group instead.
  if coalesce(current_setting('app.quiet_notify', true), '') = 'on' then return new; end if;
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

-- Short label for a group: "Group eval, 3 people · B18 · Dec 4 9:00 AM"
CREATE OR REPLACE FUNCTION public.group_label(p_group uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select 'Group eval, ' || count(*) || ' people · ' || min(b.code) || ' · '
         || to_char(min(a.appt_date), 'Mon FMDD') || ' ' || to_char(min(a.appt_time), 'FMHH12:MI AM')
  from appointments a join buildings b on b.id = a.building_id
  where a.group_id = p_group and a.status in ('requested','accepted','proposed')
$$;
revoke all on function public.group_label(uuid) from public;
grant execute on function public.group_label(uuid) to authenticated;

-- 4. Schedule a group. p_people = [{"employee": uuid, "cert_type": uuid, "configs": [uuid, ...]}, ...]
CREATE OR REPLACE FUNCTION public.save_group_appointment(p_people jsonb, p_building uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_group uuid := gen_random_uuid(); p jsonb; v_id uuid; v_first uuid; v_emp uuid; v_name text; v_names text[] := '{}'; v_eval uuid; v_err text;
begin
  if jsonb_typeof(p_people) <> 'array' or jsonb_array_length(p_people) < 2 then
    raise exception 'Add at least 2 people for a group eval.'; end if;
  if jsonb_array_length(p_people) > 12 then raise exception 'A group eval can have up to 12 people.'; end if;
  if (select count(distinct x->>'employee') from jsonb_array_elements(p_people) x) <> jsonb_array_length(p_people) then
    raise exception 'The same person is in the group twice.'; end if;
  perform set_config('app.quiet_notify', 'on', true);
  for p in select * from jsonb_array_elements(p_people) loop
    v_emp := (p->>'employee')::uuid;
    select first_name || ' ' || last_name into v_name from employees where id = v_emp and can_see_employee(v_emp);
    begin
      v_id := save_appointment(null, v_emp, p_building, p_evaluator, p_date, p_time, p_duration,
                coalesce((select array_agg(c::uuid) from jsonb_array_elements_text(coalesce(p->'configs', '[]')) c), '{}'),
                p_notes, nullif(p->>'cert_type', '')::uuid);
    exception when others then
      get stacked diagnostics v_err = message_text;
      raise exception '%: %', coalesce(v_name, 'One person'), v_err;
    end;
    update appointments set group_id = v_group where id = v_id;
    v_first := coalesce(v_first, v_id); v_names := v_names || v_name;
  end loop;
  perform set_config('app.quiet_notify', 'off', true);
  select user_id into v_eval from evaluators where id = p_evaluator;
  perform notify_users(array[v_eval], 'request', v_first, null, 'New group eval request: ' || group_label(v_group),
    array_to_string(v_names, ', '), jsonb_build_object('group_id', v_group, 'status', 'requested'));
  return v_group;
end $$;
revoke all on function public.save_group_appointment(jsonb, uuid, uuid, date, time without time zone, integer, text) from public;
grant execute on function public.save_group_appointment(jsonb, uuid, uuid, date, time without time zone, integer, text) to authenticated;

-- 5. Answer for the whole group: accept, decline or propose (same rules as respond_appointment, per person)
CREATE OR REPLACE FUNCTION public.respond_group(p_group uuid, p_action text, p_note text DEFAULT NULL::text, p_date date DEFAULT NULL::date, p_time time without time zone DEFAULT NULL::time without time zone) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r record; n int := 0; v_first uuid; v_emp uuid; v_eval uuid; v_staff uuid[] := '{}'; v_lbl text; v_after text;
begin
  if p_action not in ('accept', 'decline', 'propose') then raise exception 'That action is not available for a group eval.'; end if;
  v_lbl := group_label(p_group);
  if v_lbl is null or not exists (select 1 from appointments where group_id = p_group and status in ('requested','accepted','proposed')) then
    raise exception 'This group eval has no open appointments.'; end if;
  perform set_config('app.quiet_notify', 'on', true);
  for r in select a.id, a.employee_id, a.evaluator_id, a.requested_by, a.status from appointments a
           where a.group_id = p_group and a.status in ('requested','accepted','proposed') order by a.created_at for update loop
    continue when p_action = 'accept' and r.status = 'accepted';
    perform respond_appointment(r.id, p_action, p_note, p_date, p_time);
    n := n + 1; v_first := coalesce(v_first, r.id); v_emp := coalesce(v_emp, r.employee_id);
    v_staff := v_staff || r.requested_by;
    select user_id into v_eval from evaluators where id = r.evaluator_id;
  end loop;
  perform set_config('app.quiet_notify', 'off', true);
  if n = 0 then raise exception 'Everyone in this group eval is already accepted.'; end if;
  v_after := case when p_action = 'propose' then ' → ' || to_char(p_date, 'Mon FMDD') || ' ' || to_char(p_time, 'FMHH12:MI AM') else '' end;
  perform notify_users(case when p_action = 'accept' then v_staff || v_eval else v_staff end,
    case p_action when 'accept' then 'accepted' when 'decline' then 'declined' else 'proposed' end,
    v_first, v_emp,
    case p_action when 'accept' then 'Accepted: ' when 'decline' then 'Declined: ' else 'New time proposed: ' end || v_lbl || v_after,
    nullif(trim(coalesce(p_note, '')), ''),
    jsonb_build_object('group_id', p_group, 'count', n));
  return n;
end $$;
revoke all on function public.respond_group(uuid, text, text, date, time without time zone) from public;
grant execute on function public.respond_group(uuid, text, text, date, time without time zone) to authenticated;

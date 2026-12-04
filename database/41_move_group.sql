-- 41_move_group.sql
-- Lets staff move a whole group eval (new date, time, length or Certifier) in one step.
--
-- What it changes (plain words):
--   New reschedule_group: moves every open person in a group eval together. Each person keeps
--   their own building, cert type, equipment and notes. All the usual scheduling checks run for
--   each person (same as Change), including the Certifier campus check from file 40.
--   If any person fails a check, nothing moves, and the message names that person.
--   The Certifier gets one "Group eval changed" note instead of one per person.
--
-- What it does not change: tables, security rules (row-level security), or any existing record
-- until staff use it. Nothing is deleted.
--
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.reschedule_group(p_group uuid, p_evaluator uuid, p_date date, p_time time without time zone, p_duration integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r record; n int := 0; v_first uuid; v_emp uuid; v_old_eval uuid; v_new_eval uuid; v_name text; v_err text;
begin
  if perm('schedule') < 1 or app_role() = 'client' then raise exception 'Your login does not have permission to schedule evals.'; end if;
  if p_date is null or p_time is null then raise exception 'Pick a date and time.'; end if;
  if p_date < current_date then raise exception 'The date cannot be in the past.'; end if;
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
revoke all on function public.reschedule_group(uuid, uuid, date, time without time zone, integer) from public;
grant execute on function public.reschedule_group(uuid, uuid, date, time without time zone, integer) to authenticated;

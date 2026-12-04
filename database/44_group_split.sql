-- 44_group_split.sql
-- Lets a Certifier propose a new time for, or decline, only some people in a group eval.
--
-- Example: Billy and Simon are in one group eval. The Certifier can only do Billy today.
-- They propose a new time for Simon only. Simon leaves the group and shows "New time proposed".
-- Billy stays at the original time. If Billy was still "Requested", he can be accepted in the same step.
--
-- What it changes (plain words):
--   1. New respond_group_some(group, people, action, note, date, time, accept the others):
--        - action is "propose" (new time) or "decline".
--        - Only the picked people get the new time or the decline. They leave the group.
--          If 2 or more are picked, they stay together as their own new group.
--        - "Accept the others": everyone left in the group who is still Requested gets accepted.
--        - Same rules as before: only the assigned Certifier (or Admin) can do this, a decline
--          needs a reason, and the new date can't be in the past.
--        - Staff get one inbox notice for the move, and one for the people accepted.
--      If every open person is picked, it works exactly like the whole-group buttons (file 39).
--
-- What it does not change: security rules (row-level security), the whole-group buttons,
-- single-person evals, or any existing record. Nothing is deleted.
--
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.respond_group_some(p_group uuid, p_appts uuid[], p_action text, p_note text DEFAULT NULL::text,
    p_date date DEFAULT NULL::date, p_time time without time zone DEFAULT NULL::time without time zone, p_accept_rest boolean DEFAULT false) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    SET timezone TO 'America/Los_Angeles'
    AS $$
declare r record; n int := 0; k int := 0; v_open int; v_new uuid; v_first uuid; v_emp uuid; v_rest_first uuid; v_rest_emp uuid;
        v_eval uuid; v_staff uuid[] := '{}'; v_names text; v_rest_names text; v_where text; v_after text;
begin
  if p_action not in ('decline', 'propose') then raise exception 'Pick Propose new time or Decline.'; end if;
  if p_appts is null or cardinality(p_appts) = 0 then raise exception 'Check at least one person.'; end if;
  select count(*) into v_open from appointments where group_id = p_group and status in ('requested','accepted','proposed');
  if v_open = 0 then raise exception 'This group eval has no open appointments.'; end if;
  if exists (select 1 from unnest(p_appts) x where not exists (
       select 1 from appointments a where a.id = x and a.group_id = p_group and a.status in ('requested','accepted','proposed'))) then
    raise exception 'Someone you checked is no longer open in this group eval. Close and open it again.'; end if;

  -- Everyone picked: same as the whole-group button
  if (select count(distinct x) from unnest(p_appts) x) = v_open then
    return respond_group(p_group, p_action, p_note, p_date, p_time);
  end if;

  if cardinality(p_appts) >= 2 then v_new := gen_random_uuid(); end if;
  select min(b.code) || ' · ' || to_char(min(a.appt_date), 'Mon FMDD') || ' ' || to_char(min(a.appt_time), 'FMHH12:MI AM') into v_where
    from appointments a join buildings b on b.id = a.building_id where a.group_id = p_group and a.status in ('requested','accepted','proposed');

  perform set_config('app.quiet_notify', 'on', true);
  -- The picked people: new time or decline, and they leave the group
  for r in select a.id, a.employee_id, a.evaluator_id, a.requested_by, e.first_name || ' ' || e.last_name as name
           from appointments a join employees e on e.id = a.employee_id
           where a.group_id = p_group and a.id = any(p_appts) order by a.created_at for update of a loop
    perform respond_appointment(r.id, p_action, p_note, p_date, p_time);   -- checks who may do it
    update appointments set group_id = v_new, updated_at = now() where id = r.id;
    n := n + 1; v_first := coalesce(v_first, r.id); v_emp := coalesce(v_emp, r.employee_id);
    v_names := coalesce(v_names || ', ', '') || r.name;
    v_staff := v_staff || r.requested_by;
    select user_id into v_eval from evaluators where id = r.evaluator_id;
  end loop;
  -- The others: accept the ones still waiting, if asked
  if p_accept_rest then
    for r in select a.id, a.employee_id, a.requested_by, e.first_name || ' ' || e.last_name as name
             from appointments a join employees e on e.id = a.employee_id
             where a.group_id = p_group and a.status = 'requested' order by a.created_at for update of a loop
      perform respond_appointment(r.id, 'accept', null, null, null);
      k := k + 1; v_rest_first := coalesce(v_rest_first, r.id); v_rest_emp := coalesce(v_rest_emp, r.employee_id);
      v_rest_names := coalesce(v_rest_names || ', ', '') || r.name;
      v_staff := v_staff || r.requested_by;
    end loop;
  end if;
  perform set_config('app.quiet_notify', 'off', true);

  v_after := case when p_action = 'propose' then ' → ' || to_char(p_date, 'Mon FMDD') || ' ' || to_char(p_time, 'FMHH12:MI AM') else '' end;
  perform notify_users(v_staff, case p_action when 'decline' then 'declined' else 'proposed' end, v_first, v_emp,
    case p_action when 'decline' then 'Declined: ' else 'New time proposed: ' end || v_names || ' (from group eval · ' || v_where || ')' || v_after,
    nullif(trim(coalesce(p_note, '')), ''), jsonb_build_object('group_id', v_new, 'from_group', p_group, 'count', n));
  if k > 0 then
    perform notify_users(v_staff || v_eval, 'accepted', v_rest_first, v_rest_emp, 'Accepted: ' || v_rest_names || ' · ' || v_where, null,
      jsonb_build_object('group_id', p_group, 'count', k));
  end if;
  return n;
end $$;
revoke all on function public.respond_group_some(uuid, uuid[], text, text, date, time without time zone, boolean) from public;
grant execute on function public.respond_group_some(uuid, uuid[], text, text, date, time without time zone, boolean) to authenticated;

-- 40_certifier_campus_check.sql
-- Only lets an eval go to a Certifier who has access to that person's campus.
--
-- Why: a Certifier only sees people at their own campuses. An eval assigned to a Certifier
-- for someone at another campus was hidden from that Certifier's calendar (the inbox note
-- still went out). Now that can't happen.
--
-- What it changes (plain words):
--   1. New helper: evaluators_for_employees(people). Returns the Certifiers who can see all
--      of those people. The Schedule eval form uses it to list only those Certifiers.
--   2. New rule on appointments: when an eval is created, or its Certifier or person changes,
--      the Certifier must have access to the person's campus. Certifiers with no app login yet
--      are still allowed (same as today). Admin logins can see every campus.
--      Existing appointments are not touched.
--   Traveling Certifiers: add more campuses to their login in Admin > Users and access.
--
-- What it does not change: security rules (row-level security), or any existing record.
-- Nothing is deleted.
--
-- Safe to run more than once.

-- Can this Certifier see this person? (their login has the person's home campus, or is Admin)
CREATE OR REPLACE FUNCTION public.evaluator_can_see(p_evaluator uuid, p_employee uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((
    select case when v.user_id is null then true
                else exists (select 1 from app_users u where u.id = v.user_id and u.active and u.role = 'admin')
                  or exists (select 1 from user_campuses uc join app_users u on u.id = uc.user_id
                             where uc.user_id = v.user_id and u.active
                               and uc.campus_id = (select b.campus_id from employees e join buildings b on b.id = e.home_building_id where e.id = p_employee))
           end
    from evaluators v where v.id = p_evaluator), false)
$$;
revoke all on function public.evaluator_can_see(uuid, uuid) from public;
grant execute on function public.evaluator_can_see(uuid, uuid) to authenticated;

-- Active Certifiers who can see every one of these people (for the Schedule eval form)
CREATE OR REPLACE FUNCTION public.evaluators_for_employees(p_employees uuid[]) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select v.id from evaluators v
  where v.active and app_role() is not null and app_role() <> 'client'
    and not exists (select 1 from unnest(p_employees) e where not evaluator_can_see(v.id, e))
$$;
revoke all on function public.evaluators_for_employees(uuid[]) from public;
grant execute on function public.evaluators_for_employees(uuid[]) to authenticated;

-- The rule on appointments
CREATE OR REPLACE FUNCTION public.tg_appt_evaluator_campus() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare v_name text;
begin
  if tg_op = 'UPDATE' and (new.evaluator_id, new.employee_id) is not distinct from (old.evaluator_id, old.employee_id) then
    return new;
  end if;
  if not evaluator_can_see(new.evaluator_id, new.employee_id) then
    select full_name into v_name from evaluators where id = new.evaluator_id;
    raise exception '% does not have access to this person''s campus. Pick a Certifier for that campus, or ask an Admin to add the campus to their login.', coalesce(v_name, 'That Certifier');
  end if;
  return new;
end $$;

drop trigger if exists appt_evaluator_campus on public.appointments;
create trigger appt_evaluator_campus before insert or update on public.appointments
  for each row execute function public.tg_appt_evaluator_campus();

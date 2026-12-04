-- 45_access_levels.sql
-- Multi-customer access, Phase 1: give people access by branch, customer, campus or location.
--
-- What it changes (plain words):
--   1. New list of Kimco branches. Each customer (client) can be linked to a branch.
--   2. New access list (user_access): one row per person per level they can see:
--        branch   = every customer in that branch, including customers added later
--        customer = every location of that customer, including locations added later
--        campus   = every location in that campus, including locations added later
--        location = just that one location (building)
--   3. New "All customers" switch on a login. Admin logins always see everything (same as today).
--   4. Today's campus access is copied over as campus rows the first time this runs.
--      Nobody gains or loses anything. The old campus list is kept, not deleted, but no longer used.
--   5. The security checks (who can see which campus, building and people) now read the new access list.
--      Client logins still only ever see their own company, whatever is checked.
--   6. Certifier campus check (file 40), the eval-done inbox note, and the client login check use it too.
--   7. New admin_save_user_access(...) saves a login and its access in one step. The old
--      admin_save_user(...) still works and saves campus-level access.
--
-- What it does not change: row-level security stays on for every table. No employee, eval,
-- badge or record is touched. Nothing is deleted.
--
-- Run this BEFORE merging the app update that goes with it.
-- Safe to run more than once.

-- 1. Branches
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists branches_name_key on public.branches (lower(name));
alter table public.branches enable row level security;
drop policy if exists "branches read" on public.branches;
create policy "branches read" on public.branches for select to authenticated using ((select public.app_role()) is not null);
drop policy if exists "branches admin" on public.branches;
create policy "branches admin" on public.branches to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
grant select, insert, update on table public.branches to authenticated;
drop trigger if exists audit_branches on public.branches;
create trigger audit_branches after insert or delete or update on public.branches for each row execute function public.tg_audit();

alter table public.clients add column if not exists branch_id uuid references public.branches(id);

-- 2. Access list and the All customers switch
alter table public.app_users add column if not exists all_customers boolean not null default false;

create table if not exists public.user_access (
  user_id uuid not null references public.app_users(id) on delete cascade,
  level text not null check (level in ('branch','customer','campus','location')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, level, target_id)
);
alter table public.user_access enable row level security;
drop policy if exists "user_access admin" on public.user_access;
create policy "user_access admin" on public.user_access to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "user_access self" on public.user_access;
create policy "user_access self" on public.user_access for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));
grant select on table public.user_access to authenticated;
drop trigger if exists audit_user_access on public.user_access;
create trigger audit_user_access after insert or delete or update on public.user_access for each row execute function public.tg_audit();

-- Each row must point at something real, and a client login only at its own company
CREATE OR REPLACE FUNCTION public.tg_user_access_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_role text; v_client uuid; v_owner uuid;
begin
  select role, client_id into v_role, v_client from app_users where id = new.user_id;
  if new.level = 'branch' then
    if not exists (select 1 from branches where id = new.target_id) then raise exception 'That branch does not exist.'; end if;
    if v_role = 'client' then raise exception 'A client login cannot be given a whole branch. Pick its company or locations.'; end if;
    return new;
  elsif new.level = 'customer' then v_owner := (select id from clients where id = new.target_id);
  elsif new.level = 'campus' then v_owner := (select client_id from campuses where id = new.target_id);
    if not exists (select 1 from campuses where id = new.target_id) then raise exception 'That campus does not exist.'; end if;
  else v_owner := (select c.client_id from buildings b join campuses c on c.id = b.campus_id where b.id = new.target_id);
    if not exists (select 1 from buildings where id = new.target_id) then raise exception 'That location does not exist.'; end if;
  end if;
  if new.level = 'customer' and v_owner is null then raise exception 'That customer does not exist.'; end if;
  if v_role = 'client' and v_owner is distinct from v_client then
    raise exception 'A client login can only be given its own company''s customer, campuses or locations.';
  end if;
  return new;
end $$;
drop trigger if exists user_access_check on public.user_access;
create trigger user_access_check before insert or update on public.user_access for each row execute function public.tg_user_access_check();

-- 3. Copy today's campus access over (first run only: when the new list is still empty)
do $$ begin
  if not exists (select 1 from public.user_access) then
    insert into public.user_access (user_id, level, target_id)
    select uc.user_id, 'campus', uc.campus_id from public.user_campuses uc
    on conflict do nothing;
  end if;
end $$;

-- 4. Which locations (buildings) can a given login see? Used by the checks below. Not callable from the app.
CREATE OR REPLACE FUNCTION public.user_building_ids(p_user uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with u as (select id, role, client_id, all_customers from app_users where id = p_user and active)
  select b.id from buildings b join campuses c on c.id = b.campus_id cross join u
  where (u.role <> 'client' or c.client_id = u.client_id)
    and (u.role = 'admin' or u.all_customers
         or exists (select 1 from user_access a where a.user_id = u.id and (
              (a.level = 'location' and a.target_id = b.id)
           or (a.level = 'campus'   and a.target_id = b.campus_id)
           or (a.level = 'customer' and a.target_id = c.client_id)
           or (a.level = 'branch'   and a.target_id = (select cl.branch_id from clients cl where cl.id = c.client_id)))))
$$;
revoke all on function public.user_building_ids(uuid) from public, anon, authenticated;

-- 5. The security checks now read the new access list
CREATE OR REPLACE FUNCTION public.my_building_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select b.id from buildings b where is_admin()
  union
  select x from user_building_ids(auth.uid()) x where app_role() is not null
$$;

CREATE OR REPLACE FUNCTION public.can_see_building(p_building uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select is_admin() or (app_role() is not null and p_building in (select user_building_ids(auth.uid())))
$$;

CREATE OR REPLACE FUNCTION public.can_see_campus(p_campus uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select is_admin() or (app_role() is not null and exists (
    select 1 from buildings b where b.campus_id = p_campus and b.id in (select user_building_ids(auth.uid()))))
$$;

-- 6a. Certifier check (file 40): can this Certifier's login see this person's location?
CREATE OR REPLACE FUNCTION public.evaluator_can_see(p_evaluator uuid, p_employee uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((
    select case when v.user_id is null then true
                else (select e.home_building_id from employees e where e.id = p_employee) in (select user_building_ids(v.user_id))
           end
    from evaluators v where v.id = p_evaluator), false)
$$;

-- 6b. Client login check: no access rows from another company
CREATE OR REPLACE FUNCTION public.tg_client_user_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.role = 'client' then
    if new.client_id is null then raise exception 'Pick the client for this client login.'; end if;
    if new.all_customers then raise exception 'A client login cannot have All customers.'; end if;
    if exists (select 1 from user_campuses uc join campuses c on c.id = uc.campus_id
               where uc.user_id = new.id and c.client_id is distinct from new.client_id)
       or exists (select 1 from user_access a where a.user_id = new.id and (
              a.level = 'branch'
           or (a.level = 'customer' and a.target_id is distinct from new.client_id)
           or (a.level = 'campus' and (select client_id from campuses where id = a.target_id) is distinct from new.client_id)
           or (a.level = 'location' and (select c.client_id from buildings b join campuses c on c.id = b.campus_id where b.id = a.target_id) is distinct from new.client_id))) then
      raise exception 'This login has access from another company. Remove it first.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists client_user_check on public.app_users;
create trigger client_user_check before insert or update of role, client_id, all_customers on public.app_users
  for each row execute function public.tg_client_user_check();

-- 6c. Eval-done inbox note: Staff who can see the location
CREATE OR REPLACE FUNCTION public.eval_completed(p_employee uuid, p_building uuid, p_evaluator uuid, p_date date, p_cert_type uuid, p_notes text, p_evals uuid[], p_appt uuid DEFAULT NULL::uuid) RETURNS void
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
      cross join app_settings s
      where u.active and u.role = 'staff' and p_building in (select user_building_ids(u.id)) and coalesce((s.role_perms -> 'staff' ->> 'calendar')::int, 1) >= 1);
  end if;
  perform notify_users(v_to, 'completed', v_appt.id, p_employee, v_title, v_data->>'notes', v_data);
end $$;

-- 7. Save a login and its access in one step (Admin only)
--    p_access is a list like [{"level":"campus","id":"..."},{"level":"location","id":"..."}]
CREATE OR REPLACE FUNCTION public.admin_save_user_access(p_email text, p_full_name text, p_role text, p_active boolean,
    p_all boolean, p_access jsonb, p_client_id uuid DEFAULT NULL::uuid) RETURNS uuid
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
  delete from user_access where user_id = v_id;
  delete from user_campuses where user_id = v_id;
  insert into app_users (id, full_name, email, role, active, client_id, all_customers)
  values (v_id, trim(p_full_name), lower(trim(p_email)), p_role, p_active, case when p_role = 'client' then p_client_id end,
          coalesce(p_all, false) and p_role <> 'client')
  on conflict (id) do update
     set full_name = excluded.full_name, role = excluded.role, active = excluded.active, email = excluded.email,
         client_id = excluded.client_id, all_customers = excluded.all_customers;
  insert into user_access (user_id, level, target_id)
  select v_id, x->>'level', (x->>'id')::uuid from jsonb_array_elements(coalesce(p_access, '[]'::jsonb)) x
  on conflict do nothing;
  return v_id;
end $$;
revoke all on function public.admin_save_user_access(text, text, text, boolean, boolean, jsonb, uuid) from public;
grant execute on function public.admin_save_user_access(text, text, text, boolean, boolean, jsonb, uuid) to authenticated;

-- The old save (campuses only) keeps working until the app update is live
CREATE OR REPLACE FUNCTION public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean, p_campus_ids uuid[], p_client_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  return admin_save_user_access(p_email, p_full_name, p_role, p_active, false,
    (select coalesce(jsonb_agg(jsonb_build_object('level', 'campus', 'id', c)), '[]'::jsonb) from unnest(coalesce(p_campus_ids, '{}'::uuid[])) c),
    p_client_id);
end $$;

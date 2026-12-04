-- 33_security_fixes.sql  (folded into fl_setup.sql; kept separate for review)
-- Fixes from the Security Self-Check (Deliverable 3).

-- ---------------------------------------------------------------------
-- Check 4: Admin needs two-step login (authenticator app) for any data
-- ---------------------------------------------------------------------
create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select u.role from app_users u cross join app_settings s
  where u.id = auth.uid() and u.active and s.id = 1
    and not u.must_change_password
    and not (s.pw_expire_days > 0 and u.password_changed_at is not null
             and u.password_changed_at + make_interval(days => s.pw_expire_days) <= now())
    and (u.role <> 'admin' or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
$$;

-- What the sign-in screen needs to know before data opens up
create or replace function public.my_login_state() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('role', u.role, 'active', u.active,
                            'needs_mfa', u.role = 'admin' and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2')
  from app_users u where u.id = auth.uid()
$$;
revoke all on function public.my_login_state() from public, anon;
grant execute on function public.my_login_state() to authenticated;

-- ---------------------------------------------------------------------
-- Check 5: bucket size and type limits
-- ---------------------------------------------------------------------
update storage.buckets set file_size_limit = 2097152,  allowed_mime_types = array['image/jpeg','image/png'] where id = 'employee-photos';
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['application/pdf','image/jpeg','image/png'] where id = 'employee-documents';
update storage.buckets set file_size_limit = 2097152,  allowed_mime_types = array['image/jpeg','image/png'] where id = 'app-assets';

-- ---------------------------------------------------------------------
-- Check 7: each client login belongs to one client; only that client's campuses
-- ---------------------------------------------------------------------
alter table public.app_users add column if not exists client_id uuid references public.clients(id);

create or replace function public.tg_client_campus_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role text; v_client uuid;
begin
  select role, client_id into v_role, v_client from app_users where id = new.user_id;
  if v_role = 'client' and not exists (select 1 from campuses c where c.id = new.campus_id and c.client_id = v_client) then
    raise exception 'A client login can only be given campuses that belong to its own client.';
  end if;
  return new;
end $$;
drop trigger if exists client_campus_check on public.user_campuses;
create trigger client_campus_check before insert or update on public.user_campuses
  for each row execute function public.tg_client_campus_check();

create or replace function public.tg_client_user_check() returns trigger
language plpgsql security definer set search_path = public as $$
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
drop trigger if exists client_user_check on public.app_users;
create trigger client_user_check before insert or update of role, client_id on public.app_users
  for each row execute function public.tg_client_user_check();

-- Belt and braces: a client never sees a campus of another client, even if one slips in
create or replace function public.can_see_campus(p_campus uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or (app_role() is not null and exists (
    select 1 from user_campuses uc join app_users u on u.id = uc.user_id join campuses c on c.id = uc.campus_id
    where uc.user_id = auth.uid() and u.active and uc.campus_id = p_campus
      and (u.role <> 'client' or c.client_id = u.client_id)))
$$;
create or replace function public.my_building_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select b.id from buildings b where is_admin()
  union
  select b.id from buildings b
    join campuses c on c.id = b.campus_id
    join user_campuses uc on uc.campus_id = b.campus_id and uc.user_id = auth.uid()
    join app_users u on u.id = uc.user_id and u.active
   where app_role() is not null and (u.role <> 'client' or c.client_id = u.client_id)
$$;

drop function if exists public.admin_save_user(text, text, text, boolean, uuid[]);
create or replace function public.admin_save_user(p_email text, p_full_name text, p_role text, p_active boolean,
                                                  p_campus_ids uuid[], p_client_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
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
revoke all on function public.admin_save_user(text, text, text, boolean, uuid[], uuid) from public, anon;
grant execute on function public.admin_save_user(text, text, text, boolean, uuid[], uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Check 8: activity log cannot be edited, deleted or wiped by anyone
-- ---------------------------------------------------------------------
create or replace function public.tg_audit_locked() returns trigger
language plpgsql as $$
begin
  raise exception 'The activity log cannot be changed or deleted.';
end $$;
drop trigger if exists audit_locked on public.audit_log;
create trigger audit_locked before update or delete on public.audit_log
  for each row execute function public.tg_audit_locked();
drop trigger if exists audit_no_truncate on public.audit_log;
create trigger audit_no_truncate before truncate on public.audit_log
  for each statement execute function public.tg_audit_locked();
revoke insert, update, delete, truncate on public.audit_log from authenticated, anon, service_role;
grant select on public.audit_log to authenticated;

-- ---------------------------------------------------------------------
-- Check 9: archive, never delete
-- ---------------------------------------------------------------------
drop policy if exists "employees delete" on public.employees;
drop policy if exists "evals delete" on public.evals;
drop policy if exists "written_tests delete" on public.written_tests;
do $$ declare t text; begin
  foreach t in array array['employees','evals','written_tests','certifications','badges','transfers','appointments',
    'appointment_messages','notifications','eval_overrides','removed_files','agencies','attachments','brands',
    'building_equipment','buildings','campuses','cert_types','clients','doc_types','equipment_configs','equipment_types',
    'evaluators','power_trains','reason_codes','app_users','app_settings'] loop
    execute format('revoke delete, truncate on public.%I from authenticated, anon', t);
  end loop;
end $$;
-- Unused legacy table
drop table if exists public.documents;
-- Files: Admin may delete only files already moved to the 30-day holding folder
drop policy if exists "admin employee files" on storage.objects;
drop policy if exists "admin employee files read" on storage.objects;
drop policy if exists "admin employee files add" on storage.objects;
drop policy if exists "admin employee files move" on storage.objects;
drop policy if exists "admin purge held files" on storage.objects;
create policy "admin employee files read" on storage.objects for select to authenticated
  using (bucket_id in ('employee-photos','employee-documents') and public.is_admin());
create policy "admin employee files add" on storage.objects for insert to authenticated
  with check (bucket_id in ('employee-photos','employee-documents') and public.is_admin());
create policy "admin employee files move" on storage.objects for update to authenticated
  using (bucket_id in ('employee-photos','employee-documents') and public.is_admin())
  with check (bucket_id in ('employee-photos','employee-documents') and public.is_admin());
create policy "admin purge held files" on storage.objects for delete to authenticated
  using (bucket_id in ('employee-photos','employee-documents') and public.is_admin() and name like '\_removed/%');

-- ---------------------------------------------------------------------
-- Employee ID (Bullhorn Candidate ID): required, unique, positive, never changed
-- ---------------------------------------------------------------------
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'employees_bullhorn_id_positive') then
    alter table public.employees add constraint employees_bullhorn_id_positive check (bullhorn_id > 0);
  end if;
end $$;
create or replace function public.tg_eid_locked() returns trigger
language plpgsql as $$
begin
  if new.bullhorn_id is distinct from old.bullhorn_id then
    raise exception 'The Employee ID cannot be changed after it is created.';
  end if;
  return new;
end $$;
drop trigger if exists eid_locked on public.employees;
create trigger eid_locked before update of bullhorn_id on public.employees
  for each row execute function public.tg_eid_locked();
drop function if exists public.admin_change_eid(uuid, bigint);
drop function if exists public.admin_change_eid(uuid, text);

-- ---------------------------------------------------------------------
-- Extra 1: staff can only move an employee to a building at their own campuses
-- ---------------------------------------------------------------------
alter policy "employees update" on public.employees
  using ((perm('employees') = 2) and can_see_building(home_building_id))
  with check ((perm('employees') = 2) and can_see_building(home_building_id));
alter policy "transfers insert" on public.transfers
  with check ((perm('employees') = 2) and can_see_employee(employee_id) and can_see_building(to_building_id));

-- ============================================================================
-- R6_super_admin.sql
-- Adds Super Admin vs Admin distinction on public.app_users without breaking
-- any existing role checks, RLS policies, or MFA enforcement.
--
-- Target Supabase project: scxpmywzmqbgdficwwji
-- Safe to re-run (idempotent).
-- ============================================================================

begin;

-- 1. Add is_super_admin flag on app_users (default false)
alter table public.app_users
  add column if not exists is_super_admin boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'app_users_super_admin_requires_admin'
      and conrelid = 'public.app_users'::regclass
  ) then
    alter table public.app_users
      add constraint app_users_super_admin_requires_admin
      check (not is_super_admin or role = 'admin');
  end if;
end $$;

-- 2. Designate aouhida@kimco.com as Super Admin
update public.app_users
   set role = 'admin',
       is_super_admin = true,
       all_customers = true,
       active = true
 where lower(email) = 'aouhida@kimco.com';

-- 3. Helper: true only for active, MFA-verified (aal2) Super Admins
create or replace function public.is_super_admin() returns boolean
  language sql stable security definer
  set search_path = 'public'
as $$
  select coalesce(
    is_admin()
    and exists (
      select 1 from public.app_users u
      where u.id = auth.uid()
        and u.active
        and u.role = 'admin'
        and u.is_super_admin
    ),
    false
  );
$$;

revoke all on function public.is_super_admin() from public;
grant execute on function public.is_super_admin() to authenticated;

-- 4. Update admin_save_user_access with optional p_is_super_admin parameter
--    (backwards-compatible with existing 7-arg calls; enforces Super Admin guardrails)
drop function if exists public.admin_save_user_access(text, text, text, boolean, boolean, jsonb, uuid);

create or replace function public.admin_save_user_access(
  p_email text,
  p_full_name text,
  p_role text,
  p_active boolean,
  p_all boolean,
  p_access jsonb,
  p_client_id uuid default null::uuid,
  p_is_super_admin boolean default null::boolean
) returns uuid
  language plpgsql security definer
  set search_path = 'public'
as $$
declare
  v_id uuid;
  v_was_super boolean := false;
  v_caller_super boolean := is_super_admin();
  v_next_super boolean := false;
begin
  if not is_admin() then
    raise exception 'Only an admin can manage users.';
  end if;
  if p_role not in ('admin', 'evaluator', 'staff', 'client') then
    raise exception 'Role must be admin, evaluator, staff or client.';
  end if;
  if p_role = 'client' and p_client_id is null then
    raise exception 'Pick the client for this client login.';
  end if;

  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'No login found for %. Create it first from Setup > Users.', p_email;
  end if;

  select coalesce(is_super_admin, false) into v_was_super
    from public.app_users where id = v_id;

  -- Determine target Super Admin status (non-admins are always false)
  if p_role <> 'admin' then
    v_next_super := false;
  elsif p_is_super_admin is null then
    v_next_super := coalesce(v_was_super, false);
  else
    v_next_super := p_is_super_admin;
  end if;

  -- Guardrail 1: Regular Admins cannot edit, demote, or deactivate a Super Admin
  if v_was_super and not v_caller_super then
    raise exception 'Only a Super Admin can modify a Super Admin account.';
  end if;

  -- Guardrail 2: Regular Admins cannot create or promote a Super Admin
  if v_next_super and not v_caller_super then
    raise exception 'Only a Super Admin can create or promote a Super Admin.';
  end if;

  -- Guardrail 3: You cannot remove your own Admin/Super Admin access or turn yourself off
  if v_id = auth.uid() and (p_role <> 'admin' or not p_active or (v_was_super and not v_next_super)) then
    raise exception 'You cannot remove your own admin access.';
  end if;

  delete from user_access where user_id = v_id;
  delete from user_campuses where user_id = v_id;

  insert into app_users (id, full_name, email, role, active, client_id, all_customers, is_super_admin)
  values (
    v_id,
    trim(p_full_name),
    lower(trim(p_email)),
    p_role,
    p_active,
    case when p_role = 'client' then p_client_id end,
    (p_role = 'admin') or (coalesce(p_all, false) and p_role <> 'client'),
    v_next_super
  )
  on conflict (id) do update
     set full_name = excluded.full_name,
         role = excluded.role,
         active = excluded.active,
         email = excluded.email,
         client_id = excluded.client_id,
         all_customers = excluded.all_customers,
         is_super_admin = excluded.is_super_admin;

  insert into user_access (user_id, level, target_id)
  select v_id, x->>'level', (x->>'id')::uuid
    from jsonb_array_elements(coalesce(p_access, '[]'::jsonb)) x
  on conflict do nothing;

  return v_id;
end $$;

revoke all on function public.admin_save_user_access(text, text, text, boolean, boolean, jsonb, uuid, boolean) from public;
grant execute on function public.admin_save_user_access(text, text, text, boolean, boolean, jsonb, uuid, boolean) to authenticated;

commit;

-- Verification output
select email, full_name, role, is_super_admin, all_customers, active
  from public.app_users
 where role = 'admin'
 order by is_super_admin desc, email;

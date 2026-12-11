-- ============================================================================
-- Script R4: Bullhorn read-only integration tables, columns, RLS, and audit
-- Target project: scxpmywzmqbgdficwwji
-- Idempotent: safe to re-run in the Supabase SQL Editor.
--
-- What this adds (per docs/02_Data_Model_and_API.md & R-340..R-353):
--   1. employees.bullhorn_verified_at, needs_review, review_reason
--   2. employee_contacts (separate table; Client logins denied by RLS)
--   3. bullhorn_settings (single row id = 1; Admin read/write)
--   4. bullhorn_tokens (single row id = 1; server-only, revoked from browser)
--   5. sync_errors Admin resolve policy (mark row-level errors resolved)
--   6. audit_actor() support for 'Bullhorn sync' attribution + server-only
--      bullhorn_sync_apply() helper (updates names/flags/contacts only;
--      never creates, terminates, or moves employees).
-- ============================================================================

begin;

-- 1. New columns on employees (verified flag + staff review flag per R-348)
alter table public.employees
  add column if not exists bullhorn_verified_at timestamptz,
  add column if not exists needs_review boolean not null default false,
  add column if not exists review_reason text;

create index if not exists employees_needs_review_idx
  on public.employees (needs_review)
  where needs_review = true;

-- 2. employee_contacts: separate table so Client logins are strictly denied (R-350)
create table if not exists public.employee_contacts (
  employee_id          uuid primary key references public.employees(id),
  email                text,
  phone                text,
  mobile               text,
  bullhorn_status      text,
  bullhorn_modified_at timestamptz,
  custom               jsonb not null default '{}'::jsonb,
  synced_at            timestamptz not null default now(),
  sync_note            text
);

alter table public.employee_contacts enable row level security;

drop policy if exists employee_contacts_read on public.employee_contacts;
create policy employee_contacts_read on public.employee_contacts
  for select to authenticated
  using (
    public.app_role() <> 'client'
    and public.can_see_employee(employee_id)
  );

-- No insert/update/delete policies for browser roles; only server service-role writes.
revoke insert, update, delete on public.employee_contacts from anon, authenticated;
grant select on public.employee_contacts to authenticated;

-- 3. bullhorn_settings: single row (id = 1)
create table if not exists public.bullhorn_settings (
  id                integer primary key default 1 check (id = 1),
  enabled           boolean not null default true,
  require_match     boolean not null default false,
  custom_fields     jsonb not null default '[]'::jsonb,
  last_test_at      timestamptz,
  last_test_ok      boolean,
  last_test_message text,
  updated_at        timestamptz not null default now(),
  updated_by        uuid references public.app_users(id)
);

insert into public.bullhorn_settings (id, enabled, require_match, custom_fields)
values (1, true, false, '[]'::jsonb)
on conflict (id) do nothing;

alter table public.bullhorn_settings enable row level security;

drop policy if exists bullhorn_settings_read on public.bullhorn_settings;
create policy bullhorn_settings_read on public.bullhorn_settings
  for select to authenticated
  using (public.app_role() <> 'client');

drop policy if exists bullhorn_settings_admin_write on public.bullhorn_settings;
create policy bullhorn_settings_admin_write on public.bullhorn_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, update on public.bullhorn_settings to authenticated;

-- 4. bullhorn_tokens: single row (id = 1), strictly server-only (no browser access)
create table if not exists public.bullhorn_tokens (
  id            integer primary key default 1 check (id = 1),
  refresh_token text,
  oauth_url     text,
  rest_url      text,
  updated_at    timestamptz not null default now()
);

alter table public.bullhorn_tokens enable row level security;
revoke all on public.bullhorn_tokens from public, anon, authenticated;

-- 5. Allow Admins to resolve sync_errors rows (R-346 / R-351)
drop policy if exists sync_errors_admin_resolve on public.sync_errors;
create policy sync_errors_admin_resolve on public.sync_errors
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant update (resolved_at, resolved_by) on public.sync_errors to authenticated;

-- 6. Audit attribution for Bullhorn sync (never 'SQL editor / system')
create or replace function public.audit_actor(out o_email text, out o_role text)
returns record
language plpgsql
stable
security definer
set search_path to 'public', 'auth'
as $$
declare
  v_custom_actor text;
  v_custom_role  text;
begin
  if auth.uid() is null then
    v_custom_actor := nullif(current_setting('app.audit_actor', true), '');
    v_custom_role  := nullif(current_setting('app.audit_role', true), '');
    o_email := coalesce(v_custom_actor, 'SQL editor / system');
    o_role  := coalesce(v_custom_role, 'system');
    return;
  end if;
  select coalesce(u.email, a.email), a.role into o_email, o_role
  from auth.users u left join public.app_users a on a.id = u.id
  where u.id = auth.uid();
  o_email := coalesce(o_email, auth.uid()::text);
end $$;

-- 7. Server-only helper to apply a single candidate refresh with 'Bullhorn sync' audit attribution.
--    Updates only name fields, bullhorn_verified_at, review flags, and employee_contacts.
--    NEVER terminates, creates, or changes home_building_id / EID (R-347, R-348).
create or replace function public.bullhorn_sync_apply(
  p_employee_id          uuid,
  p_first_name           text,
  p_last_name            text,
  p_email                text,
  p_phone                text,
  p_mobile               text,
  p_bullhorn_status      text,
  p_bullhorn_modified_at timestamptz,
  p_custom               jsonb,
  p_needs_review         boolean,
  p_review_reason        text,
  p_sync_note            text default null
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_old record;
  v_changed boolean := false;
  v_fn text := nullif(trim(p_first_name), '');
  v_ln text := nullif(trim(p_last_name), '');
begin
  perform set_config('app.audit_actor', 'Bullhorn sync', true);
  perform set_config('app.audit_role', 'system', true);

  select first_name, last_name, bullhorn_verified_at, needs_review, review_reason
    into v_old
    from public.employees
   where id = p_employee_id;

  if not found then
    return false;
  end if;

  if (v_fn is not null and v_fn is distinct from v_old.first_name)
     or (v_ln is not null and v_ln is distinct from v_old.last_name)
     or v_old.bullhorn_verified_at is null
     or (p_needs_review is distinct from v_old.needs_review)
     or (p_review_reason is distinct from v_old.review_reason) then
    update public.employees
       set first_name           = coalesce(v_fn, first_name),
           last_name            = coalesce(v_ln, last_name),
           bullhorn_verified_at = now(),
           needs_review         = p_needs_review,
           review_reason        = p_review_reason,
           updated_at           = now()
     where id = p_employee_id;
    v_changed := true;
  end if;

  insert into public.employee_contacts (
    employee_id, email, phone, mobile, bullhorn_status, bullhorn_modified_at, custom, synced_at, sync_note
  )
  values (
    p_employee_id,
    nullif(trim(p_email), ''),
    nullif(trim(p_phone), ''),
    nullif(trim(p_mobile), ''),
    nullif(trim(p_bullhorn_status), ''),
    p_bullhorn_modified_at,
    coalesce(p_custom, '{}'::jsonb),
    now(),
    nullif(trim(p_sync_note), '')
  )
  on conflict (employee_id) do update
    set email                = excluded.email,
        phone                = excluded.phone,
        mobile               = excluded.mobile,
        bullhorn_status      = excluded.bullhorn_status,
        bullhorn_modified_at = excluded.bullhorn_modified_at,
        custom               = excluded.custom,
        synced_at            = now(),
        sync_note            = excluded.sync_note;

  return v_changed;
end $$;

revoke all on function public.bullhorn_sync_apply(
  uuid, text, text, text, text, text, text, timestamptz, jsonb, boolean, text, text
) from public, anon, authenticated;

commit;

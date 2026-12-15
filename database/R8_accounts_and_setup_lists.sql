-- ============================================================================
-- R8_accounts_and_setup_lists.sql
-- Implements database requirements from Specs 13 & 14:
--   Spec 13 (Accounts & Locations):
--     - D12: Group name uniqueness per account instead of system-wide
--     - rpc save_location_row(...): single-transaction find/create/update across all 5 levels
--     - rpc location_move_preview(...): read-only access impact preview before moving a location
--     - log_event: allow 'Imported accounts and locations'
--   Spec 14 (Certifiers, Documentation Types & Document Rules, Certification Types, Reason Lists):
--     - doc_rules table + initial backfill from existing doc_types / doc_gate_rules
--     - rpc doc_rule, set_doc_rule, doc_type_usage, fix_doc_type_name, delete_doc_type,
--       doc_rule_effect, seed_account_doc_rules
--     - doc_types name & is_test lock trigger once records exist
--     - rpc certifier_reach() + unique partial index on evaluators.user_id
--     - cert_types guard (cannot turn off 'new' or last active type)
--     - reason_codes guard (no duplicate choice per list; cannot turn off last active except file_remove)
--
-- Target Supabase project: scxpmywzmqbgdficwwji
-- Safe to re-run (idempotent). No business data deleted or dropped.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. log_event: add 'Imported accounts and locations'
-- ----------------------------------------------------------------------------
create or replace function public.log_event(p_action text, p_note text default null)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare v_email text; v_role text;
begin
  if auth.uid() is null then return; end if;
  if p_action not in (
    'Signed in', 'Signed out', 'Password reset sent', 'Password changed',
    'Two-step sign-in', 'Signed out after 30 minutes idle',
    'Opened training file', 'Imported accounts and locations'
  ) then
    raise exception 'Unknown event.';
  end if;
  select o_email, o_role into v_email, v_role from audit_actor();
  insert into audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
  values (
    case
      when p_action = 'Opened training file' then 'written_tests'
      when p_action = 'Imported accounts and locations' then 'buildings'
      else 'auth'
    end,
    auth.uid(),
    auth.uid()::text,
    p_action,
    v_email,
    v_role,
    left(p_note, 300)
  );
end $$;

revoke all on function public.log_event(text, text) from public;
grant execute on function public.log_event(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. D12: Group name uniqueness per account (check collisions first)
-- ----------------------------------------------------------------------------
do $$
declare v_collisions text;
begin
  select string_agg(format('%s (%s)', lower(name), cnt), ', ')
    into v_collisions
    from (
      select client_id, lower(name) as name, count(*) as cnt
      from public.campuses
      where client_id is not null
      group by client_id, lower(name)
      having count(*) > 1
    ) d;
  if v_collisions is not null then
    raise exception 'Existing duplicate group names within the same account: %', v_collisions;
  end if;

  alter table public.campuses drop constraint if exists campuses_name_key;
  drop index if exists public.campuses_name_key;
  create unique index if not exists campuses_account_name_key
    on public.campuses (client_id, lower(name))
    where client_id is not null;
end $$;

-- ----------------------------------------------------------------------------
-- 3. Document Rules table & functions (Spec 14 A3 / Script 47)
-- ----------------------------------------------------------------------------
create table if not exists public.doc_rules (
  id uuid primary key default gen_random_uuid(),
  doc_type_id uuid not null references public.doc_types(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  building_id uuid references public.buildings(id) on delete cascade,
  rule text not null check (rule in ('hire', 'schedule', 'eval', 'optional', 'off')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((client_id is not null and building_id is null) or (client_id is null and building_id is not null))
);

create unique index if not exists doc_rules_client_unique
  on public.doc_rules (doc_type_id, client_id) where building_id is null;
create unique index if not exists doc_rules_building_unique
  on public.doc_rules (doc_type_id, building_id) where building_id is not null;

alter table public.doc_rules enable row level security;
drop policy if exists "doc_rules read" on public.doc_rules;
create policy "doc_rules read" on public.doc_rules
  for select to authenticated
  using ((select public.app_role()) is not null);
drop policy if exists "doc_rules admin" on public.doc_rules;
create policy "doc_rules admin" on public.doc_rules
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select, insert, update, delete on table public.doc_rules to authenticated;

drop trigger if exists audit_doc_rules on public.doc_rules;
create trigger audit_doc_rules after insert or update or delete on public.doc_rules
  for each row execute function public.tg_audit();

-- Seed initial account rules from existing doc_types for any (doc_type, client) not yet set
insert into public.doc_rules (doc_type_id, client_id, rule)
select d.id, c.id,
  case
    when d.client_id is not null and d.client_id <> c.id then 'off'
    when d.gates_schedule then 'schedule'
    when d.gates_eval then 'eval'
    else 'optional'
  end
from public.doc_types d
cross join public.clients c
where not exists (
  select 1 from public.doc_rules r
   where r.doc_type_id = d.id and r.client_id = c.id and r.building_id is null
);

-- Seed location overrides from existing doc_gate_rules where not yet set
insert into public.doc_rules (doc_type_id, building_id, rule)
select g.doc_type_id, g.building_id,
  case g.timing
    when 'schedule' then 'schedule'
    when 'eval' then 'eval'
    else 'optional'
  end
from public.doc_gate_rules g
where not exists (
  select 1 from public.doc_rules r
   where r.doc_type_id = g.doc_type_id and r.building_id = g.building_id
);

-- Effective rule for a doc type at a location: location override -> account rule -> 'optional'
create or replace function public.doc_rule(p_doc uuid, p_building uuid) returns text
language sql stable security definer
set search_path to 'public'
as $$
  select coalesce(
    (select r.rule from public.doc_rules r where r.doc_type_id = p_doc and r.building_id = p_building limit 1),
    (select r.rule
       from public.doc_rules r
       join public.campuses c on c.client_id = r.client_id
       join public.buildings b on b.campus_id = c.id
      where r.doc_type_id = p_doc and r.building_id is null and b.id = p_building
      limit 1),
    'optional'
  );
$$;

revoke all on function public.doc_rule(uuid, uuid) from public;
grant execute on function public.doc_rule(uuid, uuid) to authenticated;

create or replace function public.set_doc_rule(
  p_doc uuid,
  p_client uuid default null,
  p_building uuid default null,
  p_rule text default null
) returns void
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if not is_admin() then
    raise exception 'Only an Admin can change document rules.';
  end if;

  if p_building is not null then
    if coalesce(trim(p_rule), '') = '' then
      delete from public.doc_rules where doc_type_id = p_doc and building_id = p_building;
    else
      if p_rule not in ('hire','schedule','eval','optional','off') then
        raise exception 'Invalid rule: %', p_rule;
      end if;
      insert into public.doc_rules (doc_type_id, building_id, rule, updated_at)
      values (p_doc, p_building, p_rule, now())
      on conflict (doc_type_id, building_id) where building_id is not null
      do update set rule = excluded.rule, updated_at = now();
    end if;
  elsif p_client is not null then
    if p_rule not in ('hire','schedule','eval','optional','off') then
      raise exception 'Invalid rule: %', p_rule;
    end if;
    insert into public.doc_rules (doc_type_id, client_id, rule, updated_at)
    values (p_doc, p_client, p_rule, now())
    on conflict (doc_type_id, client_id) where building_id is null
    do update set rule = excluded.rule, updated_at = now();
  else
    raise exception 'Pass either an account or a location.';
  end if;
end $$;

revoke all on function public.set_doc_rule(uuid, uuid, uuid, text) from public;
grant execute on function public.set_doc_rule(uuid, uuid, uuid, text) to authenticated;

create or replace function public.seed_account_doc_rules(
  p_client_id uuid,
  p_copy_from_client_id uuid default null
) returns void
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if not is_admin() then
    raise exception 'Only an Admin can seed document rules.';
  end if;

  if p_copy_from_client_id is not null then
    insert into public.doc_rules (doc_type_id, client_id, rule)
    select d.id, p_client_id, coalesce(src.rule, 'optional')
      from public.doc_types d
      left join public.doc_rules src
        on src.doc_type_id = d.id and src.client_id = p_copy_from_client_id and src.building_id is null
     where not exists (
       select 1 from public.doc_rules r
        where r.doc_type_id = d.id and r.client_id = p_client_id and r.building_id is null
     );
  else
    insert into public.doc_rules (doc_type_id, client_id, rule)
    select d.id, p_client_id, 'optional'
      from public.doc_types d
     where not exists (
       select 1 from public.doc_rules r
        where r.doc_type_id = d.id and r.client_id = p_client_id and r.building_id is null
     );
  end if;
end $$;

revoke all on function public.seed_account_doc_rules(uuid, uuid) from public;
grant execute on function public.seed_account_doc_rules(uuid, uuid) to authenticated;

create or replace function public.doc_type_usage()
returns table(doc_type_id uuid, record_count integer, account_names text[])
language sql stable security definer
set search_path to 'public'
as $$
  select
    d.id as doc_type_id,
    coalesce((select count(*)::int from public.written_tests w where w.doc_type_id = d.id), 0) as record_count,
    coalesce((
      select array_agg(c.name order by c.name)
      from public.clients c
      left join public.doc_rules r
        on r.doc_type_id = d.id and r.client_id = c.id and r.building_id is null
      where c.active = true and coalesce(r.rule, 'optional') <> 'off'
    ), array[]::text[]) as account_names
  from public.doc_types d;
$$;

revoke all on function public.doc_type_usage() from public;
grant execute on function public.doc_type_usage() to authenticated;

-- Lock doc_types name and is_test once records exist (SET-21)
create or replace function public.tg_doc_types_lock() returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if current_setting('app.fixing_doc_name', true) = 'on' then
    return new;
  end if;
  if (new.name is distinct from old.name or new.is_test is distinct from old.is_test)
     and exists (select 1 from public.written_tests w where w.doc_type_id = old.id) then
    raise exception 'Locked: this type has records. Use Fix spelling for a typo, or turn it off and add a new type.';
  end if;
  return new;
end $$;

drop trigger if exists doc_types_lock on public.doc_types;
create trigger doc_types_lock
  before update on public.doc_types
  for each row execute function public.tg_doc_types_lock();

create or replace function public.fix_doc_type_name(
  p_id uuid,
  p_name text,
  p_reason text
) returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_old text;
  v_new text;
  v_reason text;
  v_email text;
  v_role text;
begin
  if not is_admin() then
    raise exception 'Only an Admin can fix a documentation type name.';
  end if;
  v_new := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_reason := trim(coalesce(p_reason, ''));
  if v_new = '' or length(v_new) > 80 then
    raise exception 'Enter the new name.';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 200 then
    raise exception 'Give a short reason.';
  end if;
  select name into v_old from public.doc_types where id = p_id;
  if v_old is null then
    raise exception 'Documentation type not found.';
  end if;
  if lower(v_old) = lower(v_new) and v_old = v_new then
    raise exception 'The name did not change.';
  end if;
  if exists (select 1 from public.doc_types where id <> p_id and lower(name) = lower(v_new)) then
    raise exception 'Another type already has that name.';
  end if;

  perform set_config('app.fixing_doc_name', 'on', true);
  update public.doc_types set name = v_new, updated_at = now() where id = p_id;

  select o_email, o_role into v_email, v_role from audit_actor();
  insert into public.audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
  values ('doc_types', p_id, v_new, 'Fixed spelling', v_email, v_role, format('%s -> %s (%s)', v_old, v_new, v_reason));
end $$;

revoke all on function public.fix_doc_type_name(uuid, text, text) from public;
grant execute on function public.fix_doc_type_name(uuid, text, text) to authenticated;

create or replace function public.delete_doc_type(p_id uuid) returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_name text;
  v_code text;
  v_email text;
  v_role text;
begin
  if not is_admin() then
    raise exception 'Only an Admin can delete a documentation type.';
  end if;
  select name, code into v_name, v_code from public.doc_types where id = p_id;
  if v_name is null then
    raise exception 'Documentation type not found.';
  end if;
  if v_code is not null then
    raise exception 'Built-in documentation types cannot be deleted. Turn it off instead.';
  end if;
  if exists (select 1 from public.written_tests where doc_type_id = p_id) then
    raise exception 'This documentation type has records and cannot be deleted. Turn it off instead.';
  end if;

  delete from public.doc_rules where doc_type_id = p_id;
  delete from public.doc_gate_rules where doc_type_id = p_id;
  delete from public.doc_types where id = p_id;

  select o_email, o_role into v_email, v_role from audit_actor();
  insert into public.audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
  values ('doc_types', p_id, v_name, 'Deleted documentation type', v_email, v_role, format('Deleted unused type "%s"', v_name));
end $$;

revoke all on function public.delete_doc_type(uuid) from public;
grant execute on function public.delete_doc_type(uuid) to authenticated;

-- Preview impact of tightening a document rule (Spec 14 A6 & Part B)
create or replace function public.doc_rule_effect(
  p_doc uuid,
  p_client uuid default null,
  p_building uuid default null,
  p_rule text default 'optional'
) returns jsonb
language plpgsql stable security definer
set search_path to 'public'
as $$
declare
  v_is_test boolean;
  v_missing integer := 0;
  v_booked integer := 0;
begin
  if not is_admin() then
    raise exception 'Only an Admin can check rule impact.';
  end if;

  select is_test into v_is_test from public.doc_types where id = p_doc;

  with target_people as (
    select e.id
      from public.employees e
      join public.buildings b on b.id = e.home_building_id
      join public.campuses c on c.id = b.campus_id
     where e.status = 'active'
       and (
         (p_building is not null and b.id = p_building)
         or (p_building is null and p_client is not null and c.client_id = p_client)
       )
  ),
  missing as (
    select tp.id
      from target_people tp
     where not exists (
       select 1 from public.written_tests w
        where w.employee_id = tp.id
          and w.doc_type_id = p_doc
          and (not coalesce(v_is_test, false) or w.passed = true)
     )
  )
  select
    (select count(*)::int from missing),
    (select count(distinct m.id)::int
       from missing m
       join public.appointments a on a.employee_id = m.id
      where a.status in ('requested', 'proposed', 'confirmed'))
  into v_missing, v_booked;

  return jsonb_build_object('missing_people', v_missing, 'booked_evals', v_booked);
end $$;

revoke all on function public.doc_rule_effect(uuid, uuid, uuid, text) from public;
grant execute on function public.doc_rule_effect(uuid, uuid, uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Spec 13: save_location_row & location_move_preview
-- ----------------------------------------------------------------------------
create or replace function public.save_location_row(
  p_division text,
  p_branch text,
  p_account text,
  p_code text,
  p_group_name text default null,
  p_street text default '',
  p_city text default '',
  p_state text default '',
  p_zip text default '',
  p_active boolean default true,
  p_location_id uuid default null,
  p_timezone text default null
) returns jsonb
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_div_name text;
  v_br_name text;
  v_acc_name text;
  v_code text;
  v_grp_input text;
  v_street text;
  v_city text;
  v_state text;
  v_zip text;
  v_div_id uuid;
  v_br_id uuid;
  v_br_div_id uuid;
  v_br_div_name text;
  v_acc_id uuid;
  v_acc_code text;
  v_grp_id uuid;
  v_grp_name text;
  v_loc_id uuid;
  v_tz text;
  c_div boolean := false;
  c_br boolean := false;
  c_acc boolean := false;
  c_grp boolean := false;
begin
  if not is_admin() then
    raise exception 'Only an Admin can save accounts and locations.';
  end if;

  -- Trim and collapse repeated spaces (A8)
  v_div_name := regexp_replace(trim(coalesce(p_division, '')), '\s+', ' ', 'g');
  v_br_name  := regexp_replace(trim(coalesce(p_branch, '')), '\s+', ' ', 'g');
  v_acc_name := regexp_replace(trim(coalesce(p_account, '')), '\s+', ' ', 'g');
  v_code     := regexp_replace(trim(coalesce(p_code, '')), '\s+', ' ', 'g');
  v_grp_input := regexp_replace(trim(coalesce(p_group_name, '')), '\s+', ' ', 'g');
  v_street   := regexp_replace(trim(coalesce(p_street, '')), '\s+', ' ', 'g');
  v_city     := regexp_replace(trim(coalesce(p_city, '')), '\s+', ' ', 'g');
  v_state    := upper(trim(coalesce(p_state, '')));
  v_zip      := trim(coalesce(p_zip, ''));

  if v_div_name = '' or v_br_name = '' or v_acc_name = '' or v_code = ''
     or v_street = '' or v_city = '' or v_state = '' or v_zip = '' then
    raise exception 'Fill in every field with a *.';
  end if;

  if v_state !~ '^[A-Z]{2}$' then
    raise exception 'State must be 2 letters (for example CA or TX).';
  end if;

  if v_zip !~ '^\d{5}(-\d{4})?$' then
    raise exception 'ZIP must be 5 digits or ZIP+4 (for example 92374).';
  end if;

  -- 1. Division (ACC-44)
  select id into v_div_id from public.divisions where lower(name) = lower(v_div_name) limit 1;
  if v_div_id is null then
    insert into public.divisions (name, active) values (v_div_name, true) returning id into v_div_id;
    c_div := true;
  end if;

  -- 2. Branch (ACC-45)
  select b.id, b.division_id, d.name into v_br_id, v_br_div_id, v_br_div_name
    from public.branches b
    left join public.divisions d on d.id = b.division_id
   where lower(b.name) = lower(v_br_name)
   limit 1;

  if v_br_id is null then
    insert into public.branches (name, division_id, active)
    values (v_br_name, v_div_id, true)
    returning id into v_br_id;
    c_br := true;
  elsif v_br_div_id is not null and v_br_div_id <> v_div_id then
    raise exception 'Branch % is in %. A branch belongs to one division. Rename the division on the branch header instead.',
      v_br_name, coalesce(v_br_div_name, 'another division');
  elsif v_br_div_id is null then
    update public.branches set division_id = v_div_id where id = v_br_id;
  end if;

  -- 3. Account (ACC-46)
  select id into v_acc_id from public.clients where lower(name) = lower(v_acc_name) limit 1;
  if v_acc_id is null then
    v_acc_code := upper(left(regexp_replace(v_acc_name, '[^A-Za-z0-9]', '', 'g'), 6));
    if length(v_acc_code) < 2 then
      v_acc_code := 'AC' || floor(random() * 900 + 100)::int::text;
    end if;
    while exists (select 1 from public.clients where upper(code) = v_acc_code) loop
      v_acc_code := left(v_acc_code, 5) || floor(random() * 90 + 10)::int::text;
    end loop;
    insert into public.clients (name, code, active)
    values (v_acc_name, v_acc_code, true)
    returning id into v_acc_id;
    c_acc := true;
    -- Seed default Optional doc_rules for the new account (Spec 14 A6)
    perform public.seed_account_doc_rules(v_acc_id, null);
  end if;

  -- 4. Group (ACC-47)
  select id, name into v_grp_id, v_grp_name
    from public.campuses
   where branch_id = v_br_id and client_id = v_acc_id
   limit 1;

  if v_grp_id is null then
    v_grp_name := coalesce(nullif(v_grp_input, ''), v_br_name || ' ' || v_acc_name);
    v_tz := coalesce(nullif(trim(coalesce(p_timezone, '')), ''), 'America/Los_Angeles');
    insert into public.campuses (name, client_id, client_name, branch_id, timezone, active)
    values (v_grp_name, v_acc_id, v_acc_name, v_br_id, v_tz, true)
    returning id into v_grp_id;
    c_grp := true;
  else
    if v_grp_input <> '' and v_grp_input <> v_grp_name then
      update public.campuses set name = v_grp_input, updated_at = now() where id = v_grp_id;
      v_grp_name := v_grp_input;
    end if;
  end if;

  -- 5. Location (ACC-48 & ACC-49)
  if exists (
    select 1 from public.buildings
     where campus_id = v_grp_id
       and lower(code) = lower(v_code)
       and (p_location_id is null or id <> p_location_id)
  ) then
    raise exception '% already has a location called %.', v_grp_name, v_code;
  end if;

  if p_location_id is null then
    insert into public.buildings (code, campus_id, street, city, state, zip, active)
    values (v_code, v_grp_id, v_street, v_city, v_state, v_zip, coalesce(p_active, true))
    returning id into v_loc_id;
  else
    update public.buildings
       set code = v_code,
           campus_id = v_grp_id,
           street = v_street,
           city = v_city,
           state = v_state,
           zip = v_zip,
           active = coalesce(p_active, active),
           updated_at = now()
     where id = p_location_id
     returning id into v_loc_id;
    if v_loc_id is null then
      raise exception 'Location not found.';
    end if;
  end if;

  return jsonb_build_object(
    'location_id', v_loc_id,
    'group_id', v_grp_id,
    'group_name', v_grp_name,
    'client_id', v_acc_id,
    'branch_id', v_br_id,
    'division_id', v_div_id,
    'created_division', c_div,
    'created_branch', c_br,
    'created_account', c_acc,
    'created_group', c_grp
  );
end $$;

revoke all on function public.save_location_row(text, text, text, text, text, text, text, text, text, boolean, uuid, text) from public;
grant execute on function public.save_location_row(text, text, text, text, text, text, text, text, text, boolean, uuid, text) to authenticated;

-- Preview who gains/loses visibility when moving a location to another branch/account (Spec 13 A8 & Part B)
create or replace function public.location_move_preview(
  p_location_id uuid,
  p_branch text,
  p_account text
) returns jsonb
language plpgsql stable security definer
set search_path to 'public'
as $$
declare
  v_old_grp_id uuid;
  v_old_grp_name text;
  v_new_br_id uuid;
  v_new_div_id uuid;
  v_new_acc_id uuid;
  v_new_grp_id uuid;
  v_new_grp_name text;
  v_people integer := 0;
  v_gaining jsonb := '[]'::jsonb;
  v_losing jsonb := '[]'::jsonb;
begin
  if not is_admin() then
    raise exception 'Only an Admin can preview a location move.';
  end if;

  select b.campus_id, c.name into v_old_grp_id, v_old_grp_name
    from public.buildings b
    join public.campuses c on c.id = b.campus_id
   where b.id = p_location_id;

  select id, division_id into v_new_br_id, v_new_div_id
    from public.branches where lower(name) = lower(trim(coalesce(p_branch, ''))) limit 1;
  select id into v_new_acc_id
    from public.clients where lower(name) = lower(trim(coalesce(p_account, ''))) limit 1;
  if v_new_br_id is not null and v_new_acc_id is not null then
    select id, name into v_new_grp_id, v_new_grp_name
      from public.campuses where branch_id = v_new_br_id and client_id = v_new_acc_id limit 1;
  end if;
  v_new_grp_name := coalesce(v_new_grp_name, trim(coalesce(p_branch, '')) || ' ' || trim(coalesce(p_account, '')));

  select count(*)::int into v_people
    from public.employees
   where home_building_id = p_location_id and status = 'active';

  with non_admins as (
    select u.id, u.full_name, u.email, u.role, u.client_id
      from public.app_users u
     where u.active = true and u.role <> 'admin'
  ),
  before_access as (
    select na.id
      from non_admins na
     where p_location_id in (select public.user_building_ids(na.id))
  ),
  after_access as (
    select na.id
      from non_admins na
     where exists (
       select 1 from public.user_access ua
        where ua.user_id = na.id
          and (
            (ua.level = 'location' and ua.target_id = p_location_id)
            or (ua.level = 'campus' and v_new_grp_id is not null and ua.target_id = v_new_grp_id)
            or (ua.level = 'customer' and v_new_acc_id is not null and ua.target_id = v_new_acc_id)
            or (ua.level = 'branch' and v_new_br_id is not null and ua.target_id = v_new_br_id)
            or (ua.level = 'division' and v_new_div_id is not null and ua.target_id = v_new_div_id)
          )
     )
     and (na.role <> 'client' or na.client_id = v_new_acc_id)
  )
  select
    coalesce((
      select jsonb_agg(jsonb_build_object('full_name', na.full_name, 'email', na.email) order by na.full_name)
      from non_admins na
      where na.id in (select id from after_access) and na.id not in (select id from before_access)
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('full_name', na.full_name, 'email', na.email) order by na.full_name)
      from non_admins na
      where na.id in (select id from before_access) and na.id not in (select id from after_access)
    ), '[]'::jsonb)
  into v_gaining, v_losing;

  return jsonb_build_object(
    'people_count', v_people,
    'old_group', v_old_grp_name,
    'new_group', v_new_grp_name,
    'gaining_users', v_gaining,
    'losing_users', v_losing
  );
end $$;

revoke all on function public.location_move_preview(uuid, text, text) from public;
grant execute on function public.location_move_preview(uuid, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Spec 14: Certifier reach + One login per certifier
-- ----------------------------------------------------------------------------
do $$
declare v_dups text;
begin
  select string_agg(user_id::text, ', ') into v_dups
    from (
      select user_id from public.evaluators
       where user_id is not null
       group by user_id having count(*) > 1
    ) d;
  if v_dups is not null then
    raise exception 'Duplicate evaluator logins found for user_id(s): %. Unlink duplicates first.', v_dups;
  end if;
  create unique index if not exists evaluators_user_id_unique
    on public.evaluators (user_id) where user_id is not null;
end $$;

create or replace function public.certifier_reach() returns jsonb
language sql stable security definer
set search_path to 'public'
as $$
  select coalesce(jsonb_object_agg(e.id::text, jsonb_build_object(
    'is_admin', (u.role = 'admin'),
    'groups', coalesce((
      select array_agg(distinct c.name order by c.name)
      from public.user_building_ids(e.user_id) ub
      join public.buildings b on b.id = ub and b.active = true
      join public.campuses c on c.id = b.campus_id and c.active = true
    ), array[]::text[]),
    'location_count', coalesce((
      select count(distinct ub)::int from public.user_building_ids(e.user_id) ub
      join public.buildings b on b.id = ub and b.active = true
    ), 0),
    'open_evals', coalesce((
      select count(*)::int from public.appointments a
      where a.evaluator_id = e.id and a.status in ('requested','proposed','confirmed')
    ), 0)
  )), '{}'::jsonb)
  from public.evaluators e
  left join public.app_users u on u.id = e.user_id;
$$;

revoke all on function public.certifier_reach() from public;
grant execute on function public.certifier_reach() to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Spec 14: Certification types & Reason codes guards
-- ----------------------------------------------------------------------------
create or replace function public.tg_cert_types_guard() returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then return new; end if;
  if old.active = true and new.active = false then
    if lower(coalesce(old.code, '')) = 'new' or lower(old.name) = 'new certification' then
      raise exception 'New Certification cannot be turned off.';
    end if;
    if not exists (select 1 from public.cert_types where active = true and id <> old.id) then
      raise exception 'At least one certification type must stay active.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists cert_types_guard on public.cert_types;
create trigger cert_types_guard
  before update on public.cert_types
  for each row execute function public.tg_cert_types_guard();

create or replace function public.tg_reason_codes_guard() returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then return new; end if;
  new.label := trim(new.label);
  if exists (
    select 1 from public.reason_codes
     where list = new.list
       and lower(trim(label)) = lower(new.label)
       and (tg_op = 'INSERT' or id <> new.id)
  ) then
    raise exception 'That choice already exists in this list.';
  end if;

  if tg_op = 'UPDATE' and old.active = true and new.active = false and old.list <> 'file_remove' then
    if not exists (select 1 from public.reason_codes where list = old.list and active = true and id <> old.id) then
      raise exception 'At least one choice must stay active in this list.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists reason_codes_guard on public.reason_codes;
create trigger reason_codes_guard
  before insert or update on public.reason_codes
  for each row execute function public.tg_reason_codes_guard();

commit;

-- Verification output
select 'R8 applied' as status,
       (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'doc_rules') as doc_rules_table,
       (select count(*) from pg_proc where proname in ('save_location_row','location_move_preview','doc_rule','set_doc_rule','doc_type_usage','fix_doc_type_name','delete_doc_type','doc_rule_effect','seed_account_doc_rules','certifier_reach')) as r8_rpcs,
       (select count(*) from pg_trigger where tgname in ('doc_types_lock','cert_types_guard','reason_codes_guard')) as r8_triggers;

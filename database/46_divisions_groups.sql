-- 46_divisions_groups.sql
-- Accounts and locations, the way Joe set it up:
--   Division > Branch > Account > Group > Location
--   Group = Branch + Account (like "82 Maersk"). Group takes the place of campus.
--
-- What it changes (plain words):
--   1. New list of divisions (On-Site, KOIS). Each branch belongs to one division.
--   2. Each group (the old campus) now has its own branch, so one account can sit under two branches
--      (Maersk under 82, 86 and 88). One group per branch + account.
--   3. Location names only need to be unique inside their group, so TLD and AC Pro can both have "Fontana".
--   4. Access can now also be given by division. Branch access follows the group's branch.
--      Client logins still only ever see their own company.
--   5. "Used by" counts for the Accounts and locations screen, and a safe delete:
--      an Admin can delete a division, branch, account, group or location only if nothing uses it.
--      Anything in use can only be turned off. Every delete is kept in the activity log.
--   6. Roster import: if a location name is in more than one group, the file must say which group.
--   7. One-time setup of today's sites (only if they are still named the old way):
--        Redlands  -> group "82 Maersk", branch 82, division On-Site
--        Mira Loma -> group "86 Maersk", branch 86, division On-Site
--        Hesperia  -> group "88 Maersk", branch 88, division On-Site
--      Each site keeps its own locations and nobody's access changes.
--      Branches 63 and 64 are added under KOIS.
--
-- What it does not change: row-level security stays on for every table. No employee, eval,
-- cert or badge is changed. Employees and the activity log still can't be deleted.
--
-- Run this BEFORE merging the app update that goes with it. Safe to run more than once.

-- 1. Divisions
create table if not exists public.divisions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists divisions_name_key on public.divisions (lower(name));
alter table public.divisions enable row level security;
drop policy if exists "divisions read" on public.divisions;
create policy "divisions read" on public.divisions for select to authenticated using ((select public.app_role()) is not null);
drop policy if exists "divisions admin" on public.divisions;
create policy "divisions admin" on public.divisions to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
grant select, insert, update on table public.divisions to authenticated;
drop trigger if exists audit_divisions on public.divisions;
create trigger audit_divisions after insert or delete or update on public.divisions for each row execute function public.tg_audit();

alter table public.branches add column if not exists division_id uuid references public.divisions(id);

-- 2. Each group (campus) has its own branch. One group per branch + account.
alter table public.campuses add column if not exists branch_id uuid references public.branches(id);
create unique index if not exists campuses_branch_account on public.campuses (branch_id, client_id)
  where branch_id is not null and client_id is not null;

-- 3. Location names unique inside their group (not across everything)
alter table public.buildings drop constraint if exists buildings_code_key;
create unique index if not exists buildings_group_code on public.buildings (campus_id, lower(code));

-- 4. Access by division
alter table public.user_access drop constraint if exists user_access_level_check;
alter table public.user_access add constraint user_access_level_check
  check (level in ('division','branch','customer','campus','location'));

CREATE OR REPLACE FUNCTION public.tg_user_access_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_role text; v_client uuid; v_owner uuid;
begin
  select role, client_id into v_role, v_client from app_users where id = new.user_id;
  if new.level in ('division','branch') then
    if new.level = 'division' and not exists (select 1 from divisions where id = new.target_id) then raise exception 'That division does not exist.'; end if;
    if new.level = 'branch' and not exists (select 1 from branches where id = new.target_id) then raise exception 'That branch does not exist.'; end if;
    if v_role = 'client' then raise exception 'A client login cannot be given a whole branch. Pick its company or locations.'; end if;
    return new;
  elsif new.level = 'customer' then v_owner := (select id from clients where id = new.target_id);
  elsif new.level = 'campus' then v_owner := (select client_id from campuses where id = new.target_id);
    if not exists (select 1 from campuses where id = new.target_id) then raise exception 'That group does not exist.'; end if;
  else v_owner := (select c.client_id from buildings b join campuses c on c.id = b.campus_id where b.id = new.target_id);
    if not exists (select 1 from buildings where id = new.target_id) then raise exception 'That location does not exist.'; end if;
  end if;
  if new.level = 'customer' and v_owner is null then raise exception 'That account does not exist.'; end if;
  if v_role = 'client' and v_owner is distinct from v_client then
    raise exception 'A client login can only be given its own company''s account, groups or locations.';
  end if;
  return new;
end $$;

-- A group's branch: its own, or (for groups not moved over yet) its account's
CREATE OR REPLACE FUNCTION public.user_building_ids(p_user uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with u as (select id, role, client_id, all_customers from app_users where id = p_user and active)
  select b.id from buildings b join campuses c on c.id = b.campus_id
    left join clients cl on cl.id = c.client_id
    left join branches br on br.id = coalesce(c.branch_id, cl.branch_id)
    cross join u
  where (u.role <> 'client' or c.client_id = u.client_id)
    and (u.role = 'admin' or u.all_customers
         or exists (select 1 from user_access a where a.user_id = u.id and (
              (a.level = 'location' and a.target_id = b.id)
           or (a.level = 'campus'   and a.target_id = b.campus_id)
           or (a.level = 'customer' and a.target_id = c.client_id)
           or (a.level = 'branch'   and a.target_id = br.id)
           or (a.level = 'division' and a.target_id = br.division_id))))
$$;
revoke all on function public.user_building_ids(uuid) from public, anon, authenticated;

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
              a.level in ('division','branch')
           or (a.level = 'customer' and a.target_id is distinct from new.client_id)
           or (a.level = 'campus' and (select client_id from campuses where id = a.target_id) is distinct from new.client_id)
           or (a.level = 'location' and (select c.client_id from buildings b join campuses c on c.id = b.campus_id where b.id = a.target_id) is distinct from new.client_id))) then
      raise exception 'This login has access from another company. Remove it first.';
    end if;
  end if;
  return new;
end $$;

-- 5a. "Used by" counts for each location (Admin only)
CREATE OR REPLACE FUNCTION public.setup_usage() RETURNS TABLE(building_id uuid, certs integer, employees integer, in_use boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select b.id,
         (select count(*) from certifications x where x.building_id = b.id and x.voided_at is null)::int,
         (select count(*) from employees x where x.home_building_id = b.id)::int,
         exists (select 1 from certifications x where x.building_id = b.id)
      or exists (select 1 from employees x where x.home_building_id = b.id)
      or exists (select 1 from evals x where x.building_id = b.id)
      or exists (select 1 from appointments x where x.building_id = b.id)
      or exists (select 1 from eval_overrides x where x.building_id = b.id)
      or exists (select 1 from written_tests x where x.building_id = b.id)
      or exists (select 1 from transfers x where x.from_building_id = b.id or x.to_building_id = b.id)
      or exists (select 1 from user_access x where x.level = 'location' and x.target_id = b.id)
  from buildings b where is_admin()
$$;
revoke all on function public.setup_usage() from public, anon;
grant execute on function public.setup_usage() to authenticated;

-- 5b. Safe delete (Admin only): only when nothing uses it
CREATE OR REPLACE FUNCTION public.admin_delete_setup(p_level text, p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_used boolean;
begin
  if not is_admin() then raise exception 'Only an admin can delete setup items.'; end if;
  if p_level = 'location' then
    select s.in_use into v_used from setup_usage() s where s.building_id = p_id;
    if v_used is null then raise exception 'That location does not exist.'; end if;
    if v_used then raise exception 'This location is in use, so it can only be turned off.'; end if;
    delete from building_equipment where building_id = p_id;
    delete from doc_gate_rules where building_id = p_id;
    delete from buildings where id = p_id;
  elsif p_level = 'campus' then
    if exists (select 1 from buildings where campus_id = p_id) or exists (select 1 from evaluators where campus_id = p_id)
       or exists (select 1 from user_campuses where campus_id = p_id) or exists (select 1 from user_access where level = 'campus' and target_id = p_id) then
      raise exception 'This group still has locations or access tied to it, so it can only be turned off.';
    end if;
    delete from campuses where id = p_id;
  elsif p_level = 'customer' then
    if exists (select 1 from campuses where client_id = p_id) or exists (select 1 from app_users where client_id = p_id)
       or exists (select 1 from doc_types where client_id = p_id) or exists (select 1 from user_access where level = 'customer' and target_id = p_id) then
      raise exception 'This account still has groups, logins or access tied to it, so it can only be turned off.';
    end if;
    delete from clients where id = p_id;
  elsif p_level = 'branch' then
    if exists (select 1 from campuses where branch_id = p_id) or exists (select 1 from clients where branch_id = p_id)
       or exists (select 1 from user_access where level = 'branch' and target_id = p_id) then
      raise exception 'This branch still has groups or access tied to it, so it can only be turned off.';
    end if;
    delete from branches where id = p_id;
  elsif p_level = 'division' then
    if exists (select 1 from branches where division_id = p_id) or exists (select 1 from user_access where level = 'division' and target_id = p_id) then
      raise exception 'This division still has branches or access tied to it, so it can only be turned off.';
    end if;
    delete from divisions where id = p_id;
  else
    raise exception 'Unknown level %.', p_level;
  end if;
end $$;
revoke all on function public.admin_delete_setup(text, uuid) from public, anon;
grant execute on function public.admin_delete_setup(text, uuid) to authenticated;


-- 6. Roster import: a location name in more than one group needs a Group column.
--    (Same as before otherwise. An optional "group" value can come in with each row.)
CREATE OR REPLACE FUNCTION public.import_roster(p_rows jsonb, p_commit boolean DEFAULT false) RETURNS TABLE(row_no integer, eid text, employee_name text, building text, action text, message text)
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
         nullif(upper(trim(coalesce(x->>'group',''))), '')        as grp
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

    -- Required fields
    if v_action is null and (v_first is null or v_last is null) then
      v_action := 'error'; v_msg := 'First and last name are required.';
    end if;

    -- Building
    if v_action is null then
      if v_bcode is null then
        v_action := 'error'; v_msg := 'Location is required.';
      elsif v_bcode = 'B28' then
        v_action := 'error'; v_msg := 'B28 is no longer used. Pick B128, B528 or B628.';
      else
        select count(*) into v_n from buildings b join campuses c on c.id = b.campus_id
         where upper(b.code) = v_bcode and b.active and (v_grp is null or upper(c.name) = v_grp);
        if v_n > 1 then
          v_action := 'error'; v_msg := format('Location %s is in more than one group (%s). Add a Group column to the file.', v_bcode,
            (select string_agg(c.name, ', ' order by c.name) from buildings b join campuses c on c.id = b.campus_id where upper(b.code) = v_bcode and b.active));
        else
          select b.* into v_bld from buildings b join campuses c on c.id = b.campus_id
           where upper(b.code) = v_bcode and b.active and (v_grp is null or upper(c.name) = v_grp);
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
revoke all on function public.import_roster(jsonb, boolean) from public, anon;
grant execute on function public.import_roster(jsonb, boolean) to authenticated;

-- 7. One-time setup of today's sites (skipped once they are renamed)
do $$
declare v_on uuid; v_ko uuid; v_br uuid; v_c uuid; v_cl uuid; r record;
begin
  insert into divisions (name) values ('On-Site') on conflict do nothing;
  insert into divisions (name) values ('KOIS') on conflict do nothing;
  select id into v_on from divisions where lower(name) = 'on-site';
  select id into v_ko from divisions where lower(name) = 'kois';
  insert into branches (name, division_id) values ('82', v_on), ('86', v_on), ('88', v_on), ('63', v_ko), ('64', v_ko) on conflict do nothing;
  update branches set division_id = v_on where name in ('82','86','88') and division_id is null;
  update branches set division_id = v_ko where name in ('63','64') and division_id is null;

  -- Redlands -> 82 <account>, Mira Loma -> 86 <account>, Hesperia -> 88 <account>
  for r in select * from (values ('Redlands', '82'), ('Mira Loma', '86'), ('Hesperia', '88')) t(site, br) loop
    v_c := null; v_br := null;
    select id into v_br from branches where name = r.br;
    select id, client_id into v_c, v_cl from campuses where name = r.site and branch_id is null;
    if v_c is not null and not exists (select 1 from campuses where branch_id = v_br and client_id = v_cl) then
      update campuses set branch_id = v_br, name = r.br || ' ' || coalesce((select name from clients where id = v_cl), client_name) where id = v_c;
    end if;
  end loop;
end $$;

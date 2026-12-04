-- ============================================================================
-- R3: simultaneous assignments and account isolation (defect D3; requirements R-300 to R-303)
--
-- WHAT THIS CHANGES (plain words)
--   1. New table employee_assignments: "this person also works at this location, now".
--      A person still has one HOME location (employees.home_building_id). Extra
--      assignments are added on top, at any number of locations in any number of accounts,
--      at the same time. The home location counts as an assignment automatically.
--      Turning an assignment off (active = false) takes the person away from that
--      account again. Rows are never deleted: the on/off history stays.
--      Changes go through set_assignment(), which checks the caller. The browser has
--      read-only access to the table.
--   2. Who can see a person (my_employee_ids, can_see_employee, evaluator_can_see and the
--      "employees read" policy) now means: home location OR an active assignment at a
--      location the login can see. A Client login therefore sees people assigned to its
--      own account, wherever their home is.
--      DEVIATION from the old rule: Staff and Certifiers also see people assigned to
--      locations they hold, not only people whose home is there.
--   3. A Client login only sees RECORDS made at its own account's locations:
--      certifications, evals, training records, badges and transfers. Other roles are not
--      limited by this (can_see_building_rows is true for them).
--      Document files (employee-documents) open for a Client login only when a training
--      record at one of its locations points to that file.
--      Photos follow person visibility, as before.
--   4. badges get a building_id so the rule above can apply to cards. Old cards are
--      matched to a location only when the location code in the card number is unique in
--      the whole system; the rest stay empty and are hidden from Client logins (not deleted).
--      issue_badges now writes building_id.
--
-- WHAT THIS DOES NOT CHANGE
--   No table or column is dropped. No row is deleted. Row-level security stays on.
--   Nothing is granted to the anonymous role. Writes by other roles are unchanged.
--
-- Safe to run more than once. Run after R1 and R2.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Assignments
-- ---------------------------------------------------------------------------
create table if not exists public.employee_assignments (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees(id),
  building_id  uuid not null references public.buildings(id),
  active       boolean not null default true,
  assigned_on  date not null default current_date,
  ended_on     date,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (employee_id, building_id),
  check (ended_on is null or ended_on >= assigned_on)
);
create index if not exists employee_assignments_building_idx on public.employee_assignments (building_id) where active;
create index if not exists employee_assignments_employee_idx on public.employee_assignments (employee_id);

alter table public.employee_assignments enable row level security;

drop trigger if exists touch_employee_assignments on public.employee_assignments;
create trigger touch_employee_assignments before update on public.employee_assignments for each row execute function public.tg_touch();
drop trigger if exists audit_employee_assignments on public.employee_assignments;
create trigger audit_employee_assignments after insert or update on public.employee_assignments for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------------
-- 2. Who can see which person
-- ---------------------------------------------------------------------------
create or replace function public.user_employee_ids(p_user uuid) returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  select e.id from employees e where e.home_building_id in (select user_building_ids(p_user))
  union
  select a.employee_id from employee_assignments a
   where a.active and a.building_id in (select user_building_ids(p_user))
$$;

create or replace function public.my_employee_ids() returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  select e.id from employees e where e.home_building_id in (select my_building_ids())
  union
  select a.employee_id from employee_assignments a
   where a.active and a.building_id in (select my_building_ids())
$$;

create or replace function public.can_see_employee(p_employee uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select p_employee in (select my_employee_ids())
$$;

create or replace function public.evaluator_can_see(p_evaluator uuid, p_employee uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((
    select case when v.user_id is null then true
                else p_employee in (select user_employee_ids(v.user_id))
           end
    from evaluators v where v.id = p_evaluator), false)
$$;

revoke all on function public.user_employee_ids(uuid) from public, anon, authenticated;
revoke all on function public.my_employee_ids(), public.can_see_employee(uuid), public.evaluator_can_see(uuid, uuid) from public, anon;
grant execute on function public.my_employee_ids(), public.can_see_employee(uuid), public.evaluator_can_see(uuid, uuid) to authenticated;

drop policy if exists "employees read" on public.employees;
create policy "employees read" on public.employees for select to authenticated
  using (id in (select public.my_employee_ids()));

-- ---------------------------------------------------------------------------
-- 3. Records limited to the Client login's own account
-- ---------------------------------------------------------------------------
create or replace function public.can_see_building_rows(p_building uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select app_role() is distinct from 'client'
      or coalesce(p_building in (select my_building_ids()), false)
$$;
revoke all on function public.can_see_building_rows(uuid) from public, anon;
grant execute on function public.can_see_building_rows(uuid) to authenticated;

alter table public.badges add column if not exists building_id uuid references public.buildings(id);
create index if not exists badges_building_id_idx on public.badges (building_id);

-- Match old cards to a location only when the code in the card number is unique everywhere.
update public.badges bd
   set building_id = u.id
  from (select upper(code) as code, (array_agg(id))[1] as id from public.buildings group by upper(code) having count(*) = 1) u
 where bd.building_id is null
   and upper(substring(bd.card_no from '^FL-[0-9]+-([^-]+)')) = u.code;

create or replace function public.issue_badges(p_employee uuid) returns setof public.badges
language plpgsql security definer set search_path to 'public' as $$
declare v_emp employees%rowtype; c record; v_row badges;
begin
  if perm('badges') < 2 or not can_see_employee(p_employee) then
    raise exception 'You do not have access to print badges for this employee.';
  end if;
  select * into v_emp from employees where id = p_employee;
  if v_emp.status <> 'active' then raise exception '% % is not active.', v_emp.first_name, v_emp.last_name; end if;
  if v_emp.photo_path is null then raise exception '% % has no photo. Upload one first.', v_emp.first_name, v_emp.last_name; end if;
  if not exists (select 1 from badge_cards(p_employee)) then
    raise exception '% % has no active certifications.', v_emp.first_name, v_emp.last_name;
  end if;

  for c in select * from badge_cards(p_employee) loop
    insert into badges (employee_id, card_no, issued_on, expires_on, lines, reprint_number, building_id)
    values (p_employee, c.card_no, c.issued_on, c.expires_on, c.lines,
            (select count(*) + 1 from badges b where b.employee_id = p_employee and b.card_no = c.card_no),
            c.building_id)
    returning * into v_row;
    return next v_row;
  end loop;
end $$;
revoke all on function public.issue_badges(uuid) from public, anon;
grant execute on function public.issue_badges(uuid) to authenticated;

drop policy if exists "certifications read" on public.certifications;
create policy "certifications read" on public.certifications for select to authenticated
  using (employee_id in (select public.my_employee_ids()) and public.can_see_building_rows(building_id));

drop policy if exists "evals read" on public.evals;
create policy "evals read" on public.evals for select to authenticated
  using (employee_id in (select public.my_employee_ids()) and public.can_see_building_rows(building_id));

drop policy if exists "written_tests read" on public.written_tests;
create policy "written_tests read" on public.written_tests for select to authenticated
  using (employee_id in (select public.my_employee_ids()) and public.can_see_building_rows(building_id));

drop policy if exists "badges read" on public.badges;
create policy "badges read" on public.badges for select to authenticated
  using (employee_id in (select public.my_employee_ids()) and public.can_see_building_rows(building_id));

drop policy if exists "transfers read" on public.transfers;
create policy "transfers read" on public.transfers for select to authenticated
  using (employee_id in (select public.my_employee_ids())
         and (public.can_see_building_rows(from_building_id) or public.can_see_building_rows(to_building_id)));

drop policy if exists "assignments read" on public.employee_assignments;
create policy "assignments read" on public.employee_assignments for select to authenticated
  using (building_id in (select public.my_building_ids()));
revoke all on public.employee_assignments from anon, authenticated;
grant select on public.employee_assignments to authenticated;

-- Files: a Client login opens a document only when a training record at one of its locations points to it.
drop policy if exists "documents read" on storage.objects;
create policy "documents read" on storage.objects for select to authenticated
  using (bucket_id = 'employee-documents' and public.can_see_eid_folder(name) and public.client_can('test_scans')
         and (public.app_role() is distinct from 'client'
              or exists (select 1 from public.written_tests w
                          where w.file_path = storage.objects.name
                            and w.building_id in (select public.my_building_ids()))));

-- ---------------------------------------------------------------------------
-- 4. Changing assignments
-- ---------------------------------------------------------------------------
create or replace function public.set_assignment(p_employee uuid, p_building uuid, p_active boolean default true)
returns public.employee_assignments
language plpgsql security definer set search_path to 'public' as $$
declare v_home uuid; v_row employee_assignments;
begin
  if perm('employees') < 2 or app_role() = 'client' then
    raise exception 'Your login does not have permission to change assignments.';
  end if;
  if not can_see_employee(p_employee) then raise exception 'You do not have access to this employee.'; end if;
  if not can_see_building(p_building) then raise exception 'You do not have access to this location.'; end if;
  select home_building_id into v_home from employees where id = p_employee;
  if v_home = p_building then
    raise exception 'This is the person''s home location. Move the person instead to change it.';
  end if;
  if p_active and not exists (select 1 from buildings where id = p_building and active) then
    raise exception 'That location is turned off.';
  end if;
  insert into employee_assignments (employee_id, building_id, active, assigned_on, ended_on)
  values (p_employee, p_building, p_active, current_date, case when p_active then null else current_date end)
  on conflict (employee_id, building_id) do update
    set active = excluded.active,
        assigned_on = case when excluded.active and not employee_assignments.active then current_date else employee_assignments.assigned_on end,
        ended_on = case when excluded.active then null else current_date end
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.set_assignment(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_assignment(uuid, uuid, boolean) to authenticated;

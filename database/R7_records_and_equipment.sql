-- ============================================================================
-- R7_records_and_equipment.sql
-- Implements database requirements from Specs 11 & 12:
--   - D15: Enforce written_tests non-admin update guardrails & account/location checks
--   - D16: Scope building_equipment SELECT to locations the caller can see
--   - log_event: Allow 'Opened training file'
--   - Equipment RPCs: copy_location_equipment, import_location_equipment, equipment_usage
--
-- Target Supabase project: scxpmywzmqbgdficwwji
-- Safe to re-run (idempotent). No deletes, no drops.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. log_event: allow 'Opened training file' (Spec 11 A8)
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
    'Opened training file'
  ) then
    raise exception 'Unknown event.';
  end if;
  select o_email, o_role into v_email, v_role from audit_actor();
  insert into audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
  values (
    case when p_action = 'Opened training file' then 'written_tests' else 'auth' end,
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
-- 2. D15: written_tests guardrails on INSERT and UPDATE (Spec 11 A8 & Part B)
-- ----------------------------------------------------------------------------
create or replace function public.tg_written_tests_guard() returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_loc_client uuid;
  v_doc_client uuid;
  v_upload_mode text;
begin
  -- Allow SQL editor / service-role maintenance when no authenticated browser user
  if auth.uid() is null then
    return new;
  end if;

  -- Check 1: Location must be one the caller can see
  if not is_admin() and not can_see_building_rows(new.building_id) then
    raise exception 'You do not have access to that location.';
  end if;

  -- Check 2: Documentation type must apply to all accounts or to this location's account
  select c.client_id into v_loc_client
    from public.buildings b
    join public.campuses c on c.id = b.campus_id
   where b.id = new.building_id;

  select dt.client_id into v_doc_client
    from public.doc_types dt
   where dt.id = new.doc_type_id;

  if v_doc_client is not null and v_doc_client is distinct from v_loc_client then
    raise exception 'That documentation type does not apply to this location''s account.';
  end if;

  -- Check 3: Non-admin UPDATE may only attach a file when scan_pending or file_removed_at is set
  if tg_op = 'UPDATE' and not is_admin() then
    if not (old.scan_pending or old.file_removed_at is not null) then
      raise exception 'Only an Admin can edit a saved training record.';
    end if;

    if (new.employee_id, new.test_date, new.passed, new.score, new.proctor, new.notes,
        new.doc_type_id, new.cert_type_id, new.building_id, new.config_ids)
       is distinct from
       (old.employee_id, old.test_date, old.passed, old.score, old.proctor, old.notes,
        old.doc_type_id, old.cert_type_id, old.building_id, old.config_ids) then
      raise exception 'Only an Admin can edit a saved training record.';
    end if;

    if coalesce(trim(new.file_path), '') = '' then
      raise exception 'Attach the file before saving.';
    end if;

    -- Keep pending-scan uploader rule (R-106): confirming Certifier, or Staff when account allows
    if old.scan_pending and old.attested_by is not null and old.attested_by <> auth.uid() then
      select coalesce(
        (select cl.test_upload_mode from public.clients cl where cl.id = v_loc_client),
        (select s.test_upload_mode from public.app_settings s where s.id = 1),
        'certifier_only'
      ) into v_upload_mode;
      if v_upload_mode not in ('staff_or_certifier', 'any_staff', 'anyone') then
        raise exception 'Only the confirming Certifier or an Admin can upload this scan.';
      end if;
    end if;
  end if;

  return new;
end $$;

drop trigger if exists written_tests_guard on public.written_tests;
create trigger written_tests_guard
  before insert or update on public.written_tests
  for each row execute function public.tg_written_tests_guard();

-- ----------------------------------------------------------------------------
-- 3. D16: Limit building_equipment SELECT to locations caller can see (Spec 12)
-- ----------------------------------------------------------------------------
drop policy if exists "building_equipment read" on public.building_equipment;
create policy "building_equipment read" on public.building_equipment
  for select to authenticated
  using (public.is_admin() or public.can_see_building_rows(building_id));

-- ----------------------------------------------------------------------------
-- 4. RPC copy_location_equipment (Spec 12 EQ-60..EQ-67)
-- ----------------------------------------------------------------------------
create or replace function public.copy_location_equipment(
  p_from_location uuid,
  p_to_location uuid
) returns integer
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_count integer := 0;
  v_from_code text;
  v_to_code text;
  v_email text;
  v_role text;
begin
  if not is_admin() then
    raise exception 'Only an Admin can copy equipment between locations.';
  end if;
  if p_from_location = p_to_location then
    raise exception 'Choose two different locations.';
  end if;

  select code into v_from_code from public.buildings where id = p_from_location;
  select code into v_to_code from public.buildings where id = p_to_location;
  if v_from_code is null or v_to_code is null then
    raise exception 'Location not found.';
  end if;

  with missing as (
    select be.config_id
      from public.building_equipment be
      join public.equipment_configs ec on ec.id = be.config_id and ec.active = true
     where be.building_id = p_from_location
       and be.active = true
       and not exists (
         select 1 from public.building_equipment t
          where t.building_id = p_to_location
            and t.config_id = be.config_id
            and t.active = true
       )
  ),
  upserted as (
    insert into public.building_equipment (building_id, config_id, active)
    select p_to_location, m.config_id, true from missing m
    on conflict (building_id, config_id) do update set active = true
    returning config_id
  )
  select count(*) into v_count from upserted;

  if v_count > 0 then
    select o_email, o_role into v_email, v_role from audit_actor();
    insert into public.audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
    values (
      'building_equipment',
      p_to_location,
      v_to_code,
      'Copied equipment',
      v_email,
      v_role,
      format('%s machine%s from %s to %s', v_count, case when v_count = 1 then '' else 's' end, v_from_code, v_to_code)
    );
  end if;

  return v_count;
end $$;

revoke all on function public.copy_location_equipment(uuid, uuid) from public;
grant execute on function public.copy_location_equipment(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPC import_location_equipment (Spec 12 EQ-75..EQ-83)
-- ----------------------------------------------------------------------------
create or replace function public.import_location_equipment(
  p_changes jsonb,
  p_file_name text default 'import'
) returns table(row_no integer, ok boolean, message text)
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_item jsonb;
  v_row integer;
  v_loc uuid;
  v_cfg uuid;
  v_active boolean;
  v_on integer := 0;
  v_off integer := 0;
  v_err integer := 0;
  v_email text;
  v_role text;
begin
  if not is_admin() then
    raise exception 'Only an Admin can import equipment by location.';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb)) loop
    v_row := coalesce((v_item ->> 'row_no')::integer, 0);
    begin
      v_loc := (v_item ->> 'location_id')::uuid;
      v_cfg := (v_item ->> 'config_id')::uuid;
      v_active := (v_item ->> 'active')::boolean;

      if v_active then
        if not exists (select 1 from public.equipment_configs where id = v_cfg and active = true) then
          raise exception 'That combo is turned off under Equipment combos.';
        end if;
        insert into public.building_equipment (building_id, config_id, active)
        values (v_loc, v_cfg, true)
        on conflict (building_id, config_id) do update set active = true;
        v_on := v_on + 1;
      else
        update public.building_equipment
           set active = false
         where building_id = v_loc and config_id = v_cfg;
        v_off := v_off + 1;
      end if;

      row_no := v_row; ok := true; message := null;
      return next;
    exception when others then
      v_err := v_err + 1;
      row_no := v_row; ok := false; message := sqlerrm;
      return next;
    end;
  end loop;

  select o_email, o_role into v_email, v_role from audit_actor();
  insert into public.audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
  values (
    'building_equipment',
    null,
    left(coalesce(p_file_name, 'import'), 80),
    'Imported equipment by location',
    v_email,
    v_role,
    format('%s: %s turned on, %s turned off, %s error%s',
           left(coalesce(p_file_name, 'import'), 80), v_on, v_off, v_err, case when v_err = 1 then '' else 's' end)
  );
end $$;

revoke all on function public.import_location_equipment(jsonb, text) from public;
grant execute on function public.import_location_equipment(jsonb, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. RPC equipment_usage (Spec 12 A6: "Used by N active combos" & turn-off cert counts)
-- ----------------------------------------------------------------------------
create or replace function public.equipment_usage() returns jsonb
language sql stable security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'types', coalesce((
      select jsonb_object_agg(type_id::text, cnt)
      from (select type_id, count(*)::int as cnt from public.equipment_configs where active = true group by type_id) t
    ), '{}'::jsonb),
    'brands', coalesce((
      select jsonb_object_agg(brand_id::text, cnt)
      from (select brand_id, count(*)::int as cnt from public.equipment_configs where active = true group by brand_id) b
    ), '{}'::jsonb),
    'attachments', coalesce((
      select jsonb_object_agg(attachment_id::text, cnt)
      from (select attachment_id, count(*)::int as cnt from public.equipment_configs where active = true group by attachment_id) a
    ), '{}'::jsonb),
    'power_trains', coalesce((
      select jsonb_object_agg(power_train_id::text, cnt)
      from (select power_train_id, count(*)::int as cnt from public.equipment_configs where active = true group by power_train_id) p
    ), '{}'::jsonb),
    'combo_certs', coalesce((
      select jsonb_object_agg(config_id::text, cnt)
      from (
        select config_id, count(distinct employee_id)::int as cnt
        from public.certifications
        where superseded_by is null and voided_at is null and expires_on >= current_date
        group by config_id
      ) cc
    ), '{}'::jsonb),
    'location_combo_certs', coalesce((
      select jsonb_object_agg(building_id::text || ':' || config_id::text, cnt)
      from (
        select building_id, config_id, count(distinct employee_id)::int as cnt
        from public.certifications
        where superseded_by is null and voided_at is null and expires_on >= current_date
        group by building_id, config_id
      ) lcc
    ), '{}'::jsonb)
  );
$$;

revoke all on function public.equipment_usage() from public;
grant execute on function public.equipment_usage() to authenticated;

commit;

-- Verification output
select 'R7 applied' as status,
       (select count(*) from pg_trigger where tgname = 'written_tests_guard') as d15_trigger,
       (select count(*) from pg_policies where tablename = 'building_equipment' and policyname = 'building_equipment read') as d16_policy,
       (select count(*) from pg_proc where proname in ('copy_location_equipment','import_location_equipment','equipment_usage')) as eq_rpcs;

-- ============================================================================
-- R9: historical certification card import RPC
--
-- WHAT THIS ADDS (plain words)
--   Adds import_historical_certs(p_rows, p_commit, p_client) so an admin can
--   preview (p_commit = false) and import (p_commit = true) historical
--   certifications parsed from legacy badge/license workbooks (e.g. stacked
--   card sheets with employee details, building, evaluator, equipment combo,
--   and eval date).
--
--   - Creates missing employees (source = 'import') at the card's building.
--   - For existing active employees at another building, adds an active
--     employee_assignments row instead of moving their home location.
--   - Never modifies terminated employees or deletes any business records.
--   - Skips duplicate certifications already on file for the same employee,
--     building, equipment combo, and eval date.
--   - Inserts historical evals with source = 'migration' (admin-only per
--     tg_eval_validate) so tg_eval_issue_cert automatically creates the
--     certification and supersedes older ones without requiring legacy
--     training documents that predate this app.
--
-- SAFE TO RE-RUN: idempotent CREATE OR REPLACE FUNCTION.
-- ============================================================================

create or replace function public.import_historical_certs(
  p_rows   jsonb,
  p_commit boolean default false,
  p_client uuid default null::uuid
)
returns table(
  row_no        integer,
  eid           text,
  employee_name text,
  building      text,
  equipment     text,
  eval_date     date,
  action        text,
  message       text,
  employee_id   uuid
)
language plpgsql
security definer
set search_path to 'public'
as $_$
declare
  r             record;
  v_eid         bigint;
  v_first       text;
  v_last        text;
  v_bcode       text;
  v_agency      text;
  v_eval_date   date;
  v_notes       text;
  v_bld         buildings%rowtype;
  v_n           int;
  v_ag          uuid;
  v_emp         employees%rowtype;
  v_emp_id      uuid;
  v_cfg_id      uuid;
  v_cfg_label   text;
  v_eval_id     uuid;
  v_cert_type   uuid;
  v_names       int;
  v_first_dup   int;
  v_action      text;
  v_msg         text;
  v_client      uuid;
  v_eq_type     text;
  v_brand       text;
  v_attach      text;
  v_power       text;
  v_eval_name   text;
  v_cfg_uuid    uuid;
  v_ev_uuid     uuid;
  v_ct_uuid     uuid;
begin
  if perm('import') < 1 or not is_admin() then
    raise exception 'Only an admin with import permission can import historical certifications.';
  end if;

  drop table if exists _hist_in;
  create temp table _hist_in on commit drop as
  select
    (x->>'row')::int                                                                 as row_no,
    nullif(regexp_replace(coalesce(x->>'eid', ''), '\s|\.0+$', '', 'g'), '')         as eid_txt,
    nullif(regexp_replace(trim(coalesce(x->>'first_name', '')), '\s+', ' ', 'g'), '') as first_name,
    nullif(regexp_replace(trim(coalesce(x->>'last_name', '')), '\s+', ' ', 'g'), '')  as last_name,
    nullif(upper(trim(coalesce(x->>'building', ''))), '')                            as bcode,
    nullif(upper(trim(coalesce(x->>'agency', ''))), '')                              as agency,
    nullif(trim(coalesce(x->>'account', '')), '')                                    as acct,
    nullif(trim(coalesce(x->>'config_id', '')), '')                                  as config_id_txt,
    nullif(trim(coalesce(x->>'equipment_type', '')), '')                             as equipment_type,
    nullif(trim(coalesce(x->>'brand', '')), '')                                      as brand,
    nullif(trim(coalesce(x->>'attachment', '')), '')                                 as attachment,
    nullif(trim(coalesce(x->>'power_train', '')), '')                                as power_train,
    nullif(trim(coalesce(x->>'evaluator_id', '')), '')                               as evaluator_id_txt,
    nullif(trim(coalesce(x->>'evaluator', '')), '')                                  as evaluator_name,
    nullif(trim(coalesce(x->>'eval_date', '')), '')                                  as eval_date_txt,
    nullif(trim(coalesce(x->>'cert_type_id', '')), '')                               as cert_type_id_txt,
    nullif(trim(coalesce(x->>'notes', '')), '')                                      as notes
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x;

  -- Track exact duplicates already accepted within this batch
  drop table if exists _hist_seen;
  create temp table _hist_seen (
    row_no    int,
    eid_txt   text,
    bld_id    uuid,
    cfg_id    uuid,
    eval_date date
  ) on commit drop;

  for r in select * from _hist_in order by row_no loop
    v_action    := null;
    v_msg       := null;
    v_emp_id    := null;
    v_cfg_id    := null;
    v_eval_id   := null;
    v_cert_type := null;
    v_eval_date := null;
    v_bld       := null;
    v_emp       := null;
    v_first     := r.first_name;
    v_last      := r.last_name;
    v_bcode     := r.bcode;
    v_agency    := coalesce(r.agency, 'KIMCO');
    v_eq_type   := r.equipment_type;
    v_brand     := r.brand;
    v_attach    := r.attachment;
    v_power     := r.power_train;
    v_eval_name := r.evaluator_name;
    v_cfg_label := concat_ws(' · ', v_eq_type, v_brand, v_attach, v_power);
    v_notes     := coalesce(r.notes, 'Imported from historical certification sheet');

    -- 1. EID
    if r.eid_txt is null or r.eid_txt !~ '^\d{1,12}$' then
      v_action := 'error';
      v_msg    := 'EID is missing or not a number.';
    else
      v_eid := r.eid_txt::bigint;
    end if;

    -- 2. EID collision with different names inside the file
    if v_action is null then
      select count(distinct lower(coalesce(i.first_name, '') || ' ' || coalesce(i.last_name, '')))
        into v_names
        from _hist_in i
       where i.eid_txt = r.eid_txt;
      if v_names > 1 then
        v_action := 'error';
        v_msg    := 'This EID is on different names in the file. Fix the EID before importing.';
      end if;
    end if;

    -- 3. Required name
    if v_action is null and (v_first is null or v_last is null) then
      v_action := 'error';
      v_msg    := 'First and last name are required.';
    end if;

    -- 4. Account (picked on screen or supplied per row)
    v_client := p_client;
    if v_action is null and r.acct is not null then
      select cl.id into v_client
        from clients cl
       where upper(cl.code) = upper(r.acct) or upper(cl.name) = upper(r.acct);
      if v_client is null then
        v_action := 'error';
        v_msg    := format('Account %s is not set up.', r.acct);
      elsif p_client is not null and v_client <> p_client then
        v_action := 'error';
        v_msg    := 'This row is for a different account than the one you picked.';
      end if;
    end if;

    -- 5. Building
    if v_action is null then
      if v_bcode is null then
        v_action := 'error';
        v_msg    := 'Building / location code is required.';
      else
        select count(*) into v_n
          from buildings b
          join campuses c on c.id = b.campus_id
         where upper(b.code) = v_bcode
           and b.active
           and (v_client is null or c.client_id = v_client);
        if v_n > 1 then
          v_action := 'error';
          v_msg    := format('Location %s is in more than one account/group. Pick the account first.', v_bcode);
        else
          select b.* into v_bld
            from buildings b
            join campuses c on c.id = b.campus_id
           where upper(b.code) = v_bcode
             and b.active
             and (v_client is null or c.client_id = v_client);
          if v_bld.id is null then
            v_action := 'error';
            v_msg    := format('Location %s is not set up. Add it in Accounts and locations first.', v_bcode);
          elsif not can_see_campus(v_bld.campus_id) then
            v_action := 'error';
            v_msg    := format('You do not have access to location %s.', v_bcode);
          end if;
        end if;
      end if;
    end if;

    -- 6. Eval date
    if v_action is null then
      if r.eval_date_txt is null then
        v_action := 'error';
        v_msg    := 'Eval date is missing.';
      else
        begin
          v_eval_date := r.eval_date_txt::date;
        exception when others then
          v_action := 'error';
          v_msg    := format('Eval date "%s" is not a valid date.', r.eval_date_txt);
        end;
        if v_action is null and v_eval_date > today_at(v_bld.id) then
          v_action := 'error';
          v_msg    := 'Eval date cannot be in the future.';
        end if;
      end if;
    end if;

    -- 7. Agency
    if v_action is null then
      select a.id into v_ag
        from agencies a
       where upper(a.name) = v_agency
         and a.active;
      if v_ag is null then
        v_action := 'error';
        v_msg    := format('Agency %s is not set up. Add it in Setup > Agencies first.', v_agency);
      end if;
    end if;

    -- 8. Equipment combo
    if v_action is null then
      if r.config_id_txt is not null then
        begin
          v_cfg_uuid := r.config_id_txt::uuid;
        exception when others then
          v_cfg_uuid := null;
        end;
        select ec.id,
               concat_ws(' · ', et.name, br.name, at.name, pt.name)
          into v_cfg_id, v_cfg_label
          from equipment_configs ec
          join equipment_types et on et.id = ec.equipment_type_id
          join brands br          on br.id = ec.brand_id
          join attachments at     on at.id = ec.attachment_id
          join power_trains pt    on pt.id = ec.power_train_id
         where ec.id = v_cfg_uuid;
      end if;

      if v_cfg_id is null and v_eq_type is not null then
        select ec.id,
               concat_ws(' · ', et.name, br.name, at.name, pt.name)
          into v_cfg_id, v_cfg_label
          from equipment_configs ec
          join equipment_types et on et.id = ec.equipment_type_id
          join brands br          on br.id = ec.brand_id
          join attachments at     on at.id = ec.attachment_id
          join power_trains pt    on pt.id = ec.power_train_id
         where upper(et.name) = upper(v_eq_type)
           and upper(br.name) = upper(coalesce(v_brand, ''))
           and upper(at.name) = upper(coalesce(v_attach, ''))
           and upper(pt.name) = upper(coalesce(v_power, ''))
         order by ec.active desc
         limit 1;
      end if;

      if v_cfg_id is null then
        v_action := 'error';
        v_msg    := format('Equipment combo "%s" is not matched. Map it above or add it in Equipment combos.', coalesce(nullif(v_cfg_label, ''), 'blank'));
      end if;
    end if;

    -- 9. Evaluator
    if v_action is null then
      if r.evaluator_id_txt is not null then
        begin
          v_ev_uuid := r.evaluator_id_txt::uuid;
        exception when others then
          v_ev_uuid := null;
        end;
        select ev.id into v_eval_id from evaluators ev where ev.id = v_ev_uuid;
      end if;

      if v_eval_id is null and v_eval_name is not null then
        select ev.id into v_eval_id
          from evaluators ev
         where upper(trim(ev.full_name)) = upper(trim(v_eval_name))
         order by ev.active desc
         limit 1;
      end if;

      if v_eval_id is null then
        v_action := 'error';
        v_msg    := format('Evaluator "%s" is not set up. Map it above or add them in Setup > Evaluators.', coalesce(v_eval_name, 'blank'));
      end if;
    end if;

    -- 10. Cert type (optional: falls back to first active cert_type)
    if v_action is null then
      if r.cert_type_id_txt is not null then
        begin
          v_ct_uuid := r.cert_type_id_txt::uuid;
        exception when others then
          v_ct_uuid := null;
        end;
        select ct.id into v_cert_type from cert_types ct where ct.id = v_ct_uuid and ct.active;
      end if;
      if v_cert_type is null then
        select ct.id into v_cert_type from cert_types ct where ct.active order by ct.sort_order, ct.name limit 1;
      end if;
    end if;

    -- 11. Duplicate within the same file
    if v_action is null then
      select s.row_no into v_first_dup
        from _hist_seen s
       where s.eid_txt = r.eid_txt
         and s.bld_id = v_bld.id
         and s.cfg_id = v_cfg_id
         and s.eval_date = v_eval_date
       limit 1;
      if v_first_dup is not null then
        v_action := 'skip';
        v_msg    := format('Duplicate of row %s in this file.', v_first_dup);
      else
        insert into _hist_seen (row_no, eid_txt, bld_id, cfg_id, eval_date)
        values (r.row_no, r.eid_txt, v_bld.id, v_cfg_id, v_eval_date);
      end if;
    end if;

    -- 12. Existing employee & existing certification check
    if v_action is null then
      select * into v_emp from employees e where e.bullhorn_id = v_eid;
      if v_emp.id is null then
        v_action := 'new';
        v_msg    := format('Create employee at %s and import certification.', v_bld.code);
      elsif not can_see_employee(v_emp.id) then
        v_action := 'error';
        v_msg    := 'This EID belongs to an employee at a location you do not have access to.';
      elsif v_emp.status = 'terminated' then
        v_action := 'skip';
        v_msg    := 'Marked terminated in the app. Not changed by import.';
      else
        v_emp_id := v_emp.id;
        if exists (
          select 1
            from evals ev
           where ev.employee_id = v_emp.id
             and ev.building_id = v_bld.id
             and ev.config_id = v_cfg_id
             and ev.eval_date = v_eval_date
             and ev.passed
             and ev.replaced_by is null
        ) then
          v_action := 'skip';
          v_msg    := 'Certification already on file for this date.';
        elsif v_emp.home_building_id <> v_bld.id then
          v_action := 'add_cert';
          v_msg    := format('Assign to %s and import certification.', v_bld.code);
        else
          v_action := 'add_cert';
          v_msg    := 'Import historical certification.';
        end if;
      end if;
    end if;

    -- 13. Apply changes when committing
    if p_commit and v_action in ('new', 'add_cert') then
      if v_action = 'new' then
        -- Re-check in case an earlier row in this batch created the employee
        select * into v_emp from employees e where e.bullhorn_id = v_eid;
        if v_emp.id is null then
          insert into employees (bullhorn_id, first_name, last_name, agency_id, home_building_id, source)
          values (v_eid, v_first, v_last, v_ag, v_bld.id, 'import')
          returning * into v_emp;
        elsif v_emp.home_building_id <> v_bld.id then
          insert into employee_assignments (employee_id, building_id, active, assigned_on, ended_on)
          values (v_emp.id, v_bld.id, true, least(current_date, v_eval_date), null)
          on conflict (employee_id, building_id) do update
            set active = true,
                ended_on = null;
        end if;
        v_emp_id := v_emp.id;
      else
        if v_emp.home_building_id <> v_bld.id then
          insert into employee_assignments (employee_id, building_id, active, assigned_on, ended_on)
          values (v_emp.id, v_bld.id, true, least(current_date, v_eval_date), null)
          on conflict (employee_id, building_id) do update
            set active = true,
                ended_on = null;
        end if;
        v_emp_id := v_emp.id;
      end if;

      insert into evals (
        employee_id, building_id, config_id, evaluator_id,
        eval_date, passed, notes, source, cert_type_id
      )
      values (
        v_emp_id, v_bld.id, v_cfg_id, v_eval_id,
        v_eval_date, true, v_notes, 'migration', v_cert_type
      );
    end if;

    row_no        := r.row_no;
    eid           := r.eid_txt;
    employee_name := concat_ws(' ', v_first, v_last);
    building      := v_bcode;
    equipment     := v_cfg_label;
    eval_date     := v_eval_date;
    action        := v_action;
    message       := v_msg;
    employee_id   := v_emp_id;
    return next;
  end loop;
end $_$;

revoke all on function public.import_historical_certs(jsonb, boolean, uuid) from public, anon;
grant execute on function public.import_historical_certs(jsonb, boolean, uuid) to authenticated;

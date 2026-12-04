-- 38_test_upload_setting.sql
-- Per-customer setting for when the written test file must be uploaded.
--
-- What it changes (plain words):
--   1. Each client (customer) gets a "Written test upload" setting with 3 choices:
--        at_eval          = Required at the eval (default). The Certifier uploads the file during the eval.
--                           "Scan later" is not allowed.
--        certifier_later  = Certifier can scan later. The Certifier confirms the paper test with their
--                           password and uploads the scan later. Only that Certifier (or an Admin) can upload it.
--        anyone_later     = Certifier or staff later. Same as before: anyone with test access can upload it.
--      A campus with no client uses "Required at the eval".
--   2. "Scan later" (record_paper_test) is refused when the customer is set to Required at the eval.
--   3. Uploading a missing scan is limited to the Certifier who confirmed it (or an Admin),
--      unless the customer is set to "Certifier or staff later".
--
-- What it does not change: security rules (row-level security), overrides, or any existing record.
-- Nothing is deleted.
--
-- Safe to run more than once.

-- 1. The setting
alter table public.clients add column if not exists test_upload text not null default 'at_eval';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clients_test_upload_check') then
    alter table public.clients add constraint clients_test_upload_check
      check (test_upload in ('at_eval', 'certifier_later', 'anyone_later'));
  end if;
end $$;

-- Which choice applies at a building (through its campus and client). No client = at_eval.
CREATE OR REPLACE FUNCTION public.test_upload_mode(p_building uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select cl.test_upload
                     from buildings b
                     join campuses ca on ca.id = b.campus_id
                     join clients cl on cl.id = ca.client_id
                    where b.id = p_building), 'at_eval');
$$;
revoke all on function public.test_upload_mode(uuid) from public;
grant execute on function public.test_upload_mode(uuid) to authenticated;

-- 2. "Scan later" follows the setting (same as before, plus the check marked "Added in file 38")
CREATE OR REPLACE FUNCTION public.record_paper_test(p_employee uuid, p_doc_type uuid, p_cert_type uuid, p_building uuid, p_test_date date, p_passed boolean, p_score numeric, p_password text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id uuid; v_d doc_types%rowtype; v_days int;
begin
  if app_role() is null or app_role() = 'client' or perm('evals') < 1 then
    raise exception 'Your login cannot record tests at an eval.'; end if;
  if not (is_admin() or can_see_employee(p_employee) or exists (
      select 1 from appointments a where a.employee_id = p_employee and a.status in ('requested','accepted','proposed')
        and a.evaluator_id in (select my_evaluator_ids()))) then
    raise exception 'Employee not found.'; end if;
  select * into v_d from doc_types where id = p_doc_type and active;
  if v_d.id is null or not v_d.is_test then raise exception 'Pick a test type.'; end if;
  if p_cert_type is null or not exists (select 1 from cert_types where id = p_cert_type and active) then raise exception 'Pick the certification type.'; end if;
  if p_test_date is null or p_test_date > current_date then raise exception 'The test date cannot be in the future.'; end if;
  if p_passed is null then raise exception 'Mark the test as passed or failed.'; end if;
  if p_score is not null and (p_score < 0 or p_score > 100) then raise exception 'Score must be between 0 and 100.'; end if;
  -- Added in file 38
  if test_upload_mode(p_building) = 'at_eval' then
    raise exception 'This customer requires the test file to be uploaded at the eval. Use Upload test.'; end if;
  if not verify_my_password(p_password) then raise exception 'That password is not correct.'; end if;
  select scan_due_days into v_days from app_settings where id = 1;
  insert into written_tests (employee_id, doc_type_id, cert_type_id, building_id, test_date, passed, score, proctor,
                             scan_pending, scan_due_at, attested_by, attested_at, created_by)
  values (p_employee, p_doc_type, p_cert_type, p_building, p_test_date, p_passed, p_score,
          (select coalesce(full_name, email) from app_users where id = auth.uid()),
          true, now() + make_interval(days => coalesce(v_days, 1)), auth.uid(), now(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.record_paper_test(uuid, uuid, uuid, uuid, date, boolean, numeric, text) from public;
grant execute on function public.record_paper_test(uuid, uuid, uuid, uuid, date, boolean, numeric, text) to authenticated;

-- 3. Who can upload a missing scan (same as before, plus the check marked "Added in file 38")
CREATE OR REPLACE FUNCTION public.tg_scan_uploaded() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if coalesce(new.file_path, '') <> '' and new.file_path is distinct from old.file_path then
    -- Added in file 38
    if old.scan_pending and not is_admin() and old.attested_by is distinct from auth.uid()
       and test_upload_mode(old.building_id) <> 'anyone_later' then
      raise exception 'Only the Certifier who confirmed this test, or an Admin, can upload the scan.';
    end if;
    new.scan_pending := false;
    new.file_removed_at := null;
    new.file_removed_reason := null;
  end if;
  return new;
end $$;

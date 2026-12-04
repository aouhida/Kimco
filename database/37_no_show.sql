-- 37_no_show.sql
-- Lets a Certifier mark "No-show" on the new Today's evals screen.
--
-- What it changes (plain words):
--   The function the app uses to answer eval appointments (Accept, Decline, Propose new time)
--   gets one more answer: "No-show". Only the Certifier on that appointment, or an Admin,
--   can use it, and only on or after the eval date. The appointment is closed as "No-show",
--   and the staff member who scheduled it gets a note in their inbox (that part already exists).
--
-- What it does not change: tables, security rules, or any other answer. Nothing is deleted.
--
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.respond_appointment(p_id uuid, p_action text, p_note text DEFAULT NULL::text, p_date date DEFAULT NULL::date, p_time time without time zone DEFAULT NULL::time without time zone) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v appointments%rowtype; v_is_eval boolean; v_is_staff boolean; v_note text;
begin
  if app_role() is null or app_role() = 'client' then raise exception 'Your login cannot respond to eval appointments.'; end if;
  select * into v from appointments where id = p_id for update;
  if v.id is null then raise exception 'Appointment not found.'; end if;
  v_is_eval  := is_admin() or v.evaluator_id in (select my_evaluator_ids());
  v_is_staff := is_admin() or (perm('schedule') >= 1 and can_see_employee(v.employee_id));
  if v.status in ('completed','canceled','no_show') then raise exception 'This appointment is closed.'; end if;

  if p_action = 'accept' and v.status = 'requested' then
    if not v_is_eval then raise exception 'Only the assigned evaluator can accept this request.'; end if;
    update appointments set status = 'accepted', status_note = null, status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_action = 'accept' and v.status = 'proposed' then
    if not v_is_staff then raise exception 'Only staff who schedule evals can accept a proposed time.'; end if;
    update appointments set appt_date = proposed_date, appt_time = proposed_time, proposed_date = null, proposed_time = null,
           status = 'accepted', status_note = 'Proposed time accepted', status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now()
     where id = p_id;
  elsif p_action = 'decline' then
    if not v_is_eval then raise exception 'Only the assigned evaluator can decline.'; end if;
    if v.status not in ('requested','accepted','proposed') then raise exception 'This appointment cannot be declined now.'; end if;
    v_note := reason_check('decline', p_note, true, 'declining');
    update appointments set status = 'declined', status_note = v_note, proposed_date = null, proposed_time = null,
           status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_action = 'propose' then
    if not v_is_eval then raise exception 'Only the assigned evaluator can propose a new time.'; end if;
    if v.status not in ('requested','accepted','proposed') then raise exception 'A new time cannot be proposed now.'; end if;
    if p_date is null or p_time is null then raise exception 'Pick the new date and time.'; end if;
    if p_date < current_date then raise exception 'The new date cannot be in the past.'; end if;
    v_note := reason_check('propose', p_note, false, 'the new time');
    update appointments set status = 'proposed', proposed_date = p_date, proposed_time = p_time, status_note = v_note,
           status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_action = 'no_show' then
    -- Added in file 37: the assigned Certifier (or Admin) marks that the person did not show up.
    -- The existing notify trigger tells the staff member who scheduled it, so they can reschedule.
    if not v_is_eval then raise exception 'Only the assigned evaluator can mark a no-show.'; end if;
    if v.status not in ('requested','accepted','proposed') then raise exception 'This appointment cannot be marked as a no-show now.'; end if;
    if v.appt_date > current_date then raise exception 'A no-show can only be marked on or after the eval date.'; end if;
    update appointments set status = 'no_show', status_note = nullif(trim(coalesce(p_note, '')), ''), proposed_date = null, proposed_time = null,
           status_changed_at = now(), status_changed_by = auth.uid(), updated_at = now() where id = p_id;
  else
    raise exception 'That action is not available for this appointment right now.';
  end if;
end $$;

-- Keep the same access as before: signed-in users only.
revoke all on function public.respond_appointment(uuid, text, text, date, time without time zone) from public;
grant execute on function public.respond_appointment(uuid, text, text, date, time without time zone) to authenticated;

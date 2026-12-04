-- 35_appointments_overrides_views_invoker.sql
-- Fixes the last two "Security Definer View" warnings: v_appointments and v_overrides.
--
-- What it changes (plain words):
--   1. Both views now read the tables with the signed-in user's rights, so the normal
--      row-level security rules apply to them (same as v_removed_files in file 34).
--   2. Adds a small helper, user_display_name(), that returns only a person's display
--      name. The views use it for "Requested by" and "Reviewed by".
--      Why: Certifiers and Staff can't read other people's login records (by design).
--      Without the helper, those names would go blank for them on the Calendar,
--      appointment details and Overrides screens.
--
-- What users see: no change. Same rows, same columns, same names for every role
--   (checked on a local copy with the DC test data: Admin, Staff, Certifier, Client).
--
-- Safe to run more than once.

-- Helper: display name only (full name, or email if no name). Signed-in app users only, not Client logins.
create or replace function public.user_display_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(u.full_name, u.email) from app_users u
  where u.id = p_user and app_role() is not null and app_role() <> 'client'
$$;
revoke all on function public.user_display_name(uuid) from public, anon;
grant execute on function public.user_display_name(uuid) to authenticated;

-- Appointments (Calendar, appointment details, dashboard). Same columns as before.
create or replace view public.v_appointments with (security_invoker = on) as
 SELECT a.id,
    a.appt_date,
    a.appt_time,
    a.duration_min,
    a.status,
    a.status_note,
    a.status_changed_at,
    a.notes,
    a.config_ids,
    a.created_at,
    a.updated_at,
    a.employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    e.status AS employee_status,
    a.building_id,
    b.code AS building,
    c.name AS campus,
    b.campus_id,
    a.evaluator_id,
    v.full_name AS evaluator,
    v.user_id AS evaluator_user_id,
    a.requested_by,
    public.user_display_name(a.requested_by) AS requested_by_name,
    a.cert_type_id,
    ct.name AS cert_type,
        CASE
            WHEN (a.status = ANY (ARRAY['completed'::text, 'canceled'::text, 'no_show'::text])) THEN '{}'::text[]
            ELSE public.missing_gates(a.employee_id, a.building_id, 'eval'::text, a.appt_date)
        END AS due_at_visit,
    a.proposed_date,
    a.proposed_time,
    ct.code AS cert_type_code,
    ct.icon AS cert_icon,
    ct.color AS cert_color,
    ( SELECT count(*) AS count
           FROM public.appointment_messages m
          WHERE (m.appointment_id = a.id)) AS message_count
   FROM (((((public.appointments a
     JOIN public.employees e ON ((e.id = a.employee_id)))
     JOIN public.buildings b ON ((b.id = a.building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     JOIN public.evaluators v ON ((v.id = a.evaluator_id)))
     LEFT JOIN public.cert_types ct ON ((ct.id = a.cert_type_id)))
  WHERE ((( SELECT public.app_role() AS app_role) IS NOT NULL) AND (( SELECT public.app_role() AS app_role) <> 'client'::text) AND ((((( SELECT public.perm('calendar'::text) AS perm) >= 1) OR (( SELECT public.perm('schedule'::text) AS perm) >= 1)) AND (a.employee_id IN ( SELECT public.my_employee_ids() AS my_employee_ids))) OR (a.evaluator_id IN ( SELECT public.my_evaluator_ids() AS my_evaluator_ids))));

-- Overrides screen. Same columns as before.
create or replace view public.v_overrides with (security_invoker = on) as
 SELECT o.id,
    o.requested_at,
    o.status,
    o.eval_date,
    o.employee_id,
    e.bullhorn_id,
    e.first_name,
    e.last_name,
    b.code AS building,
    c.name AS campus,
    v.full_name AS evaluator,
    o.missing,
    o.reason,
    public.user_display_name(o.requested_by) AS requested_by_name,
    o.reviewed_at,
    public.user_display_name(o.reviewed_by) AS reviewed_by_name,
    o.review_note,
    o.appointment_id,
    ( SELECT count(*) AS count
           FROM public.certifications ce
          WHERE (ce.override_id = o.id)) AS cert_count,
    ( SELECT string_agg((concat_ws(' · '::text, q.equipment_type, q.brand, q.attachment, q.power_train) ||
                CASE
                    WHEN x.passed THEN ' (pass)'::text
                    ELSE ' (fail)'::text
                END), '; '::text) AS string_agg
           FROM (public.evals x
             JOIN public.v_equipment q ON ((q.config_id = x.config_id)))
          WHERE (x.override_id = o.id)) AS equipment
   FROM ((((public.eval_overrides o
     JOIN public.employees e ON ((e.id = o.employee_id)))
     JOIN public.buildings b ON ((b.id = o.building_id)))
     JOIN public.campuses c ON ((c.id = b.campus_id)))
     LEFT JOIN public.evaluators v ON ((v.id = o.evaluator_id)))
  WHERE (( SELECT public.is_admin() AS is_admin) OR (o.requested_by = ( SELECT auth.uid() AS uid)));

-- Check (read only): views in public that still run with the owner's rights.
-- After this fix, the list should be empty.
select c.relname as view_still_owner_rights
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'v'
  and not coalesce(c.reloptions @> array['security_invoker=true'], false)
  and not coalesce(c.reloptions @> array['security_invoker=on'], false)
order by 1;

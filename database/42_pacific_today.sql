-- 42_pacific_today.sql
-- Makes "today" mean today in California for the eval and scheduling checks.
--
-- Why: the database clock runs on UTC, which is 8 hours ahead of Pacific time (7 in summer).
-- After 4 PM Pacific, the database already thinks it is tomorrow. So staff got
-- "The date cannot be in the past" when scheduling an eval for later the same day,
-- and a few other "today" checks were off by a day in the evening.
--
-- What it changes (plain words):
--   These functions now use Pacific time for "today":
--     save_appointment (Schedule eval and Change), reschedule_group (Change whole group),
--     respond_appointment (Propose new time, No-show), save_evals and correct_eval (eval date
--     can't be in the future), record_paper_test (Scan later), password_status (days until a
--     password expires), and the employee status change date.
--   Only the clock these functions read changes. Their rules stay the same.
--
-- What it does not change: tables, data, security rules (row-level security), or any other function.
-- All three campuses (Redlands, Hesperia, Mira Loma) are in Pacific time.
--
-- Safe to run more than once.

do $$
declare f text;
begin
  foreach f in array array[
    'public.save_appointment(uuid, uuid, uuid, uuid, date, time without time zone, integer, uuid[], text, uuid)',
    'public.reschedule_group(uuid, uuid, date, time without time zone, integer)',
    'public.respond_appointment(uuid, text, text, date, time without time zone)',
    'public.save_evals(uuid, uuid, uuid, date, jsonb, text, uuid, uuid)',
    'public.correct_eval(uuid, uuid, uuid, uuid, date, boolean, text)',
    'public.record_paper_test(uuid, uuid, uuid, uuid, date, boolean, numeric, text)',
    'public.password_status()',
    'public.tg_employee_status()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('alter function %s set timezone to %L', f, 'America/Los_Angeles');
    end if;
  end loop;
end $$;

-- Check: every function above should list timezone=America/Los_Angeles
select p.oid::regprocedure as function_name, array_to_string(p.proconfig, ', ') as settings
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('save_appointment','reschedule_group','respond_appointment','save_evals','correct_eval','record_paper_test','password_status','tg_employee_status')
order by 1;

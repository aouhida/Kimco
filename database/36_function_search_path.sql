-- 36_function_search_path.sql
-- Fixes 9 Supabase Security Advisor warnings: "Function Search Path Mutable".
--
-- What it changes (plain words):
--   Each of these database functions now always looks up tables in the "public" schema only.
--   Before, the lookup order could be changed by whoever was connected, which is a known
--   way to trick a function into using the wrong table. Most of the app's functions already
--   had this setting; these 9 were missed.
--
-- Effect on the app: none. The functions do the same work as before.
--
-- Safe to run more than once.

alter function public.tg_touch()               set search_path = public;
alter function public.tg_eval_lock()           set search_path = public;
alter function public.tg_audit_locked()        set search_path = public;
alter function public.tg_campus_client()       set search_path = public;
alter function public.tg_eid_locked()          set search_path = public;
alter function public.tg_eval_keep_cert_type() set search_path = public;
alter function public.tg_sync_no_delete()      set search_path = public;
alter function public.tg_scan_uploaded()       set search_path = public;
alter function public.save_evals(uuid, uuid, uuid, date, jsonb, text, uuid, uuid) set search_path = public;

-- Check (read only): functions in public that still have no fixed search path.
-- After this fix, the list should be empty.
select p.proname as function_without_fixed_search_path
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
order by 1;

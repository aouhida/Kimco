-- 34_removed_files_view_invoker.sql
-- Fixes Supabase Security Advisor warning: "Security Definer View" on public.v_removed_files.
--
-- What it changes (plain words):
--   The Removed files list (v_removed_files) used to read the tables with the database
--   owner's rights. Now it reads them with the signed-in user's rights, so the normal
--   row-level security rules apply to it, same as every other table.
--
-- Effect on the app: none expected. Only Admins use this list, and the Admin rules on
--   removed_files, employees, app_users, written_tests and doc_types already let an
--   Admin see every row it shows. Everyone else still sees nothing.
--
-- Safe to run more than once.

alter view public.v_removed_files set (security_invoker = on);

-- Check (read only): lists any views in public that still run with the owner's rights.
-- After this fix, v_removed_files should NOT be in the results.
select c.relname as view_still_owner_rights
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'v'
  and not coalesce(c.reloptions @> array['security_invoker=true'], false)
  and not coalesce(c.reloptions @> array['security_invoker=on'], false)
order by 1;

-- ============================================================================
-- R1: small fixes (defects D6 and D9)
--
-- WHAT THIS CHANGES
--   1. log_event now also accepts two event names the app writes:
--        "Two-step sign-in" and "Signed out after 30 minutes idle".
--      Before, these were rejected and the app hid the error (D6).
--   2. app_settings.role_perms gets the six dashboard card switches that were
--      only defaults in the browser: dash_schedule, dash_my_day, dash_waiting,
--      dash_ready, dash_eval_results, dash_followups (D9).
--      A switch that is already saved is NOT changed. Only missing ones are added.
--
-- WHAT THIS DOES NOT CHANGE
--   No table, column or row is dropped or deleted. No other function changes.
--   Safe to run more than once.
-- ============================================================================

create or replace function public.log_event(p_action text, p_note text default null)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare v_email text; v_role text;
begin
  if auth.uid() is null then return; end if;
  if p_action not in ('Signed in','Signed out','Password reset sent','Password changed',
                      'Two-step sign-in','Signed out after 30 minutes idle') then
    raise exception 'Unknown event.';
  end if;
  select o_email, o_role into v_email, v_role from audit_actor();
  insert into audit_log (table_name, row_id, row_key, action, user_email, user_role, note)
  values ('auth', auth.uid(), auth.uid()::text, p_action, v_email, v_role, left(p_note, 300));
end $$;

revoke all on function public.log_event(text, text) from public;
grant execute on function public.log_event(text, text) to authenticated;

-- Dashboard card defaults: staff / evaluator / client
do $$
declare
  d jsonb := '{
    "dash_schedule":     {"staff":1,"evaluator":1,"client":0},
    "dash_my_day":       {"staff":0,"evaluator":1,"client":0},
    "dash_waiting":      {"staff":1,"evaluator":1,"client":0},
    "dash_ready":        {"staff":1,"evaluator":0,"client":0},
    "dash_eval_results": {"staff":0,"evaluator":0,"client":0},
    "dash_followups":    {"staff":1,"evaluator":1,"client":0}
  }'::jsonb;
  k text; r text; cur jsonb;
begin
  select coalesce(role_perms, '{}'::jsonb) into cur from app_settings where id = 1;
  if not found then return; end if;
  for k in select jsonb_object_keys(d) loop
    foreach r in array array['staff','evaluator','client'] loop
      if cur -> r is null then cur := jsonb_set(cur, array[r], '{}'::jsonb); end if;
      if (cur -> r) -> k is null then
        cur := jsonb_set(cur, array[r, k], (d -> k) -> r);
      end if;
    end loop;
  end loop;
  update app_settings set role_perms = cur where id = 1;
end $$;

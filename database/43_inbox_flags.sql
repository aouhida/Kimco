-- 43_inbox_flags.sql
-- Adds "Flag for follow-up" to the Inbox.
--
-- What it changes (plain words):
--   1. Each inbox item gets a "flagged" date. Empty means not flagged.
--   2. Each person can flag or unflag only their own inbox items (same rule as "mark as read").
--   "Mark as unread" needs no change. It uses the read date that already exists.
--
-- What it does not change: security rules (row-level security), who gets which inbox items,
-- or any existing record. Nothing is deleted.
--
-- Safe to run more than once.

alter table public.notifications add column if not exists flagged_at timestamptz;

-- Same column-level rule as read_at: people can only change these two columns, on their own rows
grant update (flagged_at) on table public.notifications to authenticated;

-- Fast "Flagged" folder
create index if not exists notifications_flagged_idx on public.notifications (user_id) where flagged_at is not null;

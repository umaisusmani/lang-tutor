-- 0014_topic_offers.sql
--
-- Remembers which conversation ideas (lib/topics.ts) the tutor was offered, so
-- the next chat can start from ideas the learner hasn't seen lately. Until now
-- each chat shuffled the pool from its own id and knew nothing about the
-- others, so two chats could open with the same hook.
--
-- Applied with:
--   psql "$POSTGRES_URL_NON_POOLING" -f supabase/migrations/0014_topic_offers.sql
--
-- Safe to apply before or after the code ships: the service treats a missing
-- table as "no history yet" and never fails a chat turn over it.

create table public.topic_offers (
  id               uuid        primary key default gen_random_uuid(),
  user_id          uuid        not null references auth.users (id) on delete cascade,
  -- Which chat the idea was offered in. Deliberately NOT a foreign key: deleting
  -- a chat shouldn't make its ideas look fresh again. It is only used to keep a
  -- chat's own offers out of the history it is ordered by (see recentTopicIds).
  conversation_id  uuid,
  -- topicId() of the idea's text (lib/topics.ts): a short hash, not the text, so
  -- the pool can be reworded in code without a migration. Editing an idea only
  -- makes it look new again.
  topic_id         text        not null,
  offered_at       timestamptz not null default now()
);

create index topic_offers_user_recent_idx
  on public.topic_offers (user_id, offered_at desc);

alter table public.topic_offers enable row level security;

create policy "topic_offers_select_own" on public.topic_offers
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "topic_offers_insert_own" on public.topic_offers
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- No UPDATE or DELETE policy: it is an append-only log, and it goes away with
-- the account (on delete cascade above).

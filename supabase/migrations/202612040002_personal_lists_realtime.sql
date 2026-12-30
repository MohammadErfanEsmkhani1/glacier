-- Deliver a user's personal-list changes through a private Supabase Realtime topic.
-- Each account can subscribe only to the topic containing its own auth.uid().

drop policy if exists "Users can receive their personal list broadcasts" on realtime.messages;

create policy "Users can receive their personal list broadcasts"
  on realtime.messages
  for select
  to authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) = 'glacier:personal-lists:' || (select auth.uid())::text
  );

create or replace function public.broadcast_personal_list_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
begin
  if tg_op = 'DELETE' then
    target_user_id := old.user_id;
  else
    target_user_id := new.user_id;
  end if;

  perform realtime.broadcast_changes(
    'glacier:personal-lists:' || target_user_id::text,
    tg_op,
    tg_op,
    tg_table_name,
    tg_table_schema,
    new,
    old
  );

  return null;
end;
$$;

drop trigger if exists user_favorites_realtime_broadcast on public.user_favorites;
create trigger user_favorites_realtime_broadcast
  after insert or update or delete on public.user_favorites
  for each row execute function public.broadcast_personal_list_change();

drop trigger if exists user_recently_watched_realtime_broadcast on public.user_recently_watched;
create trigger user_recently_watched_realtime_broadcast
  after insert or update or delete on public.user_recently_watched
  for each row execute function public.broadcast_personal_list_change();

comment on function public.broadcast_personal_list_change() is
  'Broadcast per-user Favorites and Recently Watched row changes to a private Realtime topic.';

-- Draft migration (local-verified; DO NOT apply remotely until reviewed and approved).
-- 1. Optimize the 9 auth_rls_initplan policies by wrapping auth.uid() in (select auth.uid()).
-- 2. Add the 3 genuinely missing FK covering indexes verified against pg_indexes.
-- 3. Add a service_role-only RPC wrapper for sr_private.push_allowed(uuid, text).
-- 4. Apply notification_preferences category toggles to in-app notifications too
--    (defaulting to allowed when no preferences row exists, independent of push_enabled).

-- ============================================================================
-- 1. RLS initialization plan optimizations (zero permission behavior change)
-- ============================================================================

drop policy if exists announcements_insert_owner on public.community_announcements;
create policy announcements_insert_owner on public.community_announcements
  for insert to authenticated
  with check (
    (author_id = (select auth.uid()))
    and public.streetroots_is_community_owner(community_id)
  );

drop policy if exists conversations_read_participant on public.conversations;
create policy conversations_read_participant on public.conversations
  for select to authenticated
  using (
    ((select auth.uid()) = user_low_id)
    or ((select auth.uid()) = user_high_id)
  );

drop policy if exists reports_insert_participant on public.direct_message_reports;
create policy reports_insert_participant on public.direct_message_reports
  for insert to authenticated
  with check (
    (reporter_id = (select auth.uid()))
    and public.streetroots_is_conversation_participant(conversation_id)
    and exists (
      select 1
      from public.conversations c
      where c.id = direct_message_reports.conversation_id
        and (
          direct_message_reports.reported_user_id = c.user_low_id
          or direct_message_reports.reported_user_id = c.user_high_id
        )
        and direct_message_reports.reported_user_id <> (select auth.uid())
    )
  );

drop policy if exists reports_read_own on public.direct_message_reports;
create policy reports_read_own on public.direct_message_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()));

drop policy if exists messages_delete_own on public.messages;
create policy messages_delete_own on public.messages
  for delete to authenticated
  using (
    (sender_id = (select auth.uid()))
    and public.streetroots_is_conversation_participant(conversation_id)
  );

drop policy if exists notifications_read_recipient on public.notifications;
create policy notifications_read_recipient on public.notifications
  for select to authenticated
  using (recipient_id = (select auth.uid()));

drop policy if exists blocks_delete_own on public.user_blocks;
create policy blocks_delete_own on public.user_blocks
  for delete to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists blocks_insert_own on public.user_blocks;
create policy blocks_insert_own on public.user_blocks
  for insert to authenticated
  with check (
    (blocker_id = (select auth.uid()))
    and (blocker_id <> blocked_id)
  );

drop policy if exists blocks_read_own on public.user_blocks;
create policy blocks_read_own on public.user_blocks
  for select to authenticated
  using (blocker_id = (select auth.uid()));

-- ============================================================================
-- 2. Missing foreign-key covering indexes (confirmed absent via pg_indexes)
-- ============================================================================

create index if not exists saved_posts_post_idx on public.saved_posts (post_id);
create index if not exists post_comments_parent_idx on public.post_comments (parent_id);
create index if not exists post_likes_user_idx on public.post_likes (user_id);

-- ============================================================================
-- 3. Service-role-only push authorization RPC (checks active status + prefs)
-- ============================================================================

create or replace function public.streetroots_push_allowed(p_user_id uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select sr_private.push_allowed(p_user_id, p_type);
$$;

revoke all on function public.streetroots_push_allowed(uuid, text) from public, anon, authenticated;
grant execute on function public.streetroots_push_allowed(uuid, text) to service_role;

-- ============================================================================
-- 4. Apply category preferences to both in-app and push notifications
--    (push_enabled stays separate and governs mobile push delivery only)
-- ============================================================================

create or replace function sr_private.notification_allowed(p_user_id uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
        when p_type = 'post_like' then np.likes
        when p_type in ('post_comment', 'comment_reply') then np.comments
        when p_type = 'direct_message' then np.messages
        when p_type in ('community_join', 'community_leave', 'community_announcement') then np.communities
        when p_type in ('event_created', 'event_join', 'event_updated', 'event_cancelled') then np.events
        else false
      end
      from public.notification_preferences np
      where np.user_id = p_user_id
    ),
    p_type in (
      'post_like',
      'post_comment',
      'comment_reply',
      'direct_message',
      'community_join',
      'community_leave',
      'community_announcement',
      'event_created',
      'event_join',
      'event_updated',
      'event_cancelled'
    )
  );
$$;

revoke all on function sr_private.notification_allowed(uuid, text) from public, anon, authenticated;

create or replace function public.streetroots_notify_community_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select c.owner_id into v_owner from public.communities c where c.id = new.community_id;
  insert into public.notifications (
    recipient_id, actor_id, type, source_id, community_id, announcement_id
  )
  select distinct m.user_id, new.author_id, 'community_announcement',
    new.id, new.community_id, new.id
  from public.community_members m
  where m.community_id = new.community_id
    and m.user_id <> new.author_id
    and sr_private.notification_allowed(m.user_id, 'community_announcement')
  union
  select v_owner, new.author_id, 'community_announcement',
    new.id, new.community_id, new.id
  where v_owner is not null
    and v_owner <> new.author_id
    and sr_private.notification_allowed(v_owner, 'community_announcement')
  on conflict (recipient_id, type, source_id) do nothing;
  return new;
end;
$$;

create or replace function public.streetroots_notify_community_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_user_id uuid;
  v_type text;
begin
  v_user_id := case when tg_op = 'INSERT' then new.user_id else old.user_id end;
  select c.owner_id into v_owner
  from public.communities c
  where c.id = case when tg_op = 'INSERT' then new.community_id else old.community_id end;
  v_type := case when tg_op = 'INSERT' then 'community_join' else 'community_leave' end;
  if v_owner is not null
     and v_owner <> v_user_id
     and sr_private.notification_allowed(v_owner, v_type) then
    insert into public.notifications (recipient_id, actor_id, type, source_id, community_id)
    values (
      v_owner,
      v_user_id,
      v_type,
      gen_random_uuid(),
      case when tg_op = 'INSERT' then new.community_id else old.community_id end
    )
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.streetroots_notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
begin
  select case
    when c.user_low_id = new.sender_id then c.user_high_id
    else c.user_low_id
  end into v_recipient
  from public.conversations c
  where c.id = new.conversation_id
    and new.sender_id in (c.user_low_id, c.user_high_id);
  if v_recipient is null then
    raise exception 'Message recipient unavailable' using errcode = '42501';
  end if;
  if sr_private.notification_allowed(v_recipient, 'direct_message') then
    insert into public.notifications (
      recipient_id, actor_id, type, source_id, conversation_id
    )
    values (v_recipient, new.sender_id, 'direct_message', new.id, new.conversation_id)
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.streetroots_notify_post_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
  v_type text;
begin
  if new.parent_id is not null then
    select c.author_id into v_recipient
    from public.post_comments c
    where c.id = new.parent_id and c.post_id = new.post_id;
    if not found then
      return new;
    end if;
    v_type := 'comment_reply';
  else
    select p.author_id into v_recipient
    from public.posts p where p.id = new.post_id;
    v_type := 'post_comment';
  end if;
  if v_recipient is not null
     and v_recipient <> new.author_id
     and sr_private.notification_allowed(v_recipient, v_type) then
    insert into public.notifications (
      recipient_id, actor_id, type, source_id, post_id, comment_id
    )
    values (v_recipient, new.author_id, v_type, new.id, new.post_id, new.id)
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.streetroots_notify_post_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
begin
  select p.author_id into v_recipient from public.posts p where p.id = new.post_id;
  if v_recipient is not null
     and v_recipient <> new.user_id
     and sr_private.notification_allowed(v_recipient, 'post_like') then
    insert into public.notifications (recipient_id, actor_id, type, source_id, post_id)
    values (v_recipient, new.user_id, 'post_like', gen_random_uuid(), new.post_id)
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  return new;
end;
$$;

create or replace function sr_private.notify_event_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.community_id is not null then
    insert into public.notifications (recipient_id, actor_id, type, source_id, community_id, event_id)
    select distinct m.user_id, new.organizer_id, 'event_created', new.id, new.community_id, new.id
    from public.community_members m
    where m.community_id = new.community_id
      and m.user_id <> new.organizer_id
      and sr_private.notification_allowed(m.user_id, 'event_created')
    on conflict (recipient_id, type, source_id) do nothing;
  elsif tg_op = 'UPDATE' then
    if old.status = 'scheduled' and new.status = 'cancelled' then
      insert into public.notifications (recipient_id, actor_id, type, source_id, event_id)
      select ep.user_id, new.organizer_id, 'event_cancelled', gen_random_uuid(), new.id
      from public.event_participants ep
      where ep.event_id = new.id
        and ep.user_id <> new.organizer_id
        and sr_private.notification_allowed(ep.user_id, 'event_cancelled')
      on conflict (recipient_id, type, source_id) do nothing;
    elsif old.starts_at is distinct from new.starts_at
       or old.ends_at is distinct from new.ends_at
       or old.location_label is distinct from new.location_label then
      insert into public.notifications (recipient_id, actor_id, type, source_id, event_id)
      select ep.user_id, new.organizer_id, 'event_updated', gen_random_uuid(), new.id
      from public.event_participants ep
      where ep.event_id = new.id
        and ep.user_id <> new.organizer_id
        and sr_private.notification_allowed(ep.user_id, 'event_updated')
      on conflict (recipient_id, type, source_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;

create or replace function sr_private.notify_event_join()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select e.organizer_id into v_org from public.events e where e.id = new.event_id;
  if v_org is not null
     and v_org <> new.user_id
     and sr_private.notification_allowed(v_org, 'event_join') then
    insert into public.notifications (recipient_id, actor_id, type, source_id, event_id)
    values (v_org, new.user_id, 'event_join', gen_random_uuid(), new.event_id)
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  return new;
end;
$$;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_low_id uuid not null references public.profiles(id) on delete cascade,
  user_high_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_low_id < user_high_id),
  unique (user_low_id, user_high_id)
);

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text,
  image_path text,
  created_at timestamptz not null default now(),
  check (body is null or char_length(btrim(body)) between 1 and 2000),
  check (body is not null or image_path is not null)
);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.direct_message_reports (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  created_at timestamptz not null default now(),
  unique (conversation_id, reporter_id),
  check (reporter_id <> reported_user_id)
);

create table public.community_announcements (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (
    type in (
      'post_like',
      'post_comment',
      'comment_reply',
      'direct_message',
      'community_join',
      'community_leave',
      'community_announcement'
    )
  ),
  source_id uuid not null,
  post_id uuid references public.posts(id) on delete cascade,
  comment_id uuid references public.post_comments(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  community_id uuid references public.communities(id) on delete cascade,
  announcement_id uuid references public.community_announcements(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_id, type, source_id)
);

create index messages_conversation_page_idx
  on public.messages (conversation_id, created_at desc, id desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id, blocker_id);
create index notifications_recipient_page_idx
  on public.notifications (recipient_id, created_at desc, id desc);
create index notifications_unread_idx
  on public.notifications (recipient_id) where read_at is null;
create index announcements_community_page_idx
  on public.community_announcements (community_id, created_at desc);

create or replace function public.streetroots_is_conversation_participant(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id
      and auth.uid() in (c.user_low_id, c.user_high_id)
  );
$$;

create or replace function public.streetroots_unread_message_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  left join public.conversation_reads r
    on r.conversation_id = c.id and r.user_id = auth.uid()
  where auth.uid() in (c.user_low_id, c.user_high_id)
    and m.sender_id <> auth.uid()
    and m.created_at > coalesce(r.read_at, '-infinity'::timestamptz);
$$;

create or replace function public.streetroots_can_send_message(
  p_conversation_id uuid,
  p_sender_id uuid
)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_sender_id = auth.uid()
    and exists (
      select 1
      from public.conversations c
      where c.id = p_conversation_id
        and auth.uid() in (c.user_low_id, c.user_high_id)
        and not exists (
          select 1
          from public.user_blocks b
          where (b.blocker_id = c.user_low_id and b.blocked_id = c.user_high_id)
             or (b.blocker_id = c.user_high_id and b.blocked_id = c.user_low_id)
        )
    );
$$;

revoke all on function public.streetroots_is_conversation_participant(uuid),
  public.streetroots_can_send_message(uuid, uuid) from public, anon;
grant execute on function public.streetroots_is_conversation_participant(uuid),
  public.streetroots_can_send_message(uuid, uuid) to authenticated;

create or replace function public.streetroots_validate_message()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.sender_id is distinct from auth.uid() then
    raise exception 'Messages must belong to the authenticated account'
      using errcode = '42501';
  end if;
  if new.image_path is not null
     and new.image_path is distinct from (
       new.conversation_id::text || '/' || new.sender_id::text || '/' || new.id::text || '.jpg'
     ) then
    raise exception 'Invalid message image path' using errcode = '42501';
  end if;
  if not public.streetroots_can_send_message(new.conversation_id, new.sender_id) then
    raise exception 'The conversation is unavailable for new messages'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.streetroots_validate_message() from public, anon, authenticated;
create trigger messages_validate before insert on public.messages
  for each row execute function public.streetroots_validate_message();

alter table public.conversations enable row level security;
alter table public.user_blocks enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;
alter table public.direct_message_reports enable row level security;
alter table public.community_announcements enable row level security;
alter table public.notifications enable row level security;

revoke all on public.conversations, public.user_blocks, public.messages,
  public.conversation_reads, public.direct_message_reports,
  public.community_announcements, public.notifications from public, anon, authenticated;
grant select on public.conversations, public.messages, public.conversation_reads, public.notifications,
  public.community_announcements to authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
grant insert (id, conversation_id, body, image_path), delete on public.messages to authenticated;
grant select on public.direct_message_reports to authenticated;
grant insert (conversation_id, reporter_id, reported_user_id, reason)
  on public.direct_message_reports to authenticated;
grant insert (community_id, body) on public.community_announcements to authenticated;

create policy conversations_read_participant on public.conversations for select to authenticated
  using (auth.uid() in (user_low_id, user_high_id));

create policy blocks_read_own on public.user_blocks for select to authenticated
  using (blocker_id = auth.uid());
create policy blocks_insert_own on public.user_blocks for insert to authenticated
  with check (blocker_id = auth.uid() and blocker_id <> blocked_id);
create policy blocks_delete_own on public.user_blocks for delete to authenticated
  using (blocker_id = auth.uid());

create policy messages_read_participant on public.messages for select to authenticated
  using (public.streetroots_is_conversation_participant(conversation_id));
create policy messages_insert_allowed on public.messages for insert to authenticated
  with check (public.streetroots_can_send_message(conversation_id, sender_id));
create policy messages_delete_own on public.messages for delete to authenticated
  using (
    sender_id = auth.uid()
    and public.streetroots_is_conversation_participant(conversation_id)
  );
create policy conversation_reads_read_participants on public.conversation_reads for select to authenticated
  using (public.streetroots_is_conversation_participant(conversation_id));

create policy reports_read_own on public.direct_message_reports for select to authenticated
  using (reporter_id = auth.uid());
create policy reports_insert_participant on public.direct_message_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and public.streetroots_is_conversation_participant(conversation_id)
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and reported_user_id in (c.user_low_id, c.user_high_id)
        and reported_user_id <> auth.uid()
    )
  );

create policy announcements_read_available on public.community_announcements for select to authenticated
  using (
    public.streetroots_is_open_community(community_id)
    or public.streetroots_is_community_owner(community_id)
    or public.streetroots_is_community_member(community_id)
  );
create policy announcements_insert_owner on public.community_announcements for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.streetroots_is_community_owner(community_id)
  );

create policy notifications_read_recipient on public.notifications for select to authenticated
  using (recipient_id = auth.uid());

create or replace function public.streetroots_create_direct_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_low uuid;
  v_high uuid;
  v_conversation_id uuid;
begin
  if auth.uid() is null or p_other_user_id is null or p_other_user_id = auth.uid() then
    raise exception 'Choose another signed-in user' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_other_user_id) then
    raise exception 'That user is unavailable' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = p_other_user_id)
       or (b.blocker_id = p_other_user_id and b.blocked_id = auth.uid())
  ) then
    raise exception 'Messaging is unavailable for this user' using errcode = '42501';
  end if;
  v_low := least(auth.uid(), p_other_user_id);
  v_high := greatest(auth.uid(), p_other_user_id);
  insert into public.conversations (user_low_id, user_high_id, created_by)
  values (v_low, v_high, auth.uid())
  on conflict (user_low_id, user_high_id) do nothing;
  select c.id into v_conversation_id
    from public.conversations c
    where c.user_low_id = v_low and c.user_high_id = v_high;
  return v_conversation_id;
end;
$$;

create or replace function public.streetroots_search_message_recipients(p_query text)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_base64 text
) language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.username, p.avatar_base64
  from public.profiles p
  where auth.uid() is not null
    and char_length(btrim(coalesce(p_query, ''))) >= 2
    and p.id <> auth.uid()
    and (
      position(lower(btrim(p_query)) in lower(p.full_name)) > 0
      or position(lower(btrim(p_query)) in lower(p.username)) > 0
    )
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = auth.uid())
    )
  order by p.full_name, p.username
  limit 20;
$$;

create or replace function public.streetroots_list_my_conversations()
returns table (
  conversation_id uuid,
  other_user_id uuid,
  other_full_name text,
  other_username text,
  other_avatar_base64 text,
  latest_message_id uuid,
  latest_body text,
  latest_image_path text,
  latest_sender_id uuid,
  latest_at timestamptz,
  unread_count bigint,
  other_read_at timestamptz,
  blocked_by_me boolean,
  blocked_me boolean,
  created_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select
    c.id,
    other_profile.id,
    other_profile.full_name,
    other_profile.username,
    other_profile.avatar_base64,
    latest.id,
    latest.body,
    latest.image_path,
    latest.sender_id,
    latest.created_at,
    (
      select count(*)
      from public.messages unread
      where unread.conversation_id = c.id
        and unread.sender_id <> auth.uid()
        and unread.created_at > coalesce(my_read.read_at, '-infinity'::timestamptz)
    ),
    other_read.read_at,
    exists (
      select 1 from public.user_blocks b
      where b.blocker_id = auth.uid() and b.blocked_id = other_profile.id
    ),
    exists (
      select 1 from public.user_blocks b
      where b.blocker_id = other_profile.id and b.blocked_id = auth.uid()
    ),
    c.created_at
  from public.conversations c
  join public.profiles other_profile
    on other_profile.id = case
      when c.user_low_id = auth.uid() then c.user_high_id
      else c.user_low_id
    end
  left join public.conversation_reads my_read
    on my_read.conversation_id = c.id and my_read.user_id = auth.uid()
  left join public.conversation_reads other_read
    on other_read.conversation_id = c.id and other_read.user_id = other_profile.id
  left join lateral (
    select m.id, m.body, m.image_path, m.sender_id, m.created_at
    from public.messages m
    where m.conversation_id = c.id
    order by m.created_at desc, m.id desc
    limit 1
  ) latest on true
  where auth.uid() in (c.user_low_id, c.user_high_id)
  order by coalesce(latest.created_at, c.created_at) desc, c.id desc
  limit 100;
$$;

create or replace function public.streetroots_mark_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or not public.streetroots_is_conversation_participant(p_conversation_id) then
    raise exception 'Conversation unavailable' using errcode = '42501';
  end if;
  insert into public.conversation_reads (conversation_id, user_id, read_at)
  values (p_conversation_id, auth.uid(), now())
  on conflict (conversation_id, user_id)
  do update set read_at = excluded.read_at;
end;
$$;

create or replace function public.streetroots_list_my_notifications(p_limit integer default 50)
returns table (
  notification_id uuid,
  notification_type text,
  actor_id uuid,
  actor_full_name text,
  actor_username text,
  actor_avatar_base64 text,
  community_name text,
  post_id uuid,
  comment_id uuid,
  conversation_id uuid,
  community_id uuid,
  announcement_id uuid,
  created_at timestamptz,
  read_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select
    n.id, n.type, n.actor_id, p.full_name, p.username, p.avatar_base64, c.name,
    n.post_id, n.comment_id, n.conversation_id, n.community_id,
    n.announcement_id, n.created_at, n.read_at
  from public.notifications n
  join public.profiles p on p.id = n.actor_id
  left join public.communities c on c.id = n.community_id
  where auth.uid() = n.recipient_id
  order by n.created_at desc, n.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create or replace function public.streetroots_unread_notification_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from public.notifications n
  where n.recipient_id = auth.uid() and n.read_at is null;
$$;

create or replace function public.streetroots_mark_notification_read(p_notification_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.notifications n
  set read_at = coalesce(n.read_at, now())
  where n.id = p_notification_id and n.recipient_id = auth.uid();
$$;

create or replace function public.streetroots_mark_all_notifications_read()
returns void language sql security definer set search_path = '' as $$
  update public.notifications n
  set read_at = now()
  where n.recipient_id = auth.uid() and n.read_at is null;
$$;

revoke all on function public.streetroots_create_direct_conversation(uuid),
  public.streetroots_search_message_recipients(text),
  public.streetroots_list_my_conversations(),
  public.streetroots_mark_conversation_read(uuid),
  public.streetroots_list_my_notifications(integer),
  public.streetroots_unread_notification_count(),
  public.streetroots_unread_message_count(),
  public.streetroots_mark_notification_read(uuid),
  public.streetroots_mark_all_notifications_read()
  from public, anon;
grant execute on function public.streetroots_create_direct_conversation(uuid),
  public.streetroots_search_message_recipients(text),
  public.streetroots_list_my_conversations(),
  public.streetroots_mark_conversation_read(uuid),
  public.streetroots_list_my_notifications(integer),
  public.streetroots_unread_notification_count(),
  public.streetroots_unread_message_count(),
  public.streetroots_mark_notification_read(uuid),
  public.streetroots_mark_all_notifications_read() to authenticated;

create or replace function public.streetroots_notify_post_like()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_recipient uuid;
begin
  select p.author_id into v_recipient from public.posts p where p.id = new.post_id;
  if v_recipient is not null and v_recipient <> new.user_id then
    insert into public.notifications (recipient_id, actor_id, type, source_id, post_id)
    values (v_recipient, new.user_id, 'post_like', gen_random_uuid(), new.post_id)
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.streetroots_notify_post_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_recipient uuid;
  v_type text;
begin
  if new.parent_id is not null then
    select c.author_id into v_recipient
    from public.post_comments c where c.id = new.parent_id;
    v_type := 'comment_reply';
  else
    select p.author_id into v_recipient
    from public.posts p where p.id = new.post_id;
    v_type := 'post_comment';
  end if;
  if v_recipient is not null and v_recipient <> new.author_id then
    insert into public.notifications (
      recipient_id, actor_id, type, source_id, post_id, comment_id
    )
    values (v_recipient, new.author_id, v_type, new.id, new.post_id, new.id)
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.streetroots_notify_direct_message()
returns trigger language plpgsql security definer set search_path = '' as $$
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
  insert into public.notifications (
    recipient_id, actor_id, type, source_id, conversation_id
  )
  values (v_recipient, new.sender_id, 'direct_message', new.id, new.conversation_id)
  on conflict (recipient_id, type, source_id) do nothing;
  return new;
end;
$$;

create or replace function public.streetroots_notify_community_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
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
  if v_owner is not null and v_owner <> v_user_id then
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

create or replace function public.streetroots_notify_community_announcement()
returns trigger language plpgsql security definer set search_path = '' as $$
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
  union
  select v_owner, new.author_id, 'community_announcement',
    new.id, new.community_id, new.id
  where v_owner is not null and v_owner <> new.author_id
  on conflict (recipient_id, type, source_id) do nothing;
  return new;
end;
$$;

revoke all on function public.streetroots_notify_post_like(),
  public.streetroots_notify_post_comment(),
  public.streetroots_notify_direct_message(),
  public.streetroots_notify_community_membership(),
  public.streetroots_notify_community_announcement()
  from public, anon, authenticated;
create trigger post_likes_notify after insert on public.post_likes
  for each row execute function public.streetroots_notify_post_like();
create trigger post_comments_notify after insert on public.post_comments
  for each row execute function public.streetroots_notify_post_comment();
create trigger messages_notify after insert on public.messages
  for each row execute function public.streetroots_notify_direct_message();
create trigger community_members_notify_insert after insert on public.community_members
  for each row execute function public.streetroots_notify_community_membership();
create trigger community_members_notify_delete after delete on public.community_members
  for each row execute function public.streetroots_notify_community_membership();
create trigger community_announcements_notify after insert on public.community_announcements
  for each row execute function public.streetroots_notify_community_announcement();

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('streetroots-messages','streetroots-messages',false,5242880,array['image/jpeg'])
    on conflict (id) do update set
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists "streetroots message object read" on storage.objects';
    execute 'drop policy if exists "streetroots message owner object read" on storage.objects';
    execute 'drop policy if exists "streetroots message object insert" on storage.objects';
    execute 'drop policy if exists "streetroots message object delete" on storage.objects';
    execute 'create policy "streetroots message object read" on storage.objects for select to authenticated using (
      bucket_id = ''streetroots-messages'' and exists (
        select 1 from public.messages m
        where m.image_path = name
          and public.streetroots_is_conversation_participant(m.conversation_id)
      )
    )';
    execute 'create policy "streetroots message owner object read" on storage.objects for select to authenticated using (
      bucket_id = ''streetroots-messages''
      and array_length(storage.foldername(name), 1) = 2
      and (storage.foldername(name))[2] = (select auth.uid())::text
      and exists (
        select 1 from public.conversations c
        where c.id::text = (storage.foldername(name))[1]
          and public.streetroots_is_conversation_participant(c.id)
      )
    )';
    execute 'create policy "streetroots message object insert" on storage.objects for insert to authenticated with check (
      bucket_id = ''streetroots-messages''
      and array_length(storage.foldername(name), 1) = 2
      and (storage.foldername(name))[2] = (select auth.uid())::text
      and exists (
        select 1 from public.conversations c
        where c.id::text = (storage.foldername(name))[1]
          and public.streetroots_can_send_message(c.id, (select auth.uid()))
      )
      and storage.filename(name) ~ ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$''
    )';
    execute 'create policy "streetroots message object delete" on storage.objects for delete to authenticated using (
      bucket_id = ''streetroots-messages''
      and array_length(storage.foldername(name), 1) = 2
      and (storage.foldername(name))[2] = (select auth.uid())::text
      and exists (
        select 1 from public.conversations c
        where c.id::text = (storage.foldername(name))[1]
          and public.streetroots_is_conversation_participant(c.id)
      )
    )';
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
    ) then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
    ) then
      alter publication supabase_realtime add table public.notifications;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_reads'
    ) then
      alter publication supabase_realtime add table public.conversation_reads;
    end if;
    alter table public.messages replica identity full;
    alter table public.notifications replica identity full;
    alter table public.conversation_reads replica identity full;
  end if;
end;
$$;

-- Feature Completion migration (local-verified; requires approval before remote push).
-- Adds: Real Events + Participants + Notifications, Server-persisted Saved Posts,
-- Transactional Profile Editing, Database-derived Impact Statistics,
-- and Server-backed Explore Search (activities, communities, events, opted-in people).

-- ---------------------------------------------------------------------------
-- 1. Real Events System
-- ---------------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  community_id uuid references public.communities(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 100),
  description text not null check (char_length(btrim(description)) between 10 and 1000),
  category text not null check (category in ('Cleanup','Planting','Recycling','Gardening')),
  city text not null check (char_length(btrim(city)) between 2 and 64),
  neighbourhood text not null check (char_length(btrim(neighbourhood)) between 2 and 64),
  location_label text not null check (char_length(btrim(location_label)) between 3 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer check (capacity is null or capacity between 1 and 5000),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table public.event_participants (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index events_city_starts_idx on public.events (city, status, starts_at, id);
create index events_community_idx on public.events (community_id, starts_at);
create index events_organizer_idx on public.events (organizer_id, starts_at desc);
create index event_participants_user_idx on public.event_participants (user_id, created_at desc);
create index if not exists posts_city_page_idx on public.posts (city, created_at desc, id desc);

create trigger events_touch before update on public.events
  for each row execute function public.streetroots_touch_updated_at();

create function public.streetroots_enforce_event_rules()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_city text;
begin
  if tg_op = 'INSERT' then
    if current_user <> 'postgres' and auth.uid() is not null
       and new.organizer_id is distinct from auth.uid() then
      raise exception 'Events must belong to the authenticated organizer' using errcode = '42501';
    end if;
    new.created_at := now();
    new.updated_at := now();
  else
    if new.organizer_id is distinct from old.organizer_id then
      raise exception 'Event organizer cannot be reassigned' using errcode = '42501';
    end if;
    if new.community_id is distinct from old.community_id then
      raise exception 'Event community cannot be changed' using errcode = '42501';
    end if;
  end if;

  -- Canonicalize city using the same Bengaluru/whitespace normalization as communities.
  v_city := regexp_replace(btrim(new.city), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then
    v_city := 'Bengaluru';
  end if;
  new.city := v_city;
  new.title := btrim(new.title);
  new.description := btrim(new.description);
  new.neighbourhood := btrim(new.neighbourhood);
  new.location_label := btrim(new.location_label);
  return new;
end;
$$;
revoke all on function public.streetroots_enforce_event_rules() from public, anon, authenticated;

create trigger events_enforce_rules before insert or update on public.events
  for each row execute function public.streetroots_enforce_event_rules();

create function public.streetroots_event_visible(p_event_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select sr_private.active() and exists (
    select 1 from public.events e
    where e.id = p_event_id
      and sr_private.available(e.community_id)
      and (
        e.organizer_id = auth.uid()
        or (
          e.community_id is null
          and exists (
            select 1 from public.profiles me
            where me.id = auth.uid() and lower(me.city) = lower(e.city)
          )
        )
        or (
          e.community_id is not null
          and sr_private.can_view_group(e.community_id)
        )
      )
  );
$$;
revoke all on function public.streetroots_event_visible(uuid) from public, anon;
grant execute on function public.streetroots_event_visible(uuid) to authenticated;

alter table public.events enable row level security;
alter table public.event_participants enable row level security;
revoke all on public.events, public.event_participants from public, anon, authenticated;
grant select on public.events, public.event_participants to authenticated;
grant insert (
  organizer_id, community_id, title, description, category,
  city, neighbourhood, location_label, starts_at, ends_at, capacity
) on public.events to authenticated;
grant update (
  title, description, category, neighbourhood, location_label,
  starts_at, ends_at, capacity, status
) on public.events to authenticated;
grant delete on public.events to authenticated;

create policy account_active on public.events as restrictive for all to authenticated
  using ((select sr_private.active())) with check ((select sr_private.active()));
create policy account_active on public.event_participants as restrictive for all to authenticated
  using ((select sr_private.active())) with check ((select sr_private.active()));
create policy group_active on public.events as restrictive for all to authenticated
  using (sr_private.available(community_id)) with check (sr_private.available(community_id));

create policy events_read_visible on public.events for select to authenticated
  using (organizer_id = (select auth.uid()) or public.streetroots_event_visible(id));
create policy events_insert_own on public.events for insert to authenticated
  with check (
    organizer_id = (select auth.uid())
    and (
      community_id is null
      or public.streetroots_is_open_community(community_id)
      or public.streetroots_is_community_owner(community_id)
      or public.streetroots_is_community_member(community_id)
    )
  );
create policy events_update_own on public.events for update to authenticated
  using (organizer_id = (select auth.uid()))
  with check (organizer_id = (select auth.uid()));
create policy events_delete_own on public.events for delete to authenticated
  using (organizer_id = (select auth.uid()));

create policy event_participants_read on public.event_participants for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.events e where e.id = event_id and e.organizer_id = (select auth.uid()))
  );

-- Atomic capacity-safe join / leave RPCs (prevent race conditions and spoofing).
create function sr_private.join_event(p_event_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_event public.events%rowtype;
  v_count integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  if not public.streetroots_event_visible(p_event_id) then
    raise exception 'Event unavailable' using errcode = '42501';
  end if;
  select * into v_event from public.events where id = p_event_id for update;
  if not found or v_event.status <> 'scheduled' then
    raise exception 'This event is no longer accepting participants' using errcode = '22023';
  end if;
  if v_event.ends_at <= now() then
    raise exception 'This event has already ended' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.event_participants ep
    where ep.event_id = p_event_id and ep.user_id = auth.uid()
  ) then
    select count(*)::integer into v_count from public.event_participants where event_id = p_event_id;
    return v_count;
  end if;
  select count(*)::integer into v_count from public.event_participants where event_id = p_event_id;
  if v_event.capacity is not null and v_count >= v_event.capacity then
    raise exception 'This event is full' using errcode = '22023';
  end if;
  insert into public.event_participants (event_id, user_id)
  values (p_event_id, auth.uid())
  on conflict (event_id, user_id) do nothing;
  select count(*)::integer into v_count from public.event_participants where event_id = p_event_id;
  return v_count;
end;
$$;

create function public.streetroots_join_event(p_event_id uuid)
returns integer language sql security invoker set search_path = '' as $$
  select sr_private.join_event(p_event_id);
$$;

create function sr_private.leave_event(p_event_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  delete from public.event_participants
  where event_id = p_event_id and user_id = auth.uid();
  select count(*)::integer into v_count from public.event_participants where event_id = p_event_id;
  return v_count;
end;
$$;

create function public.streetroots_leave_event(p_event_id uuid)
returns integer language sql security invoker set search_path = '' as $$
  select sr_private.leave_event(p_event_id);
$$;

revoke all on function public.streetroots_join_event(uuid), public.streetroots_leave_event(uuid)
  from public, anon, authenticated;
grant execute on function public.streetroots_join_event(uuid), public.streetroots_leave_event(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Saved Posts (Real Server-side Bookmarks)
-- ---------------------------------------------------------------------------
create table public.saved_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index saved_posts_user_idx on public.saved_posts (user_id, created_at desc, post_id desc);

alter table public.saved_posts enable row level security;
revoke all on public.saved_posts from public, anon, authenticated;
grant select, insert (user_id, post_id), delete on public.saved_posts to authenticated;

create policy account_active on public.saved_posts as restrictive for all to authenticated
  using ((select sr_private.active())) with check ((select sr_private.active()));
create policy saved_posts_read_own on public.saved_posts for select to authenticated
  using (user_id = (select auth.uid()) and public.streetroots_post_visible(post_id));
create policy saved_posts_insert_own on public.saved_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and public.streetroots_post_visible(post_id));
create policy saved_posts_delete_own on public.saved_posts for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. Event Notifications (extends existing notifications table & RPC)
-- ---------------------------------------------------------------------------
alter table public.notifications
  add column event_id uuid references public.events(id) on delete cascade;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'post_like','post_comment','comment_reply','direct_message',
    'community_join','community_leave','community_announcement',
    'event_created','event_join','event_updated','event_cancelled'
  )
);

create function sr_private.notify_event_join()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  select e.organizer_id into v_org from public.events e where e.id = new.event_id;
  if v_org is not null and v_org <> new.user_id then
    insert into public.notifications (recipient_id, actor_id, type, source_id, event_id)
    values (v_org, new.user_id, 'event_join', gen_random_uuid(), new.event_id)
    on conflict (recipient_id, type, source_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger event_participants_notify after insert on public.event_participants
  for each row execute function sr_private.notify_event_join();

create function sr_private.notify_event_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.community_id is not null then
    insert into public.notifications (recipient_id, actor_id, type, source_id, community_id, event_id)
    select distinct m.user_id, new.organizer_id, 'event_created', new.id, new.community_id, new.id
    from public.community_members m
    where m.community_id = new.community_id and m.user_id <> new.organizer_id
    on conflict (recipient_id, type, source_id) do nothing;
  elsif tg_op = 'UPDATE' then
    if old.status = 'scheduled' and new.status = 'cancelled' then
      insert into public.notifications (recipient_id, actor_id, type, source_id, event_id)
      select ep.user_id, new.organizer_id, 'event_cancelled', gen_random_uuid(), new.id
      from public.event_participants ep
      where ep.event_id = new.id and ep.user_id <> new.organizer_id
      on conflict (recipient_id, type, source_id) do nothing;
    elsif old.starts_at is distinct from new.starts_at
       or old.ends_at is distinct from new.ends_at
       or old.location_label is distinct from new.location_label then
      insert into public.notifications (recipient_id, actor_id, type, source_id, event_id)
      select ep.user_id, new.organizer_id, 'event_updated', gen_random_uuid(), new.id
      from public.event_participants ep
      where ep.event_id = new.id and ep.user_id <> new.organizer_id
      on conflict (recipient_id, type, source_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;
create trigger events_notify_insert after insert on public.events
  for each row execute function sr_private.notify_event_changes();
create trigger events_notify_update after update on public.events
  for each row execute function sr_private.notify_event_changes();

drop function if exists public.streetroots_list_my_notifications(integer);
drop function if exists sr_private.streetroots_list_my_notifications(integer);

create function sr_private.streetroots_list_my_notifications(p_limit integer default 50)
returns table (
  notification_id uuid,
  notification_type text,
  actor_id uuid,
  actor_full_name text,
  actor_username text,
  actor_avatar_base64 text,
  community_name text,
  event_title text,
  post_id uuid,
  comment_id uuid,
  conversation_id uuid,
  community_id uuid,
  announcement_id uuid,
  event_id uuid,
  created_at timestamptz,
  read_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select
    n.id, n.type, n.actor_id, p.full_name, p.username, p.avatar_base64, c.name, e.title,
    n.post_id, n.comment_id, n.conversation_id, n.community_id,
    n.announcement_id, n.event_id, n.created_at, n.read_at
  from public.notifications n
  join public.profiles p on p.id = n.actor_id
  left join public.communities c on c.id = n.community_id
  left join public.events e on e.id = n.event_id
  where auth.uid() = n.recipient_id
  order by n.created_at desc, n.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create function public.streetroots_list_my_notifications(p_limit integer default 50)
returns table (
  notification_id uuid,
  notification_type text,
  actor_id uuid,
  actor_full_name text,
  actor_username text,
  actor_avatar_base64 text,
  community_name text,
  event_title text,
  post_id uuid,
  comment_id uuid,
  conversation_id uuid,
  community_id uuid,
  announcement_id uuid,
  event_id uuid,
  created_at timestamptz,
  read_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  return query select n.notification_id, n.notification_type, n.actor_id, n.actor_full_name,
    n.actor_username, n.actor_avatar_base64,
    case when sr_private.can_view_group(n.community_id) and sr_private.available(n.community_id)
      then n.community_name end,
    case when n.event_id is not null and public.streetroots_event_visible(n.event_id)
      then n.event_title end,
    n.post_id, n.comment_id, n.conversation_id, n.community_id,
    n.announcement_id, n.event_id, n.created_at, n.read_at
    from sr_private.streetroots_list_my_notifications(p_limit) n;
end;
$$;
revoke all on function public.streetroots_list_my_notifications(integer) from public, anon, authenticated;
grant execute on function public.streetroots_list_my_notifications(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Transactional Profile Editing
-- ---------------------------------------------------------------------------
create function public.update_profile(
  p_user_id uuid, p_full_name text, p_username text, p_bio text,
  p_avatar_base64 text, p_state text, p_city text, p_neighbourhood text, p_interests text[]
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_city text;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'Account changed' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_interests), 0) not between 1 and 6 then
    raise exception 'Choose at least one interest' using errcode = '22023';
  end if;
  v_city := regexp_replace(btrim(p_city), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then
    v_city := 'Bengaluru';
  end if;

  update public.profiles set
    full_name = btrim(p_full_name),
    username = lower(btrim(p_username)),
    bio = btrim(p_bio),
    avatar_base64 = p_avatar_base64,
    state = btrim(p_state),
    city = v_city,
    neighbourhood = btrim(p_neighbourhood)
  where id = auth.uid();

  delete from public.user_interests where user_id = auth.uid();
  insert into public.user_interests (user_id, interest)
    select distinct auth.uid(), value from unnest(p_interests) as t(value);
end;
$$;
revoke all on function public.update_profile(uuid,text,text,text,text,text,text,text,text[])
  from public, anon, authenticated;
grant execute on function public.update_profile(uuid,text,text,text,text,text,text,text,text[])
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Real Database-Derived Impact Statistics (zero fabricated counts)
-- ---------------------------------------------------------------------------
create function sr_private.impact_stats(p_city text, p_neighbourhood text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_city text;
  v_area text;
  v_personal jsonb;
  v_area_stats jsonb;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  select regexp_replace(btrim(coalesce(p_city, me.city)), '\s+', ' ', 'g'),
         btrim(coalesce(p_neighbourhood, me.neighbourhood))
    into v_city, v_area
  from public.profiles me where me.id = auth.uid();
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;

  select jsonb_build_object(
    'posts', (select count(*) from public.posts where author_id = auth.uid() and sr_private.available(community_id)),
    'cleanup_posts', (select count(*) from public.posts where author_id = auth.uid() and category = 'Cleanup' and sr_private.available(community_id)),
    'planting_posts', (select count(*) from public.posts where author_id = auth.uid() and category = 'Planting' and sr_private.available(community_id)),
    'recycling_posts', (select count(*) from public.posts where author_id = auth.uid() and category = 'Recycling' and sr_private.available(community_id)),
    'gardening_posts', (select count(*) from public.posts where author_id = auth.uid() and category = 'Gardening' and sr_private.available(community_id)),
    'comments', (select count(*) from public.post_comments where author_id = auth.uid()),
    'likes_received', (select count(*) from public.post_likes l join public.posts p on p.id = l.post_id where p.author_id = auth.uid()),
    'communities_joined', (select count(*) from public.community_members m where m.user_id = auth.uid() and sr_private.available(m.community_id)),
    'communities_owned', (select count(*) from public.communities c where c.owner_id = auth.uid() and sr_private.available(c.id)),
    'events_attended', (select count(*) from public.event_participants ep join public.events e on e.id = ep.event_id where ep.user_id = auth.uid() and e.status = 'scheduled'),
    'events_organized', (select count(*) from public.events e where e.organizer_id = auth.uid() and e.status = 'scheduled')
  ) into v_personal;

  select jsonb_build_object(
    'city', coalesce(v_city, ''),
    'neighbourhood', coalesce(v_area, ''),
    'posts', (
      select count(*) from public.posts p
      where p.community_id is null
        and lower(p.city) = lower(v_city)
        and (v_area = '' or lower(btrim(p.neighbourhood)) = lower(v_area))
    ),
    'cleanup_posts', (
      select count(*) from public.posts p
      where p.community_id is null and p.category = 'Cleanup'
        and lower(p.city) = lower(v_city)
        and (v_area = '' or lower(btrim(p.neighbourhood)) = lower(v_area))
    ),
    'planting_posts', (
      select count(*) from public.posts p
      where p.community_id is null and p.category = 'Planting'
        and lower(p.city) = lower(v_city)
        and (v_area = '' or lower(btrim(p.neighbourhood)) = lower(v_area))
    ),
    'recycling_posts', (
      select count(*) from public.posts p
      where p.community_id is null and p.category = 'Recycling'
        and lower(p.city) = lower(v_city)
        and (v_area = '' or lower(btrim(p.neighbourhood)) = lower(v_area))
    ),
    'gardening_posts', (
      select count(*) from public.posts p
      where p.community_id is null and p.category = 'Gardening'
        and lower(p.city) = lower(v_city)
        and (v_area = '' or lower(btrim(p.neighbourhood)) = lower(v_area))
    ),
    'active_contributors', (
      select count(distinct p.author_id) from public.posts p
      where p.community_id is null
        and lower(p.city) = lower(v_city)
        and (v_area = '' or lower(btrim(p.neighbourhood)) = lower(v_area))
    ),
    'upcoming_events', (
      select count(*) from public.events e
      where e.community_id is null and e.status = 'scheduled' and e.ends_at >= now()
        and lower(e.city) = lower(v_city)
        and (v_area = '' or lower(btrim(e.neighbourhood)) = lower(v_area))
    ),
    'completed_events', (
      select count(*) from public.events e
      where e.community_id is null and e.status = 'scheduled' and e.ends_at < now()
        and lower(e.city) = lower(v_city)
        and (v_area = '' or lower(btrim(e.neighbourhood)) = lower(v_area))
    )
  ) into v_area_stats;

  return jsonb_build_object('personal', v_personal, 'area', v_area_stats);
end;
$$;

create function public.streetroots_impact_stats(p_city text default null, p_neighbourhood text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select sr_private.impact_stats(p_city, p_neighbourhood);
$$;

create function sr_private.community_stats(p_community_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  if not sr_private.available(p_community_id) or not sr_private.can_view_group(p_community_id) then
    raise exception 'Community unavailable' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'members', (select count(*) from public.community_members where community_id = p_community_id),
    'posts', (select count(*) from public.posts where community_id = p_community_id),
    'announcements', (select count(*) from public.community_announcements where community_id = p_community_id),
    'upcoming_events', (select count(*) from public.events where community_id = p_community_id and status = 'scheduled' and ends_at >= now()),
    'past_events', (select count(*) from public.events where community_id = p_community_id and (status = 'cancelled' or ends_at < now()))
  );
end;
$$;

create function public.streetroots_community_stats(p_community_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select sr_private.community_stats(p_community_id);
$$;

revoke all on function public.streetroots_impact_stats(text,text), public.streetroots_community_stats(uuid)
  from public, anon, authenticated;
grant execute on function public.streetroots_impact_stats(text,text), public.streetroots_community_stats(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Server-backed Events Listing & Explore Discovery Search (paginated)
-- ---------------------------------------------------------------------------
create function sr_private.list_events(
  p_city text, p_scope text, p_category text, p_query text,
  p_community_id uuid, p_limit integer, p_offset integer
) returns table (
  id uuid,
  organizer_id uuid,
  organizer_name text,
  organizer_username text,
  organizer_avatar_base64 text,
  community_id uuid,
  community_name text,
  title text,
  description text,
  category text,
  city text,
  neighbourhood text,
  location_label text,
  starts_at timestamptz,
  ends_at timestamptz,
  capacity integer,
  status text,
  participant_count bigint,
  joined_by_me boolean,
  created_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_city text;
  v_query text;
  v_limit integer;
  v_offset integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  v_city := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;
  v_query := lower(btrim(coalesce(p_query, '')));
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  return query
  select
    e.id, e.organizer_id,
    case when e.organizer_id = auth.uid() or p.message_discoverable then p.full_name else 'StreetRoots member' end,
    case when e.organizer_id = auth.uid() or p.message_discoverable then p.username else null end,
    case when e.organizer_id = auth.uid() or p.message_discoverable then p.avatar_base64 else null end,
    e.community_id, c.name, e.title, e.description, e.category,
    e.city, e.neighbourhood, e.location_label, e.starts_at, e.ends_at,
    e.capacity, e.status,
    (select count(*) from public.event_participants ep where ep.event_id = e.id),
    exists (select 1 from public.event_participants ep where ep.event_id = e.id and ep.user_id = auth.uid()),
    e.created_at
  from public.events e
  join public.profiles p on p.id = e.organizer_id
  left join public.communities c on c.id = e.community_id
  where public.streetroots_event_visible(e.id)
    and (p_community_id is not null and e.community_id = p_community_id
         or (p_community_id is null and (v_city = '' or lower(e.city) = lower(v_city))))
    and (p_category is null or p_category = '' or e.category = p_category)
    and (
      coalesce(p_scope, 'upcoming') = 'all'
      or (p_scope = 'upcoming' and e.status = 'scheduled' and e.ends_at >= now())
      or (p_scope = 'past' and (e.status = 'cancelled' or e.ends_at < now()))
      or (p_scope = 'joined' and exists (
            select 1 from public.event_participants ep where ep.event_id = e.id and ep.user_id = auth.uid()
          ))
      or (p_scope = 'mine' and e.organizer_id = auth.uid())
    )
    and (
      v_query = ''
      or position(v_query in lower(e.title)) > 0
      or position(v_query in lower(e.description)) > 0
      or position(v_query in lower(e.location_label)) > 0
      or position(v_query in lower(e.neighbourhood)) > 0
      or position(v_query in lower(coalesce(c.name, ''))) > 0
    )
  order by
    case when coalesce(p_scope, 'upcoming') = 'upcoming' then e.starts_at end asc nulls last,
    case when coalesce(p_scope, 'upcoming') <> 'upcoming' then e.starts_at end desc nulls last,
    e.id desc
  limit v_limit offset v_offset;
end;
$$;

create function public.streetroots_list_events(
  p_city text default null,
  p_scope text default 'upcoming',
  p_category text default null,
  p_query text default '',
  p_community_id uuid default null,
  p_limit integer default 20,
  p_offset integer default 0
) returns table (
  id uuid, organizer_id uuid, organizer_name text, organizer_username text,
  organizer_avatar_base64 text, community_id uuid, community_name text,
  title text, description text, category text, city text, neighbourhood text,
  location_label text, starts_at timestamptz, ends_at timestamptz,
  capacity integer, status text, participant_count bigint, joined_by_me boolean,
  created_at timestamptz
) language sql security invoker set search_path = '' as $$
  select * from sr_private.list_events(
    p_city, p_scope, p_category, p_query, p_community_id, p_limit, p_offset
  );
$$;

create function sr_private.get_event(p_event_id uuid)
returns table (
  id uuid, organizer_id uuid, organizer_name text, organizer_username text,
  organizer_avatar_base64 text, community_id uuid, community_name text,
  title text, description text, category text, city text, neighbourhood text,
  location_label text, starts_at timestamptz, ends_at timestamptz,
  capacity integer, status text, participant_count bigint, joined_by_me boolean,
  created_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  return query
  select
    e.id, e.organizer_id,
    case when e.organizer_id = auth.uid() or p.message_discoverable then p.full_name else 'StreetRoots member' end,
    case when e.organizer_id = auth.uid() or p.message_discoverable then p.username else null end,
    case when e.organizer_id = auth.uid() or p.message_discoverable then p.avatar_base64 else null end,
    e.community_id, c.name, e.title, e.description, e.category,
    e.city, e.neighbourhood, e.location_label, e.starts_at, e.ends_at,
    e.capacity, e.status,
    (select count(*) from public.event_participants ep where ep.event_id = e.id),
    exists (select 1 from public.event_participants ep where ep.event_id = e.id and ep.user_id = auth.uid()),
    e.created_at
  from public.events e
  join public.profiles p on p.id = e.organizer_id
  left join public.communities c on c.id = e.community_id
  where e.id = p_event_id and public.streetroots_event_visible(e.id);
end;
$$;

create function public.streetroots_get_event(p_event_id uuid)
returns table (
  id uuid, organizer_id uuid, organizer_name text, organizer_username text,
  organizer_avatar_base64 text, community_id uuid, community_name text,
  title text, description text, category text, city text, neighbourhood text,
  location_label text, starts_at timestamptz, ends_at timestamptz,
  capacity integer, status text, participant_count bigint, joined_by_me boolean,
  created_at timestamptz
) language sql security invoker set search_path = '' as $$
  select * from sr_private.get_event(p_event_id);
$$;

create function sr_private.explore_posts(
  p_city text, p_neighbourhood text, p_query text, p_category text,
  p_sort text, p_interest_only boolean, p_limit integer, p_offset integer
) returns table (
  id uuid, author_id uuid, author_full_name text, author_username text,
  author_avatar_base64 text, community_id uuid, city text, neighbourhood text,
  category text, text text, image_path text, before_image_path text,
  created_at timestamptz, updated_at timestamptz,
  like_count bigint, comment_count bigint, liked_by_me boolean, saved_by_me boolean,
  engagement_score numeric
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_city text;
  v_area text;
  v_query text;
  v_limit integer;
  v_offset integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  v_city := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;
  v_area := lower(btrim(coalesce(p_neighbourhood, '')));
  v_query := lower(btrim(coalesce(p_query, '')));
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  return query
  with scored as (
    select
      p.id, p.author_id,
      case when p.author_id = auth.uid() or au.message_discoverable then au.full_name else null end as author_name,
      case when p.author_id = auth.uid() or au.message_discoverable then au.username else null end as author_handle,
      case when p.author_id = auth.uid() or au.message_discoverable then au.avatar_base64 else null end as author_avatar,
      p.community_id, p.city, p.neighbourhood, p.category,
      p.text, p.image_path, p.before_image_path, p.created_at, p.updated_at,
      (select count(*) from public.post_likes l where l.post_id = p.id) as likes_n,
      (select count(*) from public.post_comments cm where cm.post_id = p.id) as comments_n,
      exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_me,
      exists (select 1 from public.saved_posts sp where sp.post_id = p.id and sp.user_id = auth.uid()) as saved_me,
      exists (
        select 1 from public.user_interests ui
        where ui.user_id = auth.uid() and ui.interest = p.category
      ) as interest_hit,
      (v_area <> '' and lower(btrim(p.neighbourhood)) = v_area) as area_hit
    from public.posts p
    left join public.profiles au on au.id = p.author_id
    where public.streetroots_post_visible(p.id)
      and (v_city = '' or lower(p.city) = lower(v_city))
      and (p_category is null or p_category = '' or p.category = p_category)
      and (not coalesce(p_interest_only, false) or exists (
            select 1 from public.user_interests ui
            where ui.user_id = auth.uid() and ui.interest = p.category
          ))
      and (
        v_query = ''
        or position(v_query in lower(p.text)) > 0
        or position(v_query in lower(p.neighbourhood)) > 0
        or position(v_query in lower(p.city)) > 0
        or position(v_query in lower(p.category)) > 0
        or (
          (p.author_id = auth.uid() or au.message_discoverable)
          and (position(v_query in lower(au.full_name)) > 0 or position(v_query in lower(au.username)) > 0)
        )
      )
  )
  select
    s.id, s.author_id, s.author_name, s.author_handle, s.author_avatar,
    s.community_id, s.city, s.neighbourhood, s.category,
    s.text, s.image_path, s.before_image_path, s.created_at, s.updated_at,
    s.likes_n, s.comments_n, s.liked_me, s.saved_me,
    round(((s.likes_n * 2 + s.comments_n * 3)::numeric)
      / greatest(1::numeric, (extract(epoch from (now() - s.created_at)) / 86400.0 + 1)::numeric), 2) as score
  from scored s
  order by
    case when coalesce(p_sort, 'recent') = 'trending'
      then (s.likes_n * 2 + s.comments_n * 3)::numeric
           / greatest(1::numeric, (extract(epoch from (now() - s.created_at)) / 86400.0 + 1)::numeric)
    end desc nulls last,
    case when coalesce(p_sort, 'recent') = 'relevant'
      then (case when s.area_hit then 4 else 0 end)
         + (case when s.interest_hit then 3 else 0 end)
         + least(3, (s.likes_n + s.comments_n)::integer)
    end desc nulls last,
    s.area_hit desc,
    s.created_at desc,
    s.id desc
  limit v_limit offset v_offset;
end;
$$;

create function public.streetroots_explore_posts(
  p_city text default null,
  p_neighbourhood text default null,
  p_query text default '',
  p_category text default null,
  p_sort text default 'recent',
  p_interest_only boolean default false,
  p_limit integer default 20,
  p_offset integer default 0
) returns table (
  id uuid, author_id uuid, author_full_name text, author_username text,
  author_avatar_base64 text, community_id uuid, city text, neighbourhood text,
  category text, text text, image_path text, before_image_path text,
  created_at timestamptz, updated_at timestamptz,
  like_count bigint, comment_count bigint, liked_by_me boolean, saved_by_me boolean,
  engagement_score numeric
) language sql security invoker set search_path = '' as $$
  select * from sr_private.explore_posts(
    p_city, p_neighbourhood, p_query, p_category, p_sort, p_interest_only, p_limit, p_offset
  );
$$;

create function sr_private.search_communities(
  p_city text, p_query text, p_limit integer, p_offset integer
) returns table (
  id uuid, owner_id uuid, name text, description text, city text, is_open boolean,
  member_count bigint, created_at timestamptz, updated_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_city text;
  v_query text;
  v_limit integer;
  v_offset integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  v_city := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;
  v_query := lower(btrim(coalesce(p_query, '')));
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  return query
  select
    c.id, c.owner_id, c.name, c.description, c.city, c.is_open,
    (select count(*) from public.community_members m where m.community_id = c.id),
    c.created_at, c.updated_at
  from public.communities c
  where sr_private.available(c.id)
    and sr_private.can_view_group(c.id)
    and (v_city = '' or lower(c.city) = lower(v_city))
    and (
      v_query = ''
      or position(v_query in lower(c.name)) > 0
      or position(v_query in lower(c.description)) > 0
      or position(v_query in lower(c.city)) > 0
    )
  order by c.name asc, c.id asc
  limit v_limit offset v_offset;
end;
$$;

create function public.streetroots_search_communities(
  p_city text default null,
  p_query text default '',
  p_limit integer default 20,
  p_offset integer default 0
) returns table (
  id uuid, owner_id uuid, name text, description text, city text, is_open boolean,
  member_count bigint, created_at timestamptz, updated_at timestamptz
) language sql security invoker set search_path = '' as $$
  select * from sr_private.search_communities(p_city, p_query, p_limit, p_offset);
$$;

create function sr_private.discover_people(
  p_city text, p_query text, p_limit integer, p_offset integer
) returns table (
  user_id uuid, full_name text, username text, avatar_base64 text, city text
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_city text;
  v_query text;
  v_limit integer;
  v_offset integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  v_city := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;
  v_query := lower(btrim(coalesce(p_query, '')));
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  return query
  select p.id, p.full_name, p.username, p.avatar_base64, p.city
  from public.profiles p
  where p.message_discoverable
    and p.id <> auth.uid()
    and not exists (select 1 from sr_private.accounts a where a.user_id = p.id and a.status <> 'active')
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = auth.uid())
    )
    and (v_city = '' or lower(p.city) = lower(v_city))
    and (
      v_query = ''
      or position(v_query in lower(p.full_name)) > 0
      or position(v_query in lower(p.username)) > 0
    )
  order by p.full_name asc, p.username asc, p.id asc
  limit v_limit offset v_offset;
end;
$$;

create function public.streetroots_discover_people(
  p_city text default null,
  p_query text default '',
  p_limit integer default 20,
  p_offset integer default 0
) returns table (
  user_id uuid, full_name text, username text, avatar_base64 text, city text
) language sql security invoker set search_path = '' as $$
  select * from sr_private.discover_people(p_city, p_query, p_limit, p_offset);
$$;

revoke all on function public.streetroots_list_events(text,text,text,text,uuid,integer,integer),
  public.streetroots_get_event(uuid),
  public.streetroots_explore_posts(text,text,text,text,text,boolean,integer,integer),
  public.streetroots_search_communities(text,text,integer,integer),
  public.streetroots_discover_people(text,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.streetroots_list_events(text,text,text,text,uuid,integer,integer),
  public.streetroots_get_event(uuid),
  public.streetroots_explore_posts(text,text,text,text,text,boolean,integer,integer),
  public.streetroots_search_communities(text,text,integer,integer),
  public.streetroots_discover_people(text,text,integer,integer)
  to authenticated;

revoke all on function
  sr_private.join_event(uuid), sr_private.leave_event(uuid),
  sr_private.notify_event_join(), sr_private.notify_event_changes(),
  sr_private.streetroots_list_my_notifications(integer),
  sr_private.impact_stats(text,text), sr_private.community_stats(uuid),
  sr_private.list_events(text,text,text,text,uuid,integer,integer),
  sr_private.get_event(uuid),
  sr_private.explore_posts(text,text,text,text,text,boolean,integer,integer),
  sr_private.search_communities(text,text,integer,integer),
  sr_private.discover_people(text,text,integer,integer)
  from public, anon, authenticated;
grant execute on function
  sr_private.join_event(uuid), sr_private.leave_event(uuid),
  sr_private.impact_stats(text,text), sr_private.community_stats(uuid),
  sr_private.list_events(text,text,text,text,uuid,integer,integer),
  sr_private.get_event(uuid),
  sr_private.explore_posts(text,text,text,text,text,boolean,integer,integer),
  sr_private.search_communities(text,text,integer,integer),
  sr_private.discover_people(text,text,integer,integer)
  to authenticated;

-- Realtime publication for live event updates.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'events'
    ) then
      alter publication supabase_realtime add table public.events;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_participants'
    ) then
      alter publication supabase_realtime add table public.event_participants;
    end if;
  end if;
end;
$$;

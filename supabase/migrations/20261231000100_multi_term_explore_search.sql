-- Multi-term token search parity for server-backed Explore RPCs.
-- Splits whitespace-delimited search input and requires every term to match
-- at least one eligible field (case-insensitive), matching client discovery rules
-- while preserving all RLS and author privacy-masking checks.

create or replace function sr_private.list_events(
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
  v_terms text[];
  v_limit integer;
  v_offset integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  v_city := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;
  v_query := lower(btrim(coalesce(p_query, '')));
  v_terms := case when v_query = '' then '{}'::text[] else regexp_split_to_array(v_query, '\s+') end;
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
    and not exists (
      select 1 from unnest(v_terms) as term
      where term <> ''
        and position(term in lower(concat_ws(' ', e.title, e.description, e.location_label, e.neighbourhood, e.category, coalesce(c.name, '')))) = 0
    )
  order by
    case when coalesce(p_scope, 'upcoming') = 'upcoming' then e.starts_at end asc nulls last,
    case when coalesce(p_scope, 'upcoming') <> 'upcoming' then e.starts_at end desc nulls last,
    e.id desc
  limit v_limit offset v_offset;
end;
$$;

create or replace function sr_private.explore_posts(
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
  v_terms text[];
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
  v_terms := case when v_query = '' then '{}'::text[] else regexp_split_to_array(v_query, '\s+') end;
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
      and not exists (
        select 1 from unnest(v_terms) as term
        where term <> ''
          and position(term in lower(concat_ws(
            ' ',
            p.text,
            p.neighbourhood,
            p.city,
            p.category,
            case when p.author_id = auth.uid() or au.message_discoverable then au.full_name else '' end,
            case when p.author_id = auth.uid() or au.message_discoverable then au.username else '' end
          ))) = 0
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

create or replace function sr_private.search_communities(
  p_city text, p_query text, p_limit integer, p_offset integer
) returns table (
  id uuid, owner_id uuid, name text, description text, city text, is_open boolean,
  member_count bigint, created_at timestamptz, updated_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_city text;
  v_query text;
  v_terms text[];
  v_limit integer;
  v_offset integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  v_city := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;
  v_query := lower(btrim(coalesce(p_query, '')));
  v_terms := case when v_query = '' then '{}'::text[] else regexp_split_to_array(v_query, '\s+') end;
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
    and not exists (
      select 1 from unnest(v_terms) as term
      where term <> ''
        and position(term in lower(concat_ws(' ', c.name, c.description, c.city))) = 0
    )
  order by c.name asc, c.id asc
  limit v_limit offset v_offset;
end;
$$;

create or replace function sr_private.discover_people(
  p_city text, p_query text, p_limit integer, p_offset integer
) returns table (
  user_id uuid, full_name text, username text, avatar_base64 text, city text
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_city text;
  v_query text;
  v_terms text[];
  v_limit integer;
  v_offset integer;
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  v_city := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  if lower(v_city) in ('bangalore', 'bengaluru') then v_city := 'Bengaluru'; end if;
  v_query := lower(btrim(coalesce(p_query, '')));
  v_terms := case when v_query = '' then '{}'::text[] else regexp_split_to_array(v_query, '\s+') end;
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
    and not exists (
      select 1 from unnest(v_terms) as term
      where term <> ''
        and position(term in lower(concat_ws(' ', p.full_name, p.username))) = 0
    )
  order by p.full_name asc, p.username asc, p.id asc
  limit v_limit offset v_offset;
end;
$$;

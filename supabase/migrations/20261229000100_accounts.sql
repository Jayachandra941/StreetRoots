-- StreetRoots owns these tables. Supabase owns auth.users and auth.uid().
create function public.streetroots_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.streetroots_touch_updated_at() from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  username text not null unique check (username ~ '^[a-z][a-z0-9_]{2,23}$'),
  bio text not null default '' check (char_length(bio) <= 160),
  -- Small owner-only JPEG thumbnail. Never store the original camera file or a remote URL.
  avatar_base64 text check (char_length(avatar_base64) between 8 and 180000
                            and avatar_base64 ~ '^/9j/[A-Za-z0-9+/]*={0,2}$'),
  state text not null check (char_length(btrim(state)) between 2 and 64),
  city text not null check (char_length(btrim(city)) between 2 and 64),
  neighbourhood text not null check (char_length(btrim(neighbourhood)) between 2 and 64),
  onboarded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_interests (
  user_id uuid not null references public.profiles(id) on delete cascade,
  interest text not null check (interest in
    ('Cleanup','Planting','Recycling','Gardening','Wildlife','Water conservation')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, interest)
);

create table public.communities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 100),
  description text not null default '' check (char_length(description) <= 600),
  city text not null check (char_length(btrim(city)) between 2 and 64),
  is_open boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ownership is on the community. A membership alone confers no management rights.
create table public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create index communities_owner_idx on public.communities(owner_id);
create index communities_city_idx on public.communities(city, name);
create index community_members_user_idx on public.community_members(user_id);
create index user_interests_interest_idx on public.user_interests(interest);

create trigger profiles_touch before update on public.profiles
  for each row execute function public.streetroots_touch_updated_at();
create trigger communities_touch before update on public.communities
  for each row execute function public.streetroots_touch_updated_at();

alter table public.profiles enable row level security;
alter table public.user_interests enable row level security;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;

revoke all on public.profiles, public.user_interests, public.communities, public.community_members
  from public, anon, authenticated;

grant select on public.profiles, public.user_interests, public.communities, public.community_members
  to authenticated;
grant insert (id, full_name, username, bio, avatar_base64, state, city, neighbourhood),
  update (full_name, username, bio, avatar_base64, state, city, neighbourhood)
  on public.profiles to authenticated;
grant insert (user_id, interest), delete on public.user_interests to authenticated;
grant insert (owner_id, name, description, city, is_open),
  update (name, description, city, is_open), delete on public.communities to authenticated;
grant insert (community_id, user_id), delete on public.community_members to authenticated;

create policy profiles_read_self on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert_self on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy interests_read_self on public.user_interests for select to authenticated
  using (user_id = (select auth.uid()));
create policy interests_insert_self on public.user_interests for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy interests_remove_self on public.user_interests for delete to authenticated
  using (user_id = (select auth.uid()));

create policy communities_discover on public.communities for select to authenticated
  using ((select auth.uid()) is not null);
create policy communities_create_own on public.communities for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy communities_edit_own on public.communities for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy communities_delete_own on public.communities for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy members_read_self_or_owner on public.community_members for select to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.communities c where c.id = community_id and c.owner_id = (select auth.uid())
  ));
create policy members_join_open on public.community_members for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.communities c where c.id = community_id and c.is_open
  ));
create policy members_leave_or_remove on public.community_members for delete to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.communities c where c.id = community_id and c.owner_id = (select auth.uid())
  ));

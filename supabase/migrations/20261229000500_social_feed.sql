create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  community_id uuid references public.communities(id) on delete cascade,
  city text not null,
  neighbourhood text not null check (char_length(btrim(neighbourhood)) between 2 and 64),
  category text not null check (category in ('Cleanup','Planting','Recycling','Gardening')),
  text text not null check (char_length(btrim(text)) between 1 and 500),
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  parent_id uuid references public.post_comments(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);

create index posts_feed_idx on public.posts(city, created_at desc);
create index posts_author_idx on public.posts(author_id, created_at desc);
create index posts_community_idx on public.posts(community_id, created_at desc);
create index post_comments_post_idx on public.post_comments(post_id, created_at);
create index post_likes_post_idx on public.post_likes(post_id);

create trigger posts_touch before update on public.posts
  for each row execute function public.streetroots_touch_updated_at();
create trigger post_comments_touch before update on public.post_comments
  for each row execute function public.streetroots_touch_updated_at();

create or replace function public.streetroots_enforce_post_owner()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user <> 'postgres' and auth.uid() is not null
     and new.author_id is distinct from auth.uid() then
    raise exception 'Posts must belong to the authenticated account'
      using errcode = '42501';
  end if;
  if new.image_path is not null
     and new.image_path is distinct from (new.author_id::text || '/' || new.id::text || '.jpg') then
    raise exception 'Invalid post image path'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.streetroots_enforce_post_owner() from public, anon, authenticated;
create trigger posts_enforce_owner before insert on public.posts
  for each row execute function public.streetroots_enforce_post_owner();

create or replace function public.streetroots_post_visible(p_post_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.posts p
    where p.id = p_post_id
      and (
        p.author_id = auth.uid()
        or (
          p.community_id is null
          and exists (
            select 1 from public.profiles me
            where me.id = auth.uid() and me.city = p.city
          )
        )
        or (
          p.community_id is not null
          and (
            exists (
              select 1 from public.communities c
              where c.id = p.community_id and c.is_open
            )
            or exists (
              select 1 from public.communities c
              where c.id = p.community_id and c.owner_id = auth.uid()
            )
            or exists (
              select 1 from public.community_members m
              where m.community_id = p.community_id and m.user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

revoke all on function public.streetroots_post_visible(uuid) from public, anon;
grant execute on function public.streetroots_post_visible(uuid) to authenticated;

alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_reports enable row level security;

revoke all on public.posts, public.post_likes, public.post_comments, public.post_reports
  from public, anon, authenticated;
grant select on public.posts, public.post_likes, public.post_comments, public.post_reports to authenticated;
grant insert (author_id, community_id, city, neighbourhood, category, text, image_path),
  update (text, image_path, category, community_id), delete on public.posts to authenticated;
grant insert (post_id, user_id), delete on public.post_likes to authenticated;
grant insert (post_id, parent_id, author_id, text),
  update (text), delete on public.post_comments to authenticated;
grant insert (post_id, reporter_id, reason) on public.post_reports to authenticated;

create policy posts_read_visible on public.posts for select to authenticated
  using (public.streetroots_post_visible(id));
create policy posts_insert_own on public.posts for insert to authenticated
  with check (true);
create policy posts_update_own on public.posts for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy posts_delete_own on public.posts for delete to authenticated
  using (author_id = (select auth.uid()));

create policy likes_read_visible on public.post_likes for select to authenticated
  using (public.streetroots_post_visible(post_id));
create policy likes_insert_own on public.post_likes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.streetroots_post_visible(post_id)
  );
create policy likes_delete_own on public.post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

create policy comments_read_visible on public.post_comments for select to authenticated
  using (public.streetroots_post_visible(post_id));
create policy comments_insert_own on public.post_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.streetroots_post_visible(post_id)
  );
create policy comments_update_own on public.post_comments for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy comments_delete_own on public.post_comments for delete to authenticated
  using (author_id = (select auth.uid()));

create policy reports_insert_own on public.post_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and public.streetroots_post_visible(post_id)
  );
create policy reports_read_own on public.post_reports for select to authenticated
  using (reporter_id = (select auth.uid()));

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('streetroots-posts','streetroots-posts',false,5242880,array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    execute 'drop policy if exists "streetroots post object read" on storage.objects';
    execute 'drop policy if exists "streetroots post object insert" on storage.objects';
    execute 'drop policy if exists "streetroots post object delete" on storage.objects';
    execute 'create policy "streetroots post object read" on storage.objects for select to authenticated using (
      bucket_id = ''streetroots-posts'' and exists (
        select 1 from public.posts p
        where p.image_path = name
          and p.image_path = (p.author_id::text || ''/'' || p.id::text || ''.jpg'')
          and public.streetroots_post_visible(p.id)
      )
    )';
    execute 'create policy "streetroots post object insert" on storage.objects for insert to authenticated with check (
      bucket_id = ''streetroots-posts'' and (storage.foldername(name))[1] = (select auth.uid())::text
    )';
    execute 'create policy "streetroots post object delete" on storage.objects for delete to authenticated using (
      bucket_id = ''streetroots-posts'' and (storage.foldername(name))[1] = (select auth.uid())::text
    )';
  end if;
end;
$$;

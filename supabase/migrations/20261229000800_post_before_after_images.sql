alter table public.posts
  add column before_image_path text,
  add constraint posts_before_image_requires_after
    check (before_image_path is null or image_path is not null);

grant insert (before_image_path) on public.posts to authenticated;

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
  if new.before_image_path is not null
     and new.before_image_path is distinct from
       (new.author_id::text || '/' || new.id::text || '-before.jpg') then
    raise exception 'Invalid before image path'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

do $migration$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "streetroots post object read" on storage.objects';
    execute $policy$
      create policy "streetroots post object read" on storage.objects for select to authenticated using (
        bucket_id = 'streetroots-posts' and exists (
          select 1 from public.posts p
          where public.streetroots_post_visible(p.id)
            and (
              (
                p.image_path = name
                and p.image_path = (p.author_id::text || '/' || p.id::text || '.jpg')
              )
              or (
                p.before_image_path = name
                and p.before_image_path = (p.author_id::text || '/' || p.id::text || '-before.jpg')
              )
            )
        )
      )
    $policy$;
  end if;
end;
$migration$;

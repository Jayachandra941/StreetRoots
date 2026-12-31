drop policy if exists posts_insert_own on public.posts;
create policy posts_insert_own on public.posts for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      community_id is null
      or public.streetroots_is_open_community(community_id)
      or public.streetroots_is_community_owner(community_id)
      or public.streetroots_is_community_member(community_id)
    )
  );

drop policy if exists posts_update_own on public.posts;
create policy posts_update_own on public.posts for update to authenticated
  using (author_id = (select auth.uid()))
  with check (
    author_id = (select auth.uid())
    and (
      community_id is null
      or public.streetroots_is_open_community(community_id)
      or public.streetroots_is_community_owner(community_id)
      or public.streetroots_is_community_member(community_id)
    )
  );

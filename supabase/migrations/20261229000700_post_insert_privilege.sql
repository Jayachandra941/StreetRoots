grant insert on public.posts to authenticated;

drop policy if exists posts_insert_own on public.posts;
create policy posts_insert_own on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()));

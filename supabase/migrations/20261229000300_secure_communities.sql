create or replace function public.streetroots_is_open_community(p_community_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.communities c
    where c.id = p_community_id
      and c.is_open
  );
$$;

create or replace function public.streetroots_is_community_owner(p_community_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.communities c
    where c.id = p_community_id
      and c.owner_id = auth.uid()
  );
$$;

create or replace function public.streetroots_is_community_member(p_community_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.community_members m
    where m.community_id = p_community_id
      and m.user_id = auth.uid()
  );
$$;

revoke all on function public.streetroots_is_open_community(uuid),
  public.streetroots_is_community_owner(uuid),
  public.streetroots_is_community_member(uuid)
  from public, anon;
grant execute on function public.streetroots_is_open_community(uuid),
  public.streetroots_is_community_owner(uuid),
  public.streetroots_is_community_member(uuid)
  to authenticated;

drop policy if exists communities_discover on public.communities;
drop policy if exists members_read_self_or_owner on public.community_members;
drop policy if exists members_join_open on public.community_members;
drop policy if exists members_leave_or_remove on public.community_members;

create policy communities_discover on public.communities for select to authenticated
  using (
    is_open
    or owner_id = (select auth.uid())
    or public.streetroots_is_community_member(id)
  );

create policy members_read_self_or_owner on public.community_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.streetroots_is_community_owner(community_id)
  );
create policy members_join_open on public.community_members for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.streetroots_is_open_community(community_id)
  );
create policy members_leave_or_remove on public.community_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or public.streetroots_is_community_owner(community_id)
  );

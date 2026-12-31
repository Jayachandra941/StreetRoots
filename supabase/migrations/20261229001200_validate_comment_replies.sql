drop policy comments_insert_own on public.post_comments;
create policy comments_insert_own on public.post_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.streetroots_post_visible(post_id)
    and (
      parent_id is null
      or exists (
        select 1
        from public.post_comments parent
        where parent.id = post_comments.parent_id
          and parent.post_id = post_comments.post_id
      )
    )
  );

create or replace function public.streetroots_notify_post_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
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

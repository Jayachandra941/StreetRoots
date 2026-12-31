-- Private moderation state. Never expose this schema through the Data API.
create schema sr_private;
revoke all on schema sr_private from public, anon, authenticated;

create table sr_private.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user','moderator','admin')),
  status text not null default 'active' check (status in ('active','suspended','banned')),
  notice text check (char_length(notice) between 3 and 300)
);

create table sr_private.suspensions (
  community_id uuid primary key references public.communities(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Keep the case after deletion, never a copy of the post, comment or private message.
-- Live references cannot point at a new row if a client reuses a deleted UUID.
create table sr_private.cases (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('post','comment','message','community','person')),
  subject_id uuid not null,
  reporter_id uuid not null,
  author_id uuid not null,
  post_id uuid references public.posts(id) on delete set null,
  comment_id uuid references public.post_comments(id) on delete set null,
  message_id uuid references public.messages(id) on delete set null,
  community_id uuid references public.communities(id) on delete set null,
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  status text not null default 'pending' check (status in ('pending','resolved','dismissed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (kind,subject_id,reporter_id)
);
create index cases_queue on sr_private.cases(status,created_at desc,id);
create index cases_message on sr_private.cases(message_id) where message_id is not null;
create index cases_post on sr_private.cases(post_id) where post_id is not null;
create index cases_comment on sr_private.cases(comment_id) where comment_id is not null;
create index cases_community on sr_private.cases(community_id) where community_id is not null;

-- No cascading keys on the audit ledger. Identifiers survive account/content deletion.
create table sr_private.audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  kind text not null,
  target_id uuid not null,
  case_id uuid,
  reviewed_version text,
  reason text not null check (char_length(reason) between 3 and 300),
  created_at timestamptz not null default clock_timestamp()
);
create index audit_recent on sr_private.audit(created_at desc,id);
create index audit_case on sr_private.audit(case_id,actor_id,created_at desc);
alter table sr_private.accounts enable row level security;
alter table sr_private.suspensions enable row level security;
alter table sr_private.cases enable row level security;
alter table sr_private.audit enable row level security;
revoke all on all tables in schema sr_private from public, anon, authenticated;

create function sr_private.log_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op = 'DELETE' then
    if old.role <> 'user' then
      insert into sr_private.audit(actor_id,action,kind,target_id,reason)
      values (auth.uid(),'role','user',old.user_id,'Staff access removed');
    end if;
    return old;
  end if;
  if new.role <> (case when tg_op='INSERT' then 'user' else old.role end) then
    insert into sr_private.audit(actor_id,action,kind,target_id,reason)
    values (auth.uid(),'role','user',new.user_id,'Database role set to ' || new.role);
  end if;
  return new;
end;
$$;
create trigger record_role after insert or update of role or delete on sr_private.accounts
  for each row execute function sr_private.log_role();

create function sr_private.active() returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and not exists (
    select from sr_private.accounts where user_id=auth.uid() and status <> 'active'
  )
$$;
create function sr_private.available(group_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists (select from sr_private.suspensions where community_id=group_id)
$$;
create function sr_private.can_view_group(group_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select group_id is null or exists (
    select from public.communities c where c.id=group_id and
      (c.is_open or c.owner_id=auth.uid() or public.streetroots_is_community_member(c.id))
  )
$$;
create function sr_private.require_active() returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if not sr_private.active() then raise insufficient_privilege using message='Account unavailable'; end if;
end;
$$;

-- Restrictive policies are ANDed with the existing ownership and audience policies.
do $$
declare t text;
begin
  foreach t in array array['profiles','user_interests','communities','community_members',
    'posts','post_comments','post_likes','post_reports','direct_message_reports',
    'conversations','conversation_reads','messages','user_blocks','community_announcements','notifications']
  loop
    execute format('create policy account_active on public.%I as restrictive for all to authenticated
      using ((select sr_private.active())) with check ((select sr_private.active()))',t);
  end loop;
  if to_regclass('storage.objects') is not null then
    execute $policy$create policy streetroots_active on storage.objects as restrictive for all to authenticated
      using (bucket_id not in ('streetroots-posts','streetroots-messages') or (select sr_private.active()))
      with check (bucket_id not in ('streetroots-posts','streetroots-messages') or (select sr_private.active()))$policy$;
  end if;
end;
$$;
create policy group_active on public.communities as restrictive to authenticated
  using (sr_private.available(id)) with check (sr_private.available(id));
create policy group_active on public.community_members as restrictive to authenticated
  using (sr_private.available(community_id)) with check (sr_private.available(community_id));
create policy group_active on public.community_announcements as restrictive to authenticated
  using (sr_private.available(community_id)) with check (sr_private.available(community_id));
create policy group_active on public.posts as restrictive to authenticated
  using (sr_private.available(community_id)) with check (sr_private.available(community_id));

-- Include suspended communities in the visibility decision used by comments, likes and Storage.
create or replace function public.streetroots_post_visible(p_post_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select sr_private.active() and exists (
    select from public.posts p where p.id=p_post_id and sr_private.available(p.community_id)
    and (p.author_id=auth.uid()
      or (p.community_id is null and exists (select from public.profiles where id=auth.uid() and city=p.city))
      or (p.community_id is not null and sr_private.can_view_group(p.community_id)))
  )
$$;
create policy visible_parent on public.post_comments as restrictive to authenticated
  using (public.streetroots_post_visible(post_id)) with check (public.streetroots_post_visible(post_id));
create policy visible_parent on public.post_likes as restrictive to authenticated
  using (public.streetroots_post_visible(post_id)) with check (public.streetroots_post_visible(post_id));

-- INSERT grants cover all post columns. Validate paths on edits too and keep
-- client-supplied post timestamps from changing engagement statistics.
create function sr_private.stamp_post() returns trigger language plpgsql set search_path='' as $$
begin
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;
create trigger posts_stamp before insert on public.posts for each row execute function sr_private.stamp_post();
create trigger posts_validate_edits before update on public.posts
  for each row execute function public.streetroots_enforce_post_owner();

-- Existing client report forms remain valid. A conversation report identifies
-- only a person. It never grants access to any message.
insert into sr_private.cases(id,kind,subject_id,author_id,reporter_id,post_id,reason,status,created_at)
select r.id,'post',r.post_id,p.author_id,r.reporter_id,p.id,r.reason,
  case r.status when 'open' then 'pending' when 'reviewed' then 'resolved' else 'dismissed' end,r.created_at
from public.post_reports r join public.posts p on p.id=r.post_id;
insert into sr_private.cases(id,kind,subject_id,author_id,reporter_id,reason,created_at)
select r.id,'person',r.reported_user_id,r.reported_user_id,r.reporter_id,r.reason,r.created_at
from public.direct_message_reports r;

create function sr_private.capture_report() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='post_reports' then
    insert into sr_private.cases(id,kind,subject_id,author_id,reporter_id,post_id,reason,created_at)
    select new.id,'post',p.id,p.author_id,new.reporter_id,p.id,new.reason,new.created_at
    from public.posts p where p.id=new.post_id;
  else
    insert into sr_private.cases(id,kind,subject_id,author_id,reporter_id,reason,created_at)
    values (new.id,'person',new.reported_user_id,new.reported_user_id,new.reporter_id,new.reason,new.created_at);
  end if;
  return new;
end;
$$;
create trigger capture_post after insert on public.post_reports for each row execute function sr_private.capture_report();
create trigger capture_person after insert on public.direct_message_reports for each row execute function sr_private.capture_report();

create function sr_private.report_content(p_kind text, p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v_author uuid;
begin
  perform sr_private.require_active();
  if not exists (select from public.profiles where id=auth.uid()) then raise insufficient_privilege; end if;
  case p_kind
  when 'message' then
    select sender_id into v_author from public.messages
      where id=p_id and public.streetroots_is_conversation_participant(conversation_id) for share;
  when 'comment' then
    select author_id into v_author from public.post_comments
      where id=p_id and public.streetroots_post_visible(post_id) for share;
  when 'community' then
    select owner_id into v_author from public.communities
      where id=p_id and sr_private.available(id) and sr_private.can_view_group(id) for share;
  else raise invalid_parameter_value;
  end case;
  if v_author is null or v_author=auth.uid() then raise insufficient_privilege; end if;
  insert into sr_private.cases(kind,subject_id,author_id,reporter_id,reason,message_id,comment_id,community_id)
  values (p_kind,p_id,v_author,auth.uid(),btrim(p_reason),
    case when p_kind='message' then p_id end,
    case when p_kind='comment' then p_id end,
    case when p_kind='community' then p_id end);
end;
$$;
create function public.report_content(p_kind text,p_id uuid,p_reason text)
returns void language sql security invoker set search_path='' as $$
  select sr_private.report_content(p_kind,p_id,p_reason)
$$;
revoke all on function public.report_content(text,uuid,text) from public,anon,authenticated;
grant execute on function public.report_content(text,uuid,text) to authenticated;

-- Phase 5 definer RPCs bypass table RLS. Keep their implementations private
-- and retain their original signatures behind a mandatory live account check.
alter function public.streetroots_unread_message_count() set schema sr_private;
create function public.streetroots_unread_message_count()
returns integer language plpgsql stable security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  return sr_private.streetroots_unread_message_count();
end;
$$;
revoke all on function public.streetroots_unread_message_count() from public, anon, authenticated;
grant execute on function public.streetroots_unread_message_count() to authenticated;

create or replace function public.streetroots_can_send_message(
  p_conversation_id uuid,
  p_sender_id uuid
)
returns boolean language sql stable security definer set search_path = '' as $$
  select sr_private.active() and p_sender_id = auth.uid()
    and exists (
      select 1
      from public.conversations c
      where c.id = p_conversation_id
        and auth.uid() in (c.user_low_id, c.user_high_id)
        and not exists (select from sr_private.accounts a
          where a.user_id in (c.user_low_id,c.user_high_id) and a.status <> 'active')
        and not exists (
          select 1
          from public.user_blocks b
          where (b.blocker_id = c.user_low_id and b.blocked_id = c.user_high_id)
             or (b.blocker_id = c.user_high_id and b.blocked_id = c.user_low_id)
        )
    );
$$;

alter function public.streetroots_create_direct_conversation(uuid) set schema sr_private;
create function public.streetroots_create_direct_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  if exists (select from sr_private.accounts where user_id=p_other_user_id and status <> 'active')
    then raise insufficient_privilege; end if;
  return sr_private.streetroots_create_direct_conversation(p_other_user_id);
end;
$$;
revoke all on function public.streetroots_create_direct_conversation(uuid) from public, anon, authenticated;
grant execute on function public.streetroots_create_direct_conversation(uuid) to authenticated;

alter function public.streetroots_search_message_recipients(text) set schema sr_private;
create function public.streetroots_search_message_recipients(p_query text)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_base64 text
) language plpgsql stable security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  return query select s.* from sr_private.streetroots_search_message_recipients(p_query) s
    where not exists (select from sr_private.accounts a where a.user_id=s.user_id and a.status <> 'active');
end;
$$;
revoke all on function public.streetroots_search_message_recipients(text) from public, anon, authenticated;
grant execute on function public.streetroots_search_message_recipients(text) to authenticated;

alter function public.streetroots_list_my_conversations() set schema sr_private;
create function public.streetroots_list_my_conversations()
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
) language plpgsql stable security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  return query select * from sr_private.streetroots_list_my_conversations();
end;
$$;
revoke all on function public.streetroots_list_my_conversations() from public, anon, authenticated;
grant execute on function public.streetroots_list_my_conversations() to authenticated;

alter function public.streetroots_mark_conversation_read(uuid) set schema sr_private;
create function public.streetroots_mark_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  perform sr_private.streetroots_mark_conversation_read(p_conversation_id);
end;
$$;
revoke all on function public.streetroots_mark_conversation_read(uuid) from public, anon, authenticated;
grant execute on function public.streetroots_mark_conversation_read(uuid) to authenticated;

alter function public.streetroots_list_my_notifications(integer) set schema sr_private;
create function public.streetroots_list_my_notifications(p_limit integer default 50)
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
) language plpgsql stable security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  return query select n.notification_id,n.notification_type,n.actor_id,n.actor_full_name,
    n.actor_username,n.actor_avatar_base64,
    case when sr_private.can_view_group(n.community_id) and sr_private.available(n.community_id)
      then n.community_name end,
    n.post_id,n.comment_id,n.conversation_id,n.community_id,n.announcement_id,n.created_at,n.read_at
    from sr_private.streetroots_list_my_notifications(p_limit) n;
end;
$$;
revoke all on function public.streetroots_list_my_notifications(integer) from public, anon, authenticated;
grant execute on function public.streetroots_list_my_notifications(integer) to authenticated;

alter function public.streetroots_unread_notification_count() set schema sr_private;
create function public.streetroots_unread_notification_count()
returns integer language plpgsql stable security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  return sr_private.streetroots_unread_notification_count();
end;
$$;
revoke all on function public.streetroots_unread_notification_count() from public, anon, authenticated;
grant execute on function public.streetroots_unread_notification_count() to authenticated;

alter function public.streetroots_mark_notification_read(uuid) set schema sr_private;
create function public.streetroots_mark_notification_read(p_notification_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  perform sr_private.streetroots_mark_notification_read(p_notification_id);
end;
$$;
revoke all on function public.streetroots_mark_notification_read(uuid) from public, anon, authenticated;
grant execute on function public.streetroots_mark_notification_read(uuid) to authenticated;

alter function public.streetroots_mark_all_notifications_read() set schema sr_private;
create function public.streetroots_mark_all_notifications_read()
returns void language plpgsql security definer set search_path='' as $$
begin
  perform sr_private.require_active();
  perform sr_private.streetroots_mark_all_notifications_read();
end;
$$;
revoke all on function public.streetroots_mark_all_notifications_read() from public, anon, authenticated;
grant execute on function public.streetroots_mark_all_notifications_read() to authenticated;

revoke all on all functions in schema sr_private from public, anon, authenticated;
grant usage on schema sr_private to authenticated;
grant execute on function sr_private.active(), sr_private.available(uuid),
  sr_private.report_content(text,uuid,text) to authenticated;

-- Keep the Phase 5 same-post reply check without a recursive policy on post_comments.
create function sr_private.valid_reply(parent uuid, post uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select parent is null or (public.streetroots_post_visible(post) and exists (
    select from public.post_comments where id=parent and post_id=post))
$$;
revoke all on function sr_private.valid_reply(uuid,uuid) from public, anon;
grant execute on function sr_private.valid_reply(uuid,uuid) to authenticated;
drop policy comments_insert_own on public.post_comments;
create policy comments_insert_own on public.post_comments for insert to authenticated with check (
  author_id = (select auth.uid()) and public.streetroots_post_visible(post_id)
  and sr_private.valid_reply(parent_id,post_id)
);

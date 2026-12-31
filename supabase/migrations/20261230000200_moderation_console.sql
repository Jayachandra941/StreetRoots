-- Staff access is assigned by a database operator only. No claim or profile
-- metadata supplied by the app participates in an authorization decision.
create function sr_private.staff_role() returns text
language sql stable security definer set search_path='' as $$
  select role from sr_private.accounts
  where user_id=auth.uid() and status='active' and role in ('admin','moderator')
$$;
create function sr_private.require_staff() returns text
language plpgsql stable security definer set search_path='' as $$
declare v_role text := sr_private.staff_role();
begin
  if v_role is null then raise insufficient_privilege using message='Staff access required'; end if;
  return v_role;
end;
$$;
create function sr_private.moderation_self() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',auth.uid(),'role',coalesce(sr_private.staff_role(),'user'),
    'status',coalesce(a.status,'active'),'notice',a.notice)
  from (select auth.uid() as uid) me left join sr_private.accounts a on a.user_id=me.uid
  where me.uid is not null
$$;

-- The dashboard returns aggregate counts only. Use UTC calendar days for the chart.
create index posts_activity_time on public.posts(created_at);
create index likes_activity_time on public.post_likes(created_at);
create index comments_activity_time on public.post_comments(created_at);
create index messages_activity_time on public.messages(created_at);

create function sr_private.moderation_dashboard() returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb;
begin
  perform sr_private.require_staff();
  with days as (select current_date-i as day from generate_series(0,6) i),
  events as (
    select created_at,author_id as actor from public.posts where created_at>=now()-interval '30 days'
    union all select created_at,author_id from public.post_comments where created_at>=now()-interval '30 days'
    union all select created_at,user_id from public.post_likes where created_at>=now()-interval '30 days'
    union all select created_at,sender_id from public.messages where created_at>=now()-interval '30 days'
  ), engaged as (select created_at::date as day,count(*) as n from events group by 1),
  joined as (select created_at::date as day,count(*) as n from auth.users where created_at>=current_date-6 group by 1)
  select jsonb_build_object(
    'users',(select count(*) from auth.users),
    'active_users',(select count(*) from auth.users u where
      (u.last_sign_in_at>=now()-interval '30 days' or u.id in (select actor from events))
      and not exists (select from sr_private.accounts a where a.user_id=u.id and a.status<>'active')),
    'communities',(select count(*) from public.communities),
    'active_communities',(select count(*) from public.communities c where sr_private.available(c.id)),
    'posts',(select count(*) from public.posts),
    'comments',(select count(*) from public.post_comments),
    'messages',(select count(*) from public.messages),
    'pending',(select count(*) from sr_private.cases where status='pending'),
    'resolved',(select count(*) from sr_private.cases where status='resolved'),
    'dismissed',(select count(*) from sr_private.cases where status='dismissed'),
    'days',(select jsonb_agg(jsonb_build_object('date',d.day,'growth',coalesce(j.n,0),
      'engagement',coalesce(e.n,0)) order by d.day)
      from days d left join joined j using(day) left join engaged e using(day))
  ) into result;
  return result;
end;
$$;

-- Membership rules still apply to staff. Only the existence and enforcement
-- status of a reported or suspended private group may be shown to nonmembers.
create function sr_private.reviewable(r sr_private.cases) returns boolean
language sql stable security definer set search_path='' as $$
  select case r.kind
    when 'post' then exists (select from public.posts p where p.id=r.post_id
      and sr_private.can_view_group(p.community_id))
    when 'comment' then exists (select from public.post_comments c join public.posts p on p.id=c.post_id
      where c.id=r.comment_id and sr_private.can_view_group(p.community_id))
    when 'community' then r.community_id is not null and sr_private.can_view_group(r.community_id)
    when 'message' then r.message_id is not null
    else false end
$$;

create function sr_private.moderation_list(p_section text,p_query text default '',
  p_filter text default 'all',p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  q text := lower(btrim(coalesce(p_query,'')));
  result jsonb;
  skip integer := coalesce(p_page,0)*20;
begin
  perform sr_private.require_staff();
  if skip<0 or char_length(q)>100 then raise invalid_parameter_value; end if;
  -- The 21st item tells the client there is another page.
  case p_section
  when 'users' then
    select jsonb_agg(t) into result from (
      select u.id, p.full_name, p.username, u.created_at, u.last_sign_in_at,
        u.email_confirmed_at is not null as verified,
        coalesce(a.role,'user') as role,coalesce(a.status,'active') as status,
        (select count(*) from sr_private.audit h where h.kind='user' and h.target_id=u.id
          and h.action='warn') as warnings
      from auth.users u left join public.profiles p on p.id=u.id
      left join sr_private.accounts a on a.user_id=u.id
      where (p_filter='all' or p_filter=coalesce(a.status,'active') or p_filter=coalesce(a.role,'user'))
        and (q='' or position(q in lower(concat_ws(' ',p.username,p.full_name,u.id::text)))>0)
      order by u.created_at desc,u.id limit 21 offset skip
    ) t;
  when 'communities' then
    select jsonb_agg(t) into result from (
      select c.id, c.is_open, c.created_at, c.owner_id<>auth.uid() as can_manage, case when visible then c.name end as name,
        case when visible then c.city end as city,
        case when s.community_id is null then 'active' else 'suspended' end as status,
        (select count(*) from sr_private.cases r where r.community_id=c.id and r.status='pending') as pending
      from public.communities c left join sr_private.suspensions s on s.community_id=c.id
      cross join lateral (select sr_private.can_view_group(c.id) as visible) access
      where (visible or s.community_id is not null or exists (
          select from sr_private.cases r where r.community_id=c.id and r.status='pending'))
        and (p_filter='all' or p_filter=case when s.community_id is null then 'active' else 'suspended' end)
        and (q='' or position(q in c.id::text)>0 or (visible and position(q in lower(c.name))>0))
      order by c.created_at desc,c.id limit 21 offset skip
    ) t;
  when 'reports' then
    select jsonb_agg(t) into result from (
      select r.id,r.kind,r.status,r.reason,r.created_at,r.closed_at,
        case when r.kind='person' or sr_private.reviewable(r) then r.author_id end as author_id,
        r.community_id, r.status='pending' and sr_private.reviewable(r) as reviewable,
        auth.uid() in (r.author_id,r.reporter_id) as conflict
      from sr_private.cases r
      where (p_filter='all' or r.status=p_filter)
        and (q='' or position(q in lower(concat_ws(' ',r.id::text,r.kind,r.reason,r.community_id::text)))>0)
      order by r.created_at desc,r.id limit 21 offset skip
    ) t;
  when 'history' then
    select jsonb_agg(t) into result from (
      select h.id,h.actor_id,h.action,h.kind,h.target_id,h.case_id,h.reason,h.created_at,p.username as actor from sr_private.audit h
      left join public.profiles p on p.id=h.actor_id
      where q='' or position(q in lower(concat_ws(' ',h.kind,h.action,h.target_id::text,h.case_id::text,p.username)))>0
      order by h.created_at desc,h.id limit 21 offset skip
    ) t;
  else raise invalid_parameter_value;
  end case;
  return coalesce(result,'[]'::jsonb);
end;
$$;

-- A specific pending case is required. A reviewer never receives conversation
-- history, the reporter identity or a general message lookup endpoint.
create function sr_private.moderation_evidence(p_case uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  r sr_private.cases;
  body text;
  photo text;
  before_photo text;
  version_seen text;
  review_id uuid;
begin
  perform sr_private.require_staff();
  select * into r from sr_private.cases where id=p_case for share;
  if not found or r.status<>'pending' or auth.uid() in (r.author_id,r.reporter_id)
     or not sr_private.reviewable(r) then raise insufficient_privilege; end if;
  case r.kind
  when 'post' then
    select p.text,p.image_path,p.before_image_path,p.xmin::text into body,photo,before_photo,version_seen
    from public.posts p where p.id=r.post_id for share;
  when 'comment' then select c.text,c.xmin::text into body,version_seen from public.post_comments c where c.id=r.comment_id for share;
  when 'message' then select m.body,m.image_path,m.xmin::text into body,photo,version_seen from public.messages m where m.id=r.message_id for share;
  when 'community' then select concat_ws(' • ',c.name,c.description) into body from public.communities c where c.id=r.community_id for share;
  else raise insufficient_privilege;
  end case;
  if not found then raise no_data_found; end if;
  insert into sr_private.audit(actor_id,action,kind,target_id,case_id,reason,reviewed_version)
    values (auth.uid(),'review',r.kind,r.subject_id,r.id,'Opened reported evidence',version_seen)
    returning id into review_id;
  return jsonb_build_object('review_id',review_id,'body',body,'image',photo,'before',before_photo);
end;
$$;

-- Keep an operator cleanup queue for removed files. Storage owns the objects.
-- Deny reads through every policy, including the sender's cleanup permission.
create table sr_private.removed_media (
  bucket text not null,
  path text not null,
  removed_at timestamptz not null default now(),
  primary key(bucket,path)
);
alter table sr_private.removed_media enable row level security;
revoke all on sr_private.removed_media from public,anon,authenticated;
create function sr_private.media_visible(p_bucket text,p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists (select from sr_private.removed_media where bucket=p_bucket and path=p_path)
$$;
revoke all on function sr_private.media_visible(text,text) from public,anon,authenticated;
grant execute on function sr_private.media_visible(text,text) to authenticated;

-- Access to a file follows the same case and a recent, logged evidence review.
-- Check the canonical path even on posts edited by earlier app versions.
create function sr_private.review_media(bucket text, path text) returns boolean
language sql stable security definer set search_path='' as $$
  select sr_private.staff_role() is not null and exists (
    select from sr_private.audit h join sr_private.cases r on h.case_id=r.id
    left join public.messages m on r.message_id=m.id
    left join public.posts p on r.post_id=p.id
    where h.actor_id=auth.uid() and h.action='review' and h.created_at>now()-interval '1 minute'
      and r.status='pending' and sr_private.reviewable(r) and (
        (bucket='streetroots-messages' and r.kind='message' and m.xmin::text=h.reviewed_version and m.image_path=path
         and path=m.conversation_id::text||'/'||m.sender_id::text||'/'||m.id::text||'.jpg')
        or (bucket='streetroots-posts' and r.kind='post' and p.xmin::text=h.reviewed_version
          and ((p.image_path=path and path=p.author_id::text||'/'||p.id::text||'.jpg')
            or (p.before_image_path=path and path=p.author_id::text||'/'||p.id::text||'-before.jpg')))
      )
  )
$$;
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute $policy$create policy streetroots_removed_media on storage.objects as restrictive to authenticated
      using (bucket_id not in ('streetroots-posts','streetroots-messages') or sr_private.media_visible(bucket_id,name))
      with check (bucket_id not in ('streetroots-posts','streetroots-messages') or sr_private.media_visible(bucket_id,name))$policy$;
    execute $policy$create policy streetroots_review on storage.objects for select to authenticated
      using (bucket_id in ('streetroots-posts','streetroots-messages') and sr_private.review_media(bucket_id,name))$policy$;
  end if;
end;
$$;

-- All actions are atomic with their audit entry. Lock the actor and affected
-- rows so a stale dialog cannot close a case twice or remove changed evidence.
create function sr_private.moderation_action(p_action text,p_id uuid,p_reason text,p_review uuid default null) returns void
language plpgsql security definer set search_path='' as $$
declare
  actor text;
  account sr_private.accounts;
  r sr_private.cases;
  kind text;
  target uuid := p_id;
  case_ref uuid;
  reviewed timestamptz;
  version_seen text;
  changed integer;
begin
  select role into actor from sr_private.accounts where user_id=auth.uid()
    and status='active' and role in ('moderator','admin') for share;
  if not found then raise insufficient_privilege; end if;
  p_reason := btrim(p_reason);
  if p_id is null or p_action is null or p_reason is null or char_length(p_reason) not between 3 and 300
    then raise invalid_parameter_value; end if;

  if p_action in ('warn','suspend','ban','reactivate') then
    kind := 'user';
    if p_id=auth.uid() or (actor<>'admin' and p_action in ('ban','reactivate')) then
      raise insufficient_privilege;
    end if;
    insert into sr_private.accounts(user_id) values (p_id) on conflict do nothing;
    select * into strict account from sr_private.accounts where user_id=p_id for update;
    if account.role<>'user' then raise insufficient_privilege; end if;
    if (p_action in ('warn','suspend') and account.status<>'active')
      or (p_action='ban' and account.status='banned')
      or (p_action='reactivate' and account.status='active') then raise invalid_parameter_value; end if;
    update sr_private.accounts set
      status=case p_action when 'ban' then 'banned' when 'suspend' then 'suspended' else 'active' end,
      notice=case when p_action<>'reactivate' then p_reason end
    where user_id=p_id;
  elsif p_action in ('pause','restore') then
    kind := 'community';
    if actor<>'admin' then raise insufficient_privilege; end if;
    perform 1 from public.communities c where c.id=p_id and c.owner_id<>auth.uid()
      and (sr_private.can_view_group(c.id) or not sr_private.available(c.id) or exists (
        select from sr_private.cases x where x.community_id=c.id and x.status='pending'
      )) for update;
    if not found then raise insufficient_privilege; end if;
    if p_action='pause' then
      insert into sr_private.suspensions(community_id) values (p_id);
    else
      delete from sr_private.suspensions where community_id=p_id;
      if not found then raise invalid_parameter_value; end if;
    end if;
  elsif p_action in ('dismiss','resolve','remove') then
    select * into r from sr_private.cases where id=p_id for update;
    if not found or r.status<>'pending' or auth.uid() in (r.author_id,r.reporter_id)
      then raise insufficient_privilege; end if;
    target:=r.subject_id;
    case_ref:=r.id;
    kind:=r.kind;
    if p_action='remove' then
      select h.created_at,h.reviewed_version into reviewed,version_seen from sr_private.audit h
        where h.id=p_review and h.case_id=r.id and h.actor_id=auth.uid() and h.action='review';
      if reviewed is null or reviewed<now()-interval '10 minutes' or not sr_private.reviewable(r)
        then raise insufficient_privilege; end if;
      case r.kind
      when 'post' then
        -- Derive the canonical names from the post instead of trusting a stored path.
        insert into sr_private.removed_media(bucket,path)
        select 'streetroots-posts',p.author_id::text||'/'||p.id::text||suffix
        from public.posts p cross join (values ('.jpg'),('-before.jpg')) as filenames(suffix)
        where p.id=r.post_id and (p.image_path is not null or p.before_image_path is not null)
        on conflict do nothing;
        delete from public.posts where id=r.post_id and xmin::text=version_seen;
      when 'comment' then
        -- Do not cascade moderation of a comment into removal of other users' replies.
        perform 1 from public.post_comments where id=r.comment_id for update;
        update public.post_comments set parent_id=null where parent_id=r.comment_id;
        delete from public.post_comments where id=r.comment_id and xmin::text=version_seen;
      when 'message' then
        insert into sr_private.removed_media(bucket,path)
        select 'streetroots-messages',m.image_path from public.messages m
        where m.id=r.message_id and m.image_path is not null on conflict do nothing;
        delete from public.notifications where type='direct_message' and source_id=r.message_id;
        delete from public.messages where id=r.message_id and xmin::text=version_seen;
      else raise invalid_parameter_value;
      end case;
      get diagnostics changed = row_count;
      if changed<>1 then raise exception 'Review the current evidence again' using errcode='40001'; end if;
    end if;
    update sr_private.cases set status=case when p_action='dismiss' then 'dismissed' else 'resolved' end,
      closed_at=now() where id=r.id;
    if r.kind='post' then
      update public.post_reports set status=case when p_action='dismiss' then 'dismissed' else 'reviewed' end
        where id=r.id;
    end if;
  else raise invalid_parameter_value;
  end if;
  insert into sr_private.audit(actor_id,action,kind,target_id,case_id,reason)
  values (auth.uid(),p_action,kind,target,case_ref,p_reason);
end;
$$;

revoke all on function sr_private.staff_role(),sr_private.require_staff(),
  sr_private.reviewable(sr_private.cases),sr_private.review_media(text,text) from public,anon,authenticated;
grant execute on function sr_private.review_media(text,text) to authenticated;

-- Expose only invoker entry points via PostgREST. Authenticated callers can
-- execute the checked operations, with no direct table grants or raw RPCs.
grant usage on schema sr_private to authenticated;

create function public.moderation_self()
returns jsonb language sql stable security invoker set search_path='' as $$
  select sr_private.moderation_self()
$$;
revoke all on function public.moderation_self(),sr_private.moderation_self() from public,anon,authenticated;
grant execute on function public.moderation_self(),sr_private.moderation_self() to authenticated;

create function public.moderation_dashboard()
returns jsonb language sql stable security invoker set search_path='' as $$
  select sr_private.moderation_dashboard()
$$;
revoke all on function public.moderation_dashboard(),sr_private.moderation_dashboard() from public,anon,authenticated;
grant execute on function public.moderation_dashboard(),sr_private.moderation_dashboard() to authenticated;

create function public.moderation_list(p_section text,p_query text default '',p_filter text default 'all',p_page integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
  select sr_private.moderation_list(p_section,p_query,p_filter,p_page)
$$;
revoke all on function public.moderation_list(text,text,text,integer),sr_private.moderation_list(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.moderation_list(text,text,text,integer),sr_private.moderation_list(text,text,text,integer) to authenticated;

create function public.moderation_evidence(p_case uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select sr_private.moderation_evidence(p_case)
$$;
revoke all on function public.moderation_evidence(uuid),sr_private.moderation_evidence(uuid) from public,anon,authenticated;
grant execute on function public.moderation_evidence(uuid),sr_private.moderation_evidence(uuid) to authenticated;

create function public.moderation_action(p_action text,p_id uuid,p_reason text,p_review uuid default null)
returns void language sql security invoker set search_path='' as $$
  select sr_private.moderation_action(p_action,p_id,p_reason,p_review)
$$;
revoke all on function public.moderation_action(text,uuid,text,uuid),sr_private.moderation_action(text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.moderation_action(text,uuid,text,uuid),sr_private.moderation_action(text,uuid,text,uuid) to authenticated;

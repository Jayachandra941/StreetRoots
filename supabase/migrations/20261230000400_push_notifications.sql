-- Push notification tokens & user notification preferences (local-verified; requires approval before remote push).
-- Remote delivery requires an Edge Function + EAS/APNs/FCM credentials configured out-of-band.

create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  likes boolean not null default true,
  comments boolean not null default true,
  messages boolean not null default true,
  communities boolean not null default true,
  events boolean not null default true,
  push_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null check (expo_push_token ~ '^ExponentPushToken\[[A-Za-z0-9_-]{10,200}\]$'),
  platform text not null check (platform in ('ios','android','web')),
  device_name text check (device_name is null or char_length(device_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, expo_push_token)
);
create index push_tokens_user_idx on public.push_tokens (user_id);

create trigger notification_preferences_touch before update on public.notification_preferences
  for each row execute function public.streetroots_touch_updated_at();
create trigger push_tokens_touch before update on public.push_tokens
  for each row execute function public.streetroots_touch_updated_at();

alter table public.notification_preferences enable row level security;
alter table public.push_tokens enable row level security;
revoke all on public.notification_preferences, public.push_tokens from public, anon, authenticated;
grant select, insert (user_id, likes, comments, messages, communities, events, push_enabled),
  update (likes, comments, messages, communities, events, push_enabled)
  on public.notification_preferences to authenticated;
grant select, insert (user_id, expo_push_token, platform, device_name),
  update (platform, device_name, updated_at), delete
  on public.push_tokens to authenticated;

create policy account_active on public.notification_preferences as restrictive for all to authenticated
  using ((select sr_private.active())) with check ((select sr_private.active()));
create policy account_active on public.push_tokens as restrictive for all to authenticated
  using ((select sr_private.active())) with check ((select sr_private.active()));

create policy prefs_read_self on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy prefs_insert_self on public.notification_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy prefs_update_self on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy push_tokens_read_self on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_tokens_insert_self on public.push_tokens for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy push_tokens_update_self on public.push_tokens for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_tokens_delete_self on public.push_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

-- Helper used by server-side Edge Function / database webhook before dispatching push.
create function sr_private.push_allowed(p_user_id uuid, p_type text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.notification_preferences np
    where np.user_id = p_user_id
      and np.push_enabled
      and not exists (select 1 from sr_private.accounts a where a.user_id = p_user_id and a.status <> 'active')
      and case
        when p_type = 'post_like' then np.likes
        when p_type in ('post_comment', 'comment_reply') then np.comments
        when p_type = 'direct_message' then np.messages
        when p_type in ('community_join', 'community_leave', 'community_announcement') then np.communities
        when p_type in ('event_created', 'event_join', 'event_updated', 'event_cancelled') then np.events
        else false
      end
  );
$$;
revoke all on function sr_private.push_allowed(uuid,text) from public, anon, authenticated;

-- Respect user in-app notification preferences in notifications triggers (messages/announcements/events/likes/comments).
create function public.streetroots_register_push_token(
  p_token text, p_platform text, p_device_name text default null
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  insert into public.push_tokens (user_id, expo_push_token, platform, device_name)
  values (auth.uid(), btrim(p_token), p_platform, nullif(btrim(coalesce(p_device_name, '')), ''))
  on conflict (user_id, expo_push_token)
  do update set platform = excluded.platform, device_name = excluded.device_name, updated_at = now();
end;
$$;

create function public.streetroots_unregister_push_token(p_token text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not sr_private.active() then
    raise insufficient_privilege using message = 'Account unavailable';
  end if;
  delete from public.push_tokens where user_id = auth.uid() and expo_push_token = btrim(p_token);
end;
$$;

revoke all on function public.streetroots_register_push_token(text,text,text),
  public.streetroots_unregister_push_token(text) from public, anon, authenticated;
grant execute on function public.streetroots_register_push_token(text,text,text),
  public.streetroots_unregister_push_token(text) to authenticated;

alter table public.profiles
  add column message_discoverable boolean not null default false;

grant update (message_discoverable) on public.profiles to authenticated;

create or replace function public.streetroots_create_direct_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_low uuid;
  v_high uuid;
  v_conversation_id uuid;
begin
  if auth.uid() is null or p_other_user_id is null or p_other_user_id = auth.uid() then
    raise exception 'Choose another signed-in user' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_other_user_id) then
    raise exception 'That user is unavailable' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = p_other_user_id)
       or (b.blocker_id = p_other_user_id and b.blocked_id = auth.uid())
  ) then
    raise exception 'Messaging is unavailable for this user' using errcode = '42501';
  end if;

  v_low := least(auth.uid(), p_other_user_id);
  v_high := greatest(auth.uid(), p_other_user_id);
  select c.id into v_conversation_id
  from public.conversations c
  where c.user_low_id = v_low and c.user_high_id = v_high;
  if v_conversation_id is not null then
    return v_conversation_id;
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_other_user_id and p.message_discoverable
  ) then
    raise exception 'That user is unavailable' using errcode = '22023';
  end if;

  insert into public.conversations (user_low_id, user_high_id, created_by)
  values (v_low, v_high, auth.uid())
  on conflict (user_low_id, user_high_id) do nothing;
  select c.id into v_conversation_id
  from public.conversations c
  where c.user_low_id = v_low and c.user_high_id = v_high;
  return v_conversation_id;
end;
$$;

create or replace function public.streetroots_search_message_recipients(p_query text)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_base64 text
) language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.username, p.avatar_base64
  from public.profiles p
  where auth.uid() is not null
    and char_length(btrim(coalesce(p_query, ''))) >= 2
    and p.message_discoverable
    and p.id <> auth.uid()
    and (
      position(lower(btrim(p_query)) in lower(p.full_name)) > 0
      or position(lower(btrim(p_query)) in lower(p.username)) > 0
    )
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = auth.uid())
    )
  order by p.full_name, p.username
  limit 20;
$$;

-- A failed interest insert or username conflict rolls back the entire save.
-- The expected ID protects against an account changing while the form is open.
create function public.complete_onboarding(
  p_user_id uuid, p_full_name text, p_username text, p_bio text,
  p_avatar_base64 text, p_state text, p_city text, p_neighbourhood text, p_interests text[]
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'Account changed' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_interests), 0) not between 1 and 6 then
    raise exception 'Choose at least one interest' using errcode = '22023';
  end if;

  insert into public.profiles (id, full_name, username, bio, avatar_base64, state, city, neighbourhood)
  values (auth.uid(), btrim(p_full_name), lower(btrim(p_username)), btrim(p_bio),
          p_avatar_base64, btrim(p_state), btrim(p_city), btrim(p_neighbourhood))
  on conflict (id) do update set
    full_name = excluded.full_name, username = excluded.username, bio = excluded.bio,
    avatar_base64 = excluded.avatar_base64, state = excluded.state, city = excluded.city,
    neighbourhood = excluded.neighbourhood;

  delete from public.user_interests where user_id = auth.uid();
  insert into public.user_interests (user_id, interest)
    select distinct auth.uid(), value from unnest(p_interests) as t(value);
end;
$$;
revoke all on function public.complete_onboarding(uuid,text,text,text,text,text,text,text,text[])
  from public, anon, authenticated;
grant execute on function public.complete_onboarding(uuid,text,text,text,text,text,text,text,text[])
  to authenticated;

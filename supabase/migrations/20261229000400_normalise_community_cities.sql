create or replace function public.streetroots_normalise_city(p_city text)
returns text language sql immutable set search_path = '' as $$
  select case
    when lower(btrim(regexp_replace(p_city, '\s+', ' ', 'g'))) in ('bangalore', 'bengaluru')
      then 'Bengaluru'
    else btrim(regexp_replace(p_city, '\s+', ' ', 'g'))
  end;
$$;

revoke all on function public.streetroots_normalise_city(text) from public, anon, authenticated;
grant execute on function public.streetroots_normalise_city(text) to authenticated;

update public.profiles
set city = public.streetroots_normalise_city(city);

update public.communities
set city = public.streetroots_normalise_city(city);

create or replace function public.streetroots_normalise_profile_city()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.city := public.streetroots_normalise_city(new.city);
  return new;
end;
$$;

create or replace function public.streetroots_normalise_community_city()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.city := public.streetroots_normalise_city(new.city);
  return new;
end;
$$;

revoke all on function public.streetroots_normalise_profile_city(),
  public.streetroots_normalise_community_city()
  from public, anon, authenticated;

create trigger profiles_normalise_city before insert or update of city on public.profiles
  for each row execute function public.streetroots_normalise_profile_city();

create trigger communities_normalise_city before insert or update of city on public.communities
  for each row execute function public.streetroots_normalise_community_city();

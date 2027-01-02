create table if not exists public.seller_public_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  public_name text not null check (char_length(public_name) between 1 and 240)
);

alter table public.seller_public_profiles enable row level security;

drop policy if exists "Public can read seller display names" on public.seller_public_profiles;
create policy "Public can read seller display names"
on public.seller_public_profiles
for select
to anon, authenticated
using (true);

revoke all on public.seller_public_profiles from public;
grant select on public.seller_public_profiles to anon, authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.sync_seller_public_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen_name text;
begin
  if new.navigation_display = 'business' then
    chosen_name := coalesce(nullif(btrim(new.business_name), ''), nullif(btrim(new.display_name), ''), 'Vendeur');
  elsif new.navigation_display = 'both' then
    chosen_name := concat_ws(' · ', nullif(btrim(new.business_name), ''), nullif(btrim(new.display_name), ''));
    chosen_name := coalesce(nullif(chosen_name, ''), 'Vendeur');
  else
    chosen_name := coalesce(nullif(btrim(new.display_name), ''), nullif(btrim(new.business_name), ''), 'Vendeur');
  end if;

  insert into public.seller_public_profiles (id, public_name)
  values (new.id, chosen_name)
  on conflict (id) do update set public_name = excluded.public_name;

  return new;
end;
$$;

drop trigger if exists sync_seller_public_profile on public.profiles;
create trigger sync_seller_public_profile
after insert or update of display_name, business_name, navigation_display
on public.profiles
for each row execute function private.sync_seller_public_profile();

insert into public.seller_public_profiles (id, public_name)
select
  p.id,
  case
    when p.navigation_display = 'business'
      then coalesce(nullif(btrim(p.business_name), ''), nullif(btrim(p.display_name), ''), 'Vendeur')
    when p.navigation_display = 'both'
      then coalesce(nullif(concat_ws(' · ', nullif(btrim(p.business_name), ''), nullif(btrim(p.display_name), '')), ''), 'Vendeur')
    else coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.business_name), ''), 'Vendeur')
  end
from public.profiles p
on conflict (id) do update set public_name = excluded.public_name;

-- Keep a private creation ledger so deleting an announcement cannot reset the limit.
create table if not exists public.listing_creation_events (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists listing_creation_events_owner_created_at_idx
  on public.listing_creation_events (owner_id, created_at desc);

alter table public.listing_creation_events enable row level security;

revoke all privileges on table public.listing_creation_events from anon, authenticated;

-- Limit each seller to 10 new listings in any rolling 24-hour window.
-- The per-owner transaction advisory lock prevents concurrent requests from bypassing the count.
create or replace function public.enforce_listing_creation_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recent_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));

  delete from public.listing_creation_events
   where owner_id = new.owner_id
     and created_at < now() - interval '24 hours';

  select count(*)::integer
    into recent_count
    from public.listing_creation_events
   where owner_id = new.owner_id
     and created_at >= now() - interval '24 hours';

  if recent_count >= 10 then
    raise exception 'LISTING_RATE_LIMIT_EXCEEDED'
      using errcode = 'P0001',
            hint = 'A seller may create at most 10 listings in a rolling 24-hour period.';
  end if;

  insert into public.listing_creation_events (owner_id) values (new.owner_id);

  return new;
end;
$$;

revoke all on function public.enforce_listing_creation_rate_limit() from public, anon, authenticated;

drop trigger if exists listings_creation_rate_limit on public.listings;

create trigger listings_creation_rate_limit
before insert on public.listings
for each row
execute function public.enforce_listing_creation_rate_limit();

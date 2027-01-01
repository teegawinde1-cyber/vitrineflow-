-- Limit each seller to 10 newly created listings in any rolling 24-hour window.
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

  select count(*)::integer
    into recent_count
    from public.listings
   where owner_id = new.owner_id
     and created_at >= now() - interval '24 hours';

  if recent_count >= 10 then
    raise exception 'LISTING_RATE_LIMIT_EXCEEDED'
      using errcode = 'P0001',
            hint = 'A seller may create at most 10 listings in a rolling 24-hour period.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_listing_creation_rate_limit() from public, anon, authenticated;

drop trigger if exists listings_creation_rate_limit on public.listings;

create trigger listings_creation_rate_limit
before insert on public.listings
for each row
execute function public.enforce_listing_creation_rate_limit();

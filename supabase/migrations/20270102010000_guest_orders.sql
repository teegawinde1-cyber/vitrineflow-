-- Support guest orders without exposing public table writes.
alter table public.orders
  alter column buyer_id drop not null,
  add column if not exists buyer_name text,
  add column if not exists buyer_phone text,
  add column if not exists guest_cancel_token_hash text;

alter table public.orders
  drop constraint if exists orders_check,
  add constraint orders_buyer_identity_check check (
    (buyer_id is not null
      and buyer_id <> seller_id
      and buyer_name is null
      and buyer_phone is null
      and guest_cancel_token_hash is null)
    or
    (buyer_id is null
      and buyer_name is not null
      and length(btrim(buyer_name)) between 2 and 120
      and buyer_phone is not null
      and buyer_phone ~ '^\\+[1-9][0-9]{7,14}$'
      and guest_cancel_token_hash is not null
      and guest_cancel_token_hash ~ '^[a-f0-9]{64}$')
  );

create unique index if not exists orders_guest_one_pending_per_listing_phone
  on public.orders (listing_id, buyer_phone)
  where buyer_id is null and status = 'pending';

-- Rate-limit guest order creation by a server-side hash of the caller IP.
create table if not exists public.guest_order_rate_limit_events (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  constraint guest_order_rate_limit_events_hash_check
    check (ip_hash ~ '^[a-f0-9]{64}$')
);

create index if not exists guest_order_rate_limit_events_ip_created_idx
  on public.guest_order_rate_limit_events (ip_hash, created_at desc);

alter table public.guest_order_rate_limit_events enable row level security;
revoke all on table public.guest_order_rate_limit_events from anon, authenticated;
grant all on table public.guest_order_rate_limit_events to service_role;

create or replace function public.consume_guest_order_rate_limit(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recent_count integer;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));

  delete from public.guest_order_rate_limit_events
  where ip_hash = p_ip_hash
    and created_at < now() - interval '24 hours';

  select count(*) into recent_count
  from public.guest_order_rate_limit_events
  where ip_hash = p_ip_hash
    and created_at >= now() - interval '15 minutes';

  if recent_count >= 5 then
    return false;
  end if;

  insert into public.guest_order_rate_limit_events (ip_hash) values (p_ip_hash);
  return true;
end;
$$;

revoke all on function public.consume_guest_order_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_guest_order_rate_limit(text) to service_role;

comment on column public.orders.buyer_phone is
  'Private buyer WhatsApp number for guest orders; visible only to the order seller through RLS.';
comment on column public.orders.guest_cancel_token_hash is
  'SHA-256 hash of the one-time guest cancellation token; raw token is never stored.';

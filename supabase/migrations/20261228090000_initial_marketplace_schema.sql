-- Same migration applied to Supabase project hgarovkoetesjxylgqoj.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 120),
  phone text check (phone is null or char_length(phone) <= 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 160),
  description text not null default '' check (char_length(description) <= 10000),
  price_xof bigint not null check (price_xof >= 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists listings_public_feed_idx on public.listings (created_at desc) where status = 'published';
create index if not exists listings_owner_idx on public.listings (owner_id, created_at desc);
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete restrict,
  buyer_id uuid not null references auth.users(id) on delete restrict,
  seller_id uuid not null references auth.users(id) on delete restrict,
  amount_xof bigint not null check (amount_xof > 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'pending' check (status in ('pending','paid','cancelled','refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (buyer_id <> seller_id)
);
create index if not exists orders_buyer_idx on public.orders (buyer_id, created_at desc);
create index if not exists orders_seller_idx on public.orders (seller_id, created_at desc);
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null check (provider in ('orange_money')),
  provider_reference text unique,
  amount_xof bigint not null check (amount_xof > 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'pending' check (status in ('pending','succeeded','failed','expired','refunded')),
  provider_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_transactions_order_idx on public.payment_transactions (order_id, created_at desc);
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.orders enable row level security;
alter table public.payment_transactions enable row level security;
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
drop policy if exists "listings_read_published_or_owner" on public.listings;
create policy "listings_read_published_or_owner" on public.listings for select to anon, authenticated using (status = 'published' or (select auth.uid()) = owner_id);
drop policy if exists "listings_insert_own_draft" on public.listings;
create policy "listings_insert_own_draft" on public.listings for insert to authenticated with check ((select auth.uid()) = owner_id and status = 'draft');
drop policy if exists "listings_update_own_draft" on public.listings;
create policy "listings_update_own_draft" on public.listings for update to authenticated using ((select auth.uid()) = owner_id and status = 'draft') with check ((select auth.uid()) = owner_id and status = 'draft');
drop policy if exists "listings_delete_own_draft" on public.listings;
create policy "listings_delete_own_draft" on public.listings for delete to authenticated using ((select auth.uid()) = owner_id and status = 'draft');
drop policy if exists "orders_read_participants" on public.orders;
create policy "orders_read_participants" on public.orders for select to authenticated using ((select auth.uid()) = buyer_id or (select auth.uid()) = seller_id);
drop policy if exists "payments_read_order_participants" on public.payment_transactions;
create policy "payments_read_order_participants" on public.payment_transactions for select to authenticated using (exists (select 1 from public.orders o where o.id = payment_transactions.order_id and ((select auth.uid()) = o.buyer_id or (select auth.uid()) = o.seller_id)));
revoke all on public.profiles, public.listings, public.orders, public.payment_transactions from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.listings to authenticated;
grant select on public.listings to anon;
grant select on public.orders, public.payment_transactions to authenticated;
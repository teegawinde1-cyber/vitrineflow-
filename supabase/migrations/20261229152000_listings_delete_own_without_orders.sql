drop policy if exists listings_delete_own_draft on public.listings;

create policy listings_delete_own_without_orders
on public.listings
for delete
to authenticated
using (
  (select auth.uid()) = owner_id
  and not exists (
    select 1
    from public.orders o
    where o.listing_id = listings.id
  )
);

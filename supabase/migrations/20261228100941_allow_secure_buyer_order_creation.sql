-- Allow a buyer to create a pending order for a currently published listing.
-- The database verifies the seller and amount against the listing; clients cannot set payment status.
grant insert on public.orders to authenticated;

create policy orders_insert_buyer_for_published_listing
on public.orders
for insert
to authenticated
with check (
  buyer_id = (select auth.uid())
  and buyer_id <> seller_id
  and status = 'pending'
  and currency = 'XOF'
  and exists (
    select 1
    from public.listings l
    where l.id = listing_id
      and l.status = 'published'
      and l.owner_id = seller_id
      and l.price_xof = amount_xof
  )
);

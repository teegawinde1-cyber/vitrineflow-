-- Keep the seller's WhatsApp number visible while an accepted order is paid.
drop policy if exists profiles_buyer_read_accepted_seller on public.profiles;
create policy profiles_buyer_read_accepted_seller
on public.profiles for select to authenticated
using (
  exists (
    select 1 from public.orders o
    where o.seller_id = profiles.id
      and o.buyer_id = (select auth.uid())
      and o.status in ('accepted', 'paid')
  )
);

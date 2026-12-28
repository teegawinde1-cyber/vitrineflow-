-- Let sellers review their own orders and cancel only pending orders.
-- Payment confirmation remains exclusively server/provider controlled.
grant update (status, updated_at) on public.orders to authenticated;

create policy orders_seller_cancel_pending
on public.orders
for update
to authenticated
using (
  seller_id = (select auth.uid())
  and status = 'pending'
)
with check (
  seller_id = (select auth.uid())
  and status = 'cancelled'
);

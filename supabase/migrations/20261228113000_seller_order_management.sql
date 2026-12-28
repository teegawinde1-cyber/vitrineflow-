-- Let sellers review their own orders and cancel only pending orders.
-- Revoke any table-level update grant before granting the two permitted columns.
-- Payment confirmation remains exclusively server/provider controlled.
revoke update on table public.orders from authenticated;
grant update (status, updated_at) on table public.orders to authenticated;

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

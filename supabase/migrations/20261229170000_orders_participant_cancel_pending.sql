-- Allow either participant to cancel an order while it is still pending.
-- Only status and updated_at may be changed by authenticated clients.
revoke update on table public.orders from authenticated;
grant update (status, updated_at) on public.orders to authenticated;

drop policy if exists orders_participant_cancel_pending on public.orders;
create policy orders_participant_cancel_pending
on public.orders
for update
to authenticated
using (
  (select auth.uid()) in (buyer_id, seller_id)
  and status = 'pending'
)
with check (
  (select auth.uid()) in (buyer_id, seller_id)
  and status = 'cancelled'
);

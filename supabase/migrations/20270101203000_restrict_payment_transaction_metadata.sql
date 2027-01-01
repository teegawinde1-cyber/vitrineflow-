-- Keep raw payment-provider metadata private to trusted server code.
-- The frontend currently has no payment_transactions feature or queries.
-- Participants may read only safe transaction summary fields under existing RLS.

revoke all privileges on table public.payment_transactions from anon, authenticated;

grant select (
  id,
  order_id,
  provider,
  amount_xof,
  currency,
  status,
  created_at,
  updated_at
) on public.payment_transactions to authenticated;

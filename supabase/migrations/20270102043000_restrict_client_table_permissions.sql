-- Tighten client privileges while preserving the operations used by VitrineFlow.
-- RLS policies remain the row-level authorization boundary.

-- Authenticated buyers and sellers may update only order status/timestamp.
-- Existing RLS policies restrict the allowed transition and participant:
-- buyer: pending -> cancelled; seller: pending -> accepted.
revoke update on table public.orders from anon, authenticated;
grant update (status, updated_at) on table public.orders to authenticated;

-- Listing media metadata is written by trusted Edge Functions (service_role).
-- Clients may read visible media and sellers may delete their own media rows.
revoke all privileges on table public.listing_images from public, anon, authenticated;
grant select on table public.listing_images to anon, authenticated;
grant delete on table public.listing_images to authenticated;

revoke all privileges on table public.listing_videos from public, anon, authenticated;
grant select on table public.listing_videos to anon, authenticated;
grant delete on table public.listing_videos to authenticated;

-- Public seller names are maintained by a private SECURITY DEFINER trigger.
-- Browser clients need read-only access to the public display name.
revoke all privileges on table public.seller_public_profiles from public, anon, authenticated;
grant select on table public.seller_public_profiles to anon, authenticated;

-- Explicitly ensure anonymous clients cannot update orders.
revoke all privileges on table public.orders from anon;

-- Restore the narrowly scoped order status update permission and remove
-- unnecessary table privileges from public-facing media and order tables.
-- This migration is staged in Git only and must be reviewed before production use.

-- Orders: authenticated users may read/create orders and update only the
-- status/timestamp columns. Existing RLS policies decide which transition
-- (buyer cancellation or seller acceptance) each participant may perform.
revoke all privileges on table public.orders from anon, authenticated;
grant select, insert on table public.orders to authenticated;
grant update (status, updated_at) on table public.orders to authenticated;

-- Listing images: public visitors may read rows covered by the SELECT RLS
-- policy; signed-in owners may additionally insert and delete their own rows.
revoke all privileges on table public.listing_images from anon, authenticated;
grant select on table public.listing_images to anon;
grant select, insert, delete on table public.listing_images to authenticated;

-- Listing videos: public visitors may read published video rows; owners may
-- read/delete their own rows. New video rows are inserted only by the
-- server-side validator using its service role key.
revoke all privileges on table public.listing_videos from anon, authenticated;
grant select on table public.listing_videos to anon;
grant select, delete on table public.listing_videos to authenticated;

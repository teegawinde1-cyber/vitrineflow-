-- Add indexes for frequently joined foreign keys.
create index if not exists listing_images_owner_id_idx
  on public.listing_images (owner_id);

create index if not exists orders_listing_id_idx
  on public.orders (listing_id);

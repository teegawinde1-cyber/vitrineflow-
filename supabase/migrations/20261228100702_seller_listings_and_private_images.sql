
-- Seller listing management and private image storage.
drop policy if exists listings_update_own_draft on public.listings;
create policy listings_update_own
on public.listings
for update
to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

create table if not exists public.listing_images (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null unique,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  constraint listing_images_path_owner_check
    check (split_part(storage_path, '/', 1) = owner_id::text)
);

create index if not exists listing_images_listing_position_idx
  on public.listing_images (listing_id, position, created_at);

alter table public.listing_images enable row level security;
grant select on public.listing_images to anon;
grant select, insert, delete on public.listing_images to authenticated;

create policy listing_images_read_published_or_owner
on public.listing_images for select to anon, authenticated
using (exists (
  select 1 from public.listings l
  where l.id = listing_images.listing_id
    and (l.status = 'published' or l.owner_id = (select auth.uid()))
));

create policy listing_images_insert_own
on public.listing_images for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (select 1 from public.listings l
    where l.id = listing_images.listing_id
      and l.owner_id = (select auth.uid()))
);

create policy listing_images_delete_own
on public.listing_images for delete to authenticated
using (
  owner_id = (select auth.uid())
  and exists (select 1 from public.listings l
    where l.id = listing_images.listing_id
      and l.owner_id = (select auth.uid()))
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy listing_images_storage_upload_own_folder
on storage.objects for insert to authenticated
with check (bucket_id = 'listing-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy listing_images_storage_read_published_or_owner
on storage.objects for select to anon, authenticated
using (bucket_id = 'listing-images' and (
  (storage.foldername(name))[1] = (select auth.uid())::text
  or exists (
    select 1 from public.listing_images li
    join public.listings l on l.id = li.listing_id
    where li.storage_path = storage.objects.name and l.status = 'published'
  )
));

create policy listing_images_storage_delete_own_folder
on storage.objects for delete to authenticated
using (bucket_id = 'listing-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text);

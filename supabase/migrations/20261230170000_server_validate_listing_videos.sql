-- Route video uploads through a private quarantine bucket and a server validator.
-- This migration is intentionally staged in Git only; do not apply it to production
-- until the Edge Function is deployed and the complete flow has been tested.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'listing-video-quarantine',
  'listing-video-quarantine',
  false,
  26214400,
  array['video/mp4', 'video/webm']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- The browser may upload only into quarantine. The final bucket is written
-- by the authenticated Edge Function using its server-side service key.
drop policy if exists listing_videos_storage_upload_own_listing on storage.objects;

create policy listing_video_quarantine_upload_own_listing
on storage.objects for insert to authenticated
with check (
  bucket_id = 'listing-video-quarantine'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] is not null
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
  and name ~* ('^' || (select auth.uid())::text || '/' || (storage.foldername(name))[2] || '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](mp4|webm)
on storage.objects for delete to authenticated
using (
  bucket_id = 'listing-video-quarantine'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] is not null
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
  and name ~* ('^' || (select auth.uid())::text || '/' || (storage.foldername(name))[2] || '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](mp4|webm) from inserting unverified duration values into the final table.
drop policy if exists listing_videos_insert_own on public.listing_videos;
revoke insert on public.listing_videos from authenticated;
)
);

create policy listing_video_quarantine_delete_own_listing
on storage.objects for delete to authenticated
using (
  bucket_id = 'listing-video-quarantine'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] is not null
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
);

-- Prevent clients from inserting unverified duration values into the final table.
drop policy if exists listing_videos_insert_own on public.listing_videos;
revoke insert on public.listing_videos from authenticated;
)
);

-- Prevent clients from inserting unverified duration values into the final table.
drop policy if exists listing_videos_insert_own on public.listing_videos;
revoke insert on public.listing_videos from authenticated;
)
);

create policy listing_video_quarantine_delete_own_listing
on storage.objects for delete to authenticated
using (
  bucket_id = 'listing-video-quarantine'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] is not null
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
);

-- Prevent clients from inserting unverified duration values into the final table.
drop policy if exists listing_videos_insert_own on public.listing_videos;
revoke insert on public.listing_videos from authenticated;

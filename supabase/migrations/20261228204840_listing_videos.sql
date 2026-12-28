-- One optional short video per listing.
-- The browser checks duration; server-side media probing is still needed
-- for tamper-proof duration enforcement.

create table public.listing_videos (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null unique references public.listings(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null unique,
  duration_seconds numeric(6,2) not null
    check (duration_seconds > 0 and duration_seconds <= 30),
  created_at timestamptz not null default now(),
  constraint listing_videos_path_owner_check
    check (split_part(storage_path, '/', 1) = owner_id::text)
);

create index listing_videos_listing_idx
  on public.listing_videos (listing_id);

alter table public.listing_videos enable row level security;

grant select on public.listing_videos to anon, authenticated;
grant insert, delete on public.listing_videos to authenticated;

create policy listing_videos_read_published_or_owner
on public.listing_videos for select to anon, authenticated
using (
  exists (
    select 1 from public.listings l
    where l.id = listing_videos.listing_id
      and (l.status = 'published' or l.owner_id = (select auth.uid()))
  )
);

create policy listing_videos_insert_own
on public.listing_videos for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.listings l
    where l.id = listing_videos.listing_id
      and l.owner_id = (select auth.uid())
  )
);

create policy listing_videos_delete_own
on public.listing_videos for delete to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.listings l
    where l.id = listing_videos.listing_id
      and l.owner_id = (select auth.uid())
  )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'listing-videos',
  'listing-videos',
  false,
  26214400,
  array['video/mp4', 'video/webm']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy listing_videos_storage_upload_own_listing
on storage.objects for insert to authenticated
with check (
  bucket_id = 'listing-videos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] is not null
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
);

create policy listing_videos_storage_read_published_or_owner
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'listing-videos'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1
      from public.listing_videos lv
      join public.listings l on l.id = lv.listing_id
      where lv.storage_path = storage.objects.name
        and l.status = 'published'
    )
  )
);

create policy listing_videos_storage_delete_own_listing
on storage.objects for delete to authenticated
using (
  bucket_id = 'listing-videos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] is not null
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
);

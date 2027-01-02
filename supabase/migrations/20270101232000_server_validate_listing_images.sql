-- Route image uploads through server-side decoding before publication.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-image-quarantine', 'listing-image-quarantine', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists listing_images_storage_upload_own_listing on storage.objects;
drop policy if exists listing_images_storage_upload_own_folder on storage.objects;
drop policy if exists listing_images_insert_own on public.listing_images;

create policy listing_image_quarantine_upload_own_listing
on storage.objects for insert to authenticated
with check (
  bucket_id = 'listing-image-quarantine'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 2
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
  and (storage.filename(name)) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)$'
);

create policy listing_image_quarantine_delete_own_listing
on storage.objects for delete to authenticated
using (
  bucket_id = 'listing-image-quarantine'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 2
  and exists (
    select 1 from public.listings l
    where l.id::text = (storage.foldername(name))[2]
      and l.owner_id = (select auth.uid())
  )
);

revoke insert on table public.listing_images from authenticated;


-- Enforce the six-image cap even when several validation requests run concurrently.
create or replace function public.enforce_listing_image_count()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  image_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.listing_id::text, 1));

  select count(*)::integer
    into image_count
    from public.listing_images
   where listing_id = new.listing_id;

  if image_count >= 6 then
    raise exception 'LISTING_IMAGE_LIMIT_EXCEEDED'
      using errcode = 'P0001',
            hint = 'A listing may contain at most 6 images.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_listing_image_count() from public, anon, authenticated;

drop trigger if exists listing_images_count_limit on public.listing_images;

create trigger listing_images_count_limit
before insert on public.listing_images
for each row
execute function public.enforce_listing_image_count();

-- Add an index for the listing_videos.owner_id foreign key.
-- This helps owner-scoped lookups and avoids sequential scans as the table grows.
CREATE INDEX IF NOT EXISTS listing_videos_owner_id_idx
  ON public.listing_videos (owner_id);

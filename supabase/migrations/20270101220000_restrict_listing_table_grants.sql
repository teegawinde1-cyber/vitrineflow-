-- Restrict listing table privileges to the columns used by the application.
-- Row-level security remains responsible for deciding which rows a user can access.

revoke all privileges on table public.listings from anon, authenticated;

grant select on table public.listings to anon, authenticated;

grant insert (owner_id, title, description, price_xof, currency, status)
on table public.listings to authenticated;

grant update (title, description, price_xof, status, updated_at)
on table public.listings to authenticated;

grant delete on table public.listings to authenticated;

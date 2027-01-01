-- Limit profile privileges to the fields used by the application.
-- Profile creation is handled by the trusted auth trigger, not by browser clients.

revoke all privileges on table public.profiles from anon, authenticated;

grant select (id, phone)
on table public.profiles to authenticated;

grant update (display_name, phone, updated_at)
on table public.profiles to authenticated;

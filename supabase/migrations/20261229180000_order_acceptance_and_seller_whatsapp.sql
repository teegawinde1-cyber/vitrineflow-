-- Order acceptance and controlled seller WhatsApp disclosure.
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status = any (array['pending','accepted','paid','cancelled','refunded']::text[]));

revoke update on table public.orders from authenticated;
grant update (status, updated_at) on public.orders to authenticated;

drop policy if exists orders_participant_cancel_pending on public.orders;
drop policy if exists orders_buyer_cancel_pending on public.orders;
create policy orders_buyer_cancel_pending
on public.orders for update to authenticated
using ((select auth.uid()) = buyer_id and status = 'pending')
with check ((select auth.uid()) = buyer_id and status = 'cancelled');

drop policy if exists orders_seller_accept_pending on public.orders;
create policy orders_seller_accept_pending
on public.orders for update to authenticated
using ((select auth.uid()) = seller_id and status = 'pending')
with check ((select auth.uid()) = seller_id and status = 'accepted');

drop policy if exists profiles_buyer_read_accepted_seller on public.profiles;
create policy profiles_buyer_read_accepted_seller
on public.profiles for select to authenticated
using (
  exists (
    select 1 from public.orders o
    where o.seller_id = profiles.id
      and o.buyer_id = (select auth.uid())
      and o.status = 'accepted'
  )
);

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 120),
    nullif(left(coalesce(new.raw_user_meta_data ->> 'phone', ''), 24), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

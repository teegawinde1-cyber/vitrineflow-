alter table public.profiles
  add column if not exists business_name text,
  add column if not exists navigation_display text not null default 'personal';

alter table public.profiles
  drop constraint if exists profiles_business_name_length_check,
  add constraint profiles_business_name_length_check
    check (business_name is null or char_length(business_name) <= 120),
  drop constraint if exists profiles_navigation_display_check,
  add constraint profiles_navigation_display_check
    check (navigation_display in ('personal', 'business', 'both'));

comment on column public.profiles.business_name is 'Optional public-facing shop or business name chosen by the account owner.';
comment on column public.profiles.navigation_display is 'Controls whether the account navigation shows the personal name, business name, or both.';

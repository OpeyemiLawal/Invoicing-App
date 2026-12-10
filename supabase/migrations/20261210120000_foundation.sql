-- =============================================================================
-- Milestone 1: Foundation
-- Tables: business_settings, profiles
-- Every business table is scoped by business_id. A user's business is found
-- through their profile (public.current_business_id()).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- business_settings: one row per business. Its id IS the business id.
-- -----------------------------------------------------------------------------
create table public.business_settings (
  id              uuid primary key default gen_random_uuid(),
  business_name   text not null,
  phone           text,
  email           text,
  address         text,
  logo_path       text,
  invoice_footer  text,
  receipt_footer  text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint business_settings_name_length
    check (char_length(btrim(business_name)) between 1 and 120),
  constraint business_settings_phone_length
    check (phone is null or char_length(phone) <= 30),
  constraint business_settings_email_format
    check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  constraint business_settings_address_length
    check (address is null or char_length(address) <= 500),
  constraint business_settings_invoice_footer_length
    check (invoice_footer is null or char_length(invoice_footer) <= 1000),
  constraint business_settings_receipt_footer_length
    check (receipt_footer is null or char_length(receipt_footer) <= 1000),
  -- A logo must live inside this business's own storage folder.
  constraint business_settings_logo_path_scoped
    check (logo_path is null or logo_path like (id::text || '/%'))
);

comment on table public.business_settings is
  'Business identity and document settings. The row id is the business id used to scope all business data.';

create trigger business_settings_set_updated_at
  before update on public.business_settings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- profiles: one row per auth user, linked to a business.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  business_id  uuid references public.business_settings (id) on delete restrict,
  full_name    text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint profiles_full_name_length
    check (full_name is null or char_length(full_name) <= 120)
);

comment on table public.profiles is
  'App profile for each Supabase Auth user. business_id links the user to their business.';

create index profiles_business_id_idx on public.profiles (business_id);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Create a profile automatically for every new auth user
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill: the owner account may have been created before this migration ran.
insert into public.profiles (id)
select u.id from auth.users u
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- current_business_id(): the signed-in user's business (null if none yet).
-- SECURITY DEFINER so RLS policies can call it without recursion.
-- -----------------------------------------------------------------------------
create or replace function public.current_business_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.business_id
  from public.profiles p
  where p.id = (select auth.uid());
$$;

-- -----------------------------------------------------------------------------
-- create_business(): first-run setup. Creates the business and links the
-- caller's profile to it in one transaction. Only works once per user.
-- -----------------------------------------------------------------------------
create or replace function public.create_business(p_business_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id     uuid := (select auth.uid());
  v_existing    uuid;
  v_business_id uuid;
  v_name        text := btrim(coalesce(p_business_name, ''));
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if char_length(v_name) not between 1 and 120 then
    raise exception 'Business name must be between 1 and 120 characters' using errcode = '22023';
  end if;

  -- Lock the profile row so two simultaneous calls cannot both create a business.
  select p.business_id into v_existing
  from public.profiles p
  where p.id = v_user_id
  for update;

  if not found then
    raise exception 'Profile not found for this user' using errcode = 'P0002';
  end if;

  if v_existing is not null then
    raise exception 'A business already exists for this account' using errcode = '23505';
  end if;

  insert into public.business_settings (business_name)
  values (v_name)
  returning id into v_business_id;

  update public.profiles
  set business_id = v_business_id
  where id = v_user_id;

  return v_business_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privileges (least privilege; RLS below further restricts rows)
-- Supabase grants everything to anon/authenticated by default, so reset first.
-- -----------------------------------------------------------------------------
revoke all on table public.business_settings from anon, authenticated;
revoke all on table public.profiles from anon, authenticated;

grant select on table public.business_settings to authenticated;
grant update (business_name, phone, email, address, logo_path, invoice_footer, receipt_footer)
  on table public.business_settings to authenticated;
-- No INSERT (use create_business) and no DELETE.

grant select on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;
-- business_id cannot be changed by the user.

revoke all on function public.current_business_id() from public, anon;
grant execute on function public.current_business_id() to authenticated;

revoke all on function public.create_business(text) from public, anon;
grant execute on function public.create_business(text) to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.business_settings enable row level security;
alter table public.profiles enable row level security;

create policy "Owner can read own profile"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

create policy "Owner can update own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Members can read their business settings"
  on public.business_settings for select
  to authenticated
  using (id = (select public.current_business_id()));

create policy "Members can update their business settings"
  on public.business_settings for update
  to authenticated
  using (id = (select public.current_business_id()))
  with check (id = (select public.current_business_id()));

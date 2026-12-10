-- =============================================================================
-- Milestone 2: Customers, measurements and orders
--
-- Builds on Milestone 1:
--   * business_settings.id is the business id
--   * public.current_business_id() returns the signed-in user's business
--   * public.set_updated_at() keeps updated_at current
--
-- Integrity rules enforced here (not only in the app):
--   * Every row carries business_id; RLS limits access to your own business.
--   * Composite foreign keys (business_id, id) make cross-business links impossible.
--   * An order's measurement profile must belong to the order's customer.
--   * Measurement profiles and values are immutable history (no UPDATE/DELETE).
--   * Values store a snapshot of the field name and unit, so renaming or hiding
--     a field never changes history.
--   * Order numbers are generated atomically in the database (ORD-YYYY-NNNN),
--     unique per business, and restart each calendar year (Africa/Lagos).
--   * create_order() is idempotent per client_request_id (no double orders).
--   * Money is numeric; line totals and order totals are computed by Postgres.
--   * Order and delivery dates are DATE values (no time zone shifts).
--   * Multi-row writes (measurement sets, orders + items, status changes) go
--     through SECURITY DEFINER functions that re-check the caller's business.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Today's date in the business time zone (README: Africa/Lagos).
create or replace function public.lagos_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Africa/Lagos')::date;
$$;

-- Requires a signed-in user with a business; returns the business id.
create or replace function public.require_business_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.current_business_id();
begin
  if v_business_id is null then
    raise exception 'No business found for this account' using errcode = '42501';
  end if;
  return v_business_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- customers
-- -----------------------------------------------------------------------------
create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null default public.current_business_id()
                references public.business_settings (id) on delete restrict,
  full_name     text not null,
  gender        text not null,
  phone         text,
  -- digits only, for duplicate detection and search ("0801 234-5678" -> "08012345678")
  phone_digits  text generated always as (regexp_replace(phone, '\D', '', 'g')) stored,
  email         text,
  address       text,
  notes         text,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint customers_business_id_id_key unique (business_id, id),
  constraint customers_full_name_length
    check (char_length(btrim(full_name)) between 1 and 120),
  constraint customers_gender check (gender in ('male', 'female')),
  constraint customers_phone_format
    check (phone is null or (char_length(phone) <= 30 and phone ~ '^[+(0-9][0-9 ()-]{5,29}$')),
  constraint customers_email_format
    check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  constraint customers_address_length check (address is null or char_length(address) <= 500),
  constraint customers_notes_length check (notes is null or char_length(notes) <= 2000)
);

comment on table public.customers is
  'Customers of the business. Never deleted: archived_at hides them from active lists and is reversible. Phone is optional; gender is required (male/female).';

create index customers_business_name_idx on public.customers (business_id, lower(full_name));
create index customers_business_phone_idx on public.customers (business_id, phone_digits);
create index customers_business_archived_idx on public.customers (business_id, archived_at);

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- measurement_templates: the measurement fields (defaults + custom)
-- -----------------------------------------------------------------------------
create table public.measurement_templates (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null default public.current_business_id()
               references public.business_settings (id) on delete restrict,
  name         text not null,
  unit         text not null default 'cm',
  sort_order   integer not null default 1000,
  is_default   boolean not null default false,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint measurement_templates_business_id_id_key unique (business_id, id),
  constraint measurement_templates_name_length check (char_length(btrim(name)) between 1 and 60),
  constraint measurement_templates_unit check (unit = 'cm'),
  constraint measurement_templates_sort_order check (sort_order between 0 and 100000)
);

comment on table public.measurement_templates is
  'Measurement field definitions. Hidden fields are archived, never deleted. Renaming does not touch history (values keep a snapshot).';

-- Active field names are unique per business (case-insensitive).
create unique index measurement_templates_active_name_key
  on public.measurement_templates (business_id, lower(btrim(name)))
  where archived_at is null;

create trigger measurement_templates_set_updated_at
  before update on public.measurement_templates
  for each row execute function public.set_updated_at();

-- Default fields for a business (README 4.4).
create or replace function public.seed_default_measurement_templates(p_business_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.measurement_templates (business_id, name, unit, sort_order, is_default)
  select p_business_id, d.name, 'cm', d.sort_order, true
  from (values
    ('Chest', 10), ('Waist', 20), ('Shoulder', 30), ('Sleeve length', 40),
    ('Armhole', 50), ('Shirt length', 60), ('Neck', 70), ('Hip', 80),
    ('Thigh', 90), ('Trouser length', 100), ('Knee', 110), ('Ankle', 120)
  ) as d(name, sort_order)
  where not exists (
    select 1 from public.measurement_templates t
    where t.business_id = p_business_id and t.is_default
  );
$$;

create or replace function public.handle_new_business()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_default_measurement_templates(new.id);
  return new;
end;
$$;

create trigger on_business_created_seed_measurements
  after insert on public.business_settings
  for each row execute function public.handle_new_business();

-- Backfill: businesses created in Milestone 1.
select public.seed_default_measurement_templates(b.id) from public.business_settings b;

-- -----------------------------------------------------------------------------
-- measurement_profiles: dated, immutable measurement sets
-- -----------------------------------------------------------------------------
create table public.measurement_profiles (
  id                   uuid primary key default gen_random_uuid(),
  business_id          uuid not null
                       references public.business_settings (id) on delete restrict,
  customer_id          uuid not null,
  measured_on          date not null,
  unit                 text not null default 'cm',
  notes                text,
  -- the earlier set this one was started from, if any (for "update measurements")
  based_on_profile_id  uuid,
  created_at           timestamptz not null default now(),

  constraint measurement_profiles_business_id_id_key unique (business_id, id),
  -- lets orders require "profile belongs to this customer"
  constraint measurement_profiles_business_customer_id_key unique (business_id, customer_id, id),
  constraint measurement_profiles_customer_fk
    foreign key (business_id, customer_id)
    references public.customers (business_id, id) on delete restrict,
  constraint measurement_profiles_based_on_fk
    foreign key (business_id, customer_id, based_on_profile_id)
    references public.measurement_profiles (business_id, customer_id, id) on delete restrict,
  constraint measurement_profiles_unit check (unit = 'cm'),
  constraint measurement_profiles_notes_length check (notes is null or char_length(notes) <= 1000),
  constraint measurement_profiles_measured_on_range check (measured_on >= date '2000-01-01')
);

comment on table public.measurement_profiles is
  'Immutable dated measurement sets. A change is recorded as a new profile; earlier profiles are kept forever.';

create index measurement_profiles_customer_idx
  on public.measurement_profiles (business_id, customer_id, measured_on desc, created_at desc);

-- -----------------------------------------------------------------------------
-- measurement_values: one value per field, with a snapshot of the field name/unit
-- -----------------------------------------------------------------------------
create table public.measurement_values (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.business_settings (id) on delete restrict,
  profile_id   uuid not null,
  template_id  uuid not null,
  field_name   text not null,     -- snapshot at the time of measuring
  unit         text not null,     -- snapshot at the time of measuring
  sort_order   integer not null,  -- snapshot, for display order
  -- unconstrained numeric + CHECK: a value with 2+ decimals is rejected, never rounded
  value        numeric not null,

  constraint measurement_values_profile_fk
    foreign key (business_id, profile_id)
    references public.measurement_profiles (business_id, id) on delete restrict,
  constraint measurement_values_template_fk
    foreign key (business_id, template_id)
    references public.measurement_templates (business_id, id) on delete restrict,
  constraint measurement_values_one_per_field unique (profile_id, template_id),
  constraint measurement_values_value_range check (value > 0 and value < 1000),
  constraint measurement_values_value_scale check (value = round(value, 1)),
  constraint measurement_values_unit check (unit = 'cm')
);

comment on table public.measurement_values is
  'Immutable measurement values. field_name and unit are snapshots and never change when a field is renamed or hidden.';

create index measurement_values_profile_idx on public.measurement_values (profile_id);

-- History is append-only: block UPDATE and DELETE for everyone, including admins.
create or replace function public.prevent_history_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Measurement history cannot be changed or deleted. Record a new measurement set instead.'
    using errcode = '42501';
end;
$$;

create trigger measurement_profiles_immutable
  before update or delete on public.measurement_profiles
  for each row execute function public.prevent_history_change();

create trigger measurement_values_immutable
  before update or delete on public.measurement_values
  for each row execute function public.prevent_history_change();

-- Row triggers don't fire on TRUNCATE, so guard that too (admins, service role).
create trigger measurement_profiles_no_truncate
  before truncate on public.measurement_profiles
  for each statement execute function public.prevent_history_change();

create trigger measurement_values_no_truncate
  before truncate on public.measurement_values
  for each statement execute function public.prevent_history_change();

-- -----------------------------------------------------------------------------
-- Document numbering (atomic, per business, per kind, per year)
-- -----------------------------------------------------------------------------
create table public.document_counters (
  business_id  uuid not null references public.business_settings (id) on delete restrict,
  kind         text not null,
  year         integer not null,
  last_value   integer not null,
  primary key (business_id, kind, year),
  constraint document_counters_kind check (kind in ('order')),
  constraint document_counters_last_value check (last_value > 0)
);

comment on table public.document_counters is
  'Last issued sequence number per business, document kind and year. Only changed by next_document_number().';

-- Returns the next sequence number. The upsert takes a row lock, so concurrent
-- callers queue up and can never receive the same number.
create or replace function public.next_document_number(p_business_id uuid, p_kind text, p_year integer)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.document_counters as c (business_id, kind, year, last_value)
  values (p_business_id, p_kind, p_year, 1)
  on conflict (business_id, kind, year)
  do update set last_value = c.last_value + 1
  returning c.last_value;
$$;

-- ORD-2026-0001. Pads to 4 digits but never truncates (lpad alone would turn
-- 10000 into "1000"), so numbers stay unique past 9,999 orders in a year.
create or replace function public.format_order_number(p_year integer, p_seq integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'ORD-' || p_year::text || '-' || lpad(p_seq::text, greatest(4, length(p_seq::text)), '0');
$$;

-- -----------------------------------------------------------------------------
-- orders and order_items
-- -----------------------------------------------------------------------------
create type public.order_status as enum ('pending', 'in_progress', 'completed', 'delivered', 'cancelled');

create table public.orders (
  id                      uuid primary key default gen_random_uuid(),
  business_id             uuid not null references public.business_settings (id) on delete restrict,
  order_number            text not null,
  order_year              integer not null,
  order_seq               integer not null,
  customer_id             uuid not null,
  measurement_profile_id  uuid,
  order_date              date not null,
  expected_delivery_date  date,
  status                  public.order_status not null default 'pending',
  notes                   text,
  -- set by the app per form submission; a repeated submit returns the same order
  client_request_id       uuid,
  status_changed_at       timestamptz not null default now(),
  completed_at            timestamptz,
  delivered_at            timestamptz,
  cancelled_at            timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint orders_business_id_id_key unique (business_id, id),
  constraint orders_number_key unique (business_id, order_number),
  constraint orders_year_seq_key unique (business_id, order_year, order_seq),
  constraint orders_client_request_key unique (business_id, client_request_id),
  constraint orders_customer_fk
    foreign key (business_id, customer_id)
    references public.customers (business_id, id) on delete restrict,
  -- the measurement profile must belong to this order's customer
  constraint orders_measurement_profile_fk
    foreign key (business_id, customer_id, measurement_profile_id)
    references public.measurement_profiles (business_id, customer_id, id) on delete restrict,
  constraint orders_number_format
    check (order_number = public.format_order_number(order_year, order_seq)),
  constraint orders_delivery_after_order
    check (expected_delivery_date is null or expected_delivery_date >= order_date),
  constraint orders_order_date_range check (order_date >= date '2000-01-01'),
  constraint orders_notes_length check (notes is null or char_length(notes) <= 2000)
);

comment on table public.orders is
  'Clothing orders. order_number is generated in the database and never changes. Dates are DATE values (no time zone).';
comment on column public.orders.measurement_profile_id is
  'The exact measurement set chosen for this order. Never replaced automatically by newer measurements.';

create index orders_business_status_idx on public.orders (business_id, status);
create index orders_business_delivery_idx on public.orders (business_id, expected_delivery_date);
create index orders_business_customer_idx on public.orders (business_id, customer_id, order_date desc);
create index orders_business_created_idx on public.orders (business_id, created_at desc);

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.business_settings (id) on delete restrict,
  order_id     uuid not null,
  position     integer not null,
  category     text not null,
  description  text,
  quantity     integer not null,
  -- unconstrained numeric + CHECK: a price with 3+ decimals is rejected, never rounded
  unit_price   numeric not null,
  line_total   numeric(16, 2) generated always as (quantity * unit_price) stored,
  created_at   timestamptz not null default now(),

  constraint order_items_order_fk
    foreign key (business_id, order_id)
    references public.orders (business_id, id) on delete cascade,
  constraint order_items_position_key unique (order_id, position),
  constraint order_items_category_length check (char_length(btrim(category)) between 1 and 60),
  constraint order_items_description_length check (description is null or char_length(description) <= 1000),
  constraint order_items_quantity_range check (quantity between 1 and 1000),
  constraint order_items_unit_price_range check (unit_price >= 0 and unit_price <= 1000000000),
  constraint order_items_unit_price_scale check (unit_price = round(unit_price, 2))
);

comment on table public.order_items is
  'Clothing items in an order. line_total = quantity x unit_price, computed by Postgres (numeric, exact).';

create index order_items_order_idx on public.order_items (order_id, position);

-- Orders with exact totals computed from their items. security_invoker makes
-- the caller's RLS apply, so it only ever shows your own business's orders.
create view public.orders_with_totals
with (security_invoker = true)
as
select
  o.*,
  coalesce(t.total_amount, 0::numeric)::numeric(16, 2) as total_amount,
  coalesce(t.item_count, 0)::integer                   as item_count,
  coalesce(t.total_quantity, 0)::integer               as total_quantity
from public.orders o
left join lateral (
  select sum(i.line_total) as total_amount,
         count(*)          as item_count,
         sum(i.quantity)   as total_quantity
  from public.order_items i
  where i.order_id = o.id
) t on true;

-- -----------------------------------------------------------------------------
-- Order status workflow
--   pending     -> in_progress | cancelled
--   in_progress -> completed | pending (step back) | cancelled
--   completed   -> delivered | in_progress (step back) | cancelled
--   delivered, cancelled -> final
-- -----------------------------------------------------------------------------
create or replace function public.is_valid_order_transition(
  p_from public.order_status,
  p_to public.order_status
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_from
    when 'pending'     then p_to in ('in_progress', 'cancelled')
    when 'in_progress' then p_to in ('completed', 'pending', 'cancelled')
    when 'completed'   then p_to in ('delivered', 'in_progress', 'cancelled')
    else false
  end;
$$;

-- Guards every status change (whatever path it comes from) and stamps times.
create or replace function public.orders_status_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if not public.is_valid_order_transition(old.status, new.status) then
      raise exception 'An order cannot move from % to %', old.status, new.status
        using errcode = '22023';
    end if;
    new.status_changed_at := now();
    new.completed_at := case
      when new.status = 'completed' then now()
      when new.status in ('pending', 'in_progress') then null
      else old.completed_at end;
    new.delivered_at := case when new.status = 'delivered' then now() else old.delivered_at end;
    new.cancelled_at := case when new.status = 'cancelled' then now() else old.cancelled_at end;
  end if;

  -- Identity fields never change after creation.
  if new.order_number <> old.order_number
     or new.order_year <> old.order_year
     or new.order_seq <> old.order_seq
     or new.business_id <> old.business_id
     or new.customer_id <> old.customer_id then
    raise exception 'Order number, customer and business cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger orders_status_guard
  before update on public.orders
  for each row execute function public.orders_status_guard();

-- -----------------------------------------------------------------------------
-- Write functions (SECURITY DEFINER: each one checks the caller's business)
-- -----------------------------------------------------------------------------

-- Records a new measurement set atomically.
-- p_values: [{"template_id": "<uuid>", "value": "102.5"}, ...]
create or replace function public.create_measurement_profile(
  p_customer_id uuid,
  p_measured_on date,
  p_notes text,
  p_values jsonb,
  p_based_on_profile_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_profile_id  uuid;
  v_count       integer;
  v_inserted    integer;
begin
  -- FOR SHARE: a simultaneous archive waits for us, or we see it and stop.
  perform 1 from public.customers c
  where c.id = p_customer_id and c.business_id = v_business_id and c.archived_at is null
  for share;
  if not found then
    raise exception 'Customer not found or archived' using errcode = 'P0002';
  end if;

  if p_measured_on is null or p_measured_on > public.lagos_today() then
    raise exception 'Measurement date cannot be in the future' using errcode = '22023';
  end if;

  if p_values is null or jsonb_typeof(p_values) <> 'array' or jsonb_array_length(p_values) = 0 then
    raise exception 'Enter at least one measurement' using errcode = '22023';
  end if;

  select count(*) into v_count
  from jsonb_array_elements(p_values) e;

  if v_count > 100 then
    raise exception 'Too many measurement values' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_values) e
    where coalesce(e ->> 'value', '') !~ '^[0-9]{1,3}(\.[0-9])?$'
  ) then
    raise exception 'Measurements must be numbers with at most one decimal place (e.g. 102.5)'
      using errcode = '22023';
  end if;

  if (select count(distinct e ->> 'template_id') from jsonb_array_elements(p_values) e) <> v_count then
    raise exception 'Each measurement field can only appear once' using errcode = '22023';
  end if;

  if p_based_on_profile_id is not null then
    perform 1 from public.measurement_profiles mp
    where mp.id = p_based_on_profile_id
      and mp.business_id = v_business_id
      and mp.customer_id = p_customer_id;
    if not found then
      raise exception 'The earlier measurement set belongs to a different customer' using errcode = '22023';
    end if;
  end if;

  insert into public.measurement_profiles (business_id, customer_id, measured_on, notes, based_on_profile_id)
  values (v_business_id, p_customer_id, p_measured_on,
          nullif(btrim(coalesce(p_notes, '')), ''), p_based_on_profile_id)
  returning id into v_profile_id;

  insert into public.measurement_values
    (business_id, profile_id, template_id, field_name, unit, sort_order, value)
  select v_business_id, v_profile_id, t.id, t.name, t.unit, t.sort_order, (e ->> 'value')::numeric
  from jsonb_array_elements(p_values) e
  join public.measurement_templates t
    on t.id = (e ->> 'template_id')::uuid
   and t.business_id = v_business_id
   and t.archived_at is null;

  get diagnostics v_inserted = row_count;
  if v_inserted <> v_count then
    raise exception 'One or more measurement fields are invalid or hidden' using errcode = '22023';
  end if;

  return v_profile_id;
end;
$$;

-- An order's measurement set must belong to the same customer (the composite
-- foreign key enforces this too; this gives a clear message first).
create or replace function public.assert_profile_for_customer(
  p_business_id uuid,
  p_customer_id uuid,
  p_profile_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_profile_id is null then
    return;
  end if;
  perform 1 from public.measurement_profiles mp
  where mp.id = p_profile_id
    and mp.business_id = p_business_id
    and mp.customer_id = p_customer_id;
  if not found then
    raise exception 'That measurement set does not belong to this customer' using errcode = '22023';
  end if;
end;
$$;

-- Validates and inserts order items. p_items: [{"category","description","quantity","unit_price"}]
create or replace function public.replace_order_items(
  p_business_id uuid,
  p_order_id uuid,
  p_items jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one clothing item' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'An order can have at most 50 items' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where coalesce(e ->> 'quantity', '') !~ '^[0-9]{1,4}$'
       or coalesce(e ->> 'unit_price', '') !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$'
  ) then
    raise exception 'Quantities must be whole numbers and prices can have at most 2 decimal places'
      using errcode = '22023';
  end if;

  delete from public.order_items where order_id = p_order_id and business_id = p_business_id;

  insert into public.order_items (business_id, order_id, position, category, description, quantity, unit_price)
  select p_business_id,
         p_order_id,
         e.ordinality::integer,
         btrim(e.value ->> 'category'),
         nullif(btrim(coalesce(e.value ->> 'description', '')), ''),
         (e.value ->> 'quantity')::integer,
         (e.value ->> 'unit_price')::numeric
  from jsonb_array_elements(p_items) with ordinality as e(value, ordinality);
end;
$$;

-- Creates an order and its items atomically, with a database-generated number.
-- p_client_request_id makes it idempotent: submitting the same form twice
-- (double click, network retry) returns the first order instead of a duplicate.
create or replace function public.create_order(
  p_customer_id uuid,
  p_measurement_profile_id uuid,
  p_order_date date,
  p_expected_delivery_date date,
  p_notes text,
  p_items jsonb,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_year        integer := extract(year from public.lagos_today())::integer;
  v_seq         integer;
  v_order_id    uuid;
begin
  if p_client_request_id is not null then
    select o.id into v_order_id
    from public.orders o
    where o.business_id = v_business_id and o.client_request_id = p_client_request_id;
    if found then
      return v_order_id;
    end if;
  end if;

  -- FOR SHARE: a simultaneous archive waits for us, or we see it and stop.
  perform 1 from public.customers c
  where c.id = p_customer_id and c.business_id = v_business_id and c.archived_at is null
  for share;
  if not found then
    raise exception 'Customer not found or archived' using errcode = 'P0002';
  end if;

  if p_order_date is null then
    raise exception 'Order date is required' using errcode = '22023';
  end if;

  perform public.assert_profile_for_customer(v_business_id, p_customer_id, p_measurement_profile_id);

  begin
    v_seq := public.next_document_number(v_business_id, 'order', v_year);

    insert into public.orders (
      business_id, order_number, order_year, order_seq, customer_id, measurement_profile_id,
      order_date, expected_delivery_date, notes, client_request_id
    )
    values (
      v_business_id,
      public.format_order_number(v_year, v_seq),
      v_year, v_seq, p_customer_id, p_measurement_profile_id,
      p_order_date, p_expected_delivery_date, nullif(btrim(coalesce(p_notes, '')), ''),
      p_client_request_id
    )
    returning id into v_order_id;
  exception when unique_violation then
    -- A simultaneous identical submit won the race: return its order.
    -- (The counter increment above is rolled back with this block.)
    if p_client_request_id is null then
      raise;
    end if;
    select o.id into v_order_id
    from public.orders o
    where o.business_id = v_business_id and o.client_request_id = p_client_request_id;
    if not found then
      raise;
    end if;
    return v_order_id;
  end;

  perform public.replace_order_items(v_business_id, v_order_id, p_items);
  return v_order_id;
end;
$$;

-- Updates an open order's details and items atomically.
create or replace function public.update_order(
  p_order_id uuid,
  p_measurement_profile_id uuid,
  p_order_date date,
  p_expected_delivery_date date,
  p_notes text,
  p_items jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_status      public.order_status;
  v_customer_id uuid;
begin
  -- Lock the order so concurrent edits are applied one after another.
  select o.status, o.customer_id into v_status, v_customer_id
  from public.orders o
  where o.id = p_order_id and o.business_id = v_business_id
  for update;

  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_status in ('delivered', 'cancelled') then
    raise exception 'Delivered or cancelled orders cannot be edited' using errcode = '22023';
  end if;
  if p_order_date is null then
    raise exception 'Order date is required' using errcode = '22023';
  end if;

  perform public.assert_profile_for_customer(v_business_id, v_customer_id, p_measurement_profile_id);

  update public.orders
  set measurement_profile_id = p_measurement_profile_id,
      order_date = p_order_date,
      expected_delivery_date = p_expected_delivery_date,
      notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_order_id and business_id = v_business_id;

  perform public.replace_order_items(v_business_id, p_order_id, p_items);
end;
$$;

-- Moves an order to a new status (the trigger enforces allowed moves).
create or replace function public.set_order_status(
  p_order_id uuid,
  p_status public.order_status
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
begin
  update public.orders
  set status = p_status
  where id = p_order_id and business_id = v_business_id;

  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on table public.customers, public.measurement_templates, public.measurement_profiles,
  public.measurement_values, public.document_counters, public.orders, public.order_items,
  public.orders_with_totals
  from anon, authenticated;

-- customers: direct create/edit/archive (RLS-scoped); never delete
grant select on table public.customers to authenticated;
grant insert (full_name, gender, phone, email, address, notes) on table public.customers to authenticated;
grant update (full_name, gender, phone, email, address, notes, archived_at) on table public.customers to authenticated;

-- measurement fields: add, rename, hide/unhide; never delete
grant select on table public.measurement_templates to authenticated;
grant insert (name, sort_order) on table public.measurement_templates to authenticated;
grant update (name, archived_at) on table public.measurement_templates to authenticated;

-- history and orders: read directly, write only through the functions above
grant select on table public.measurement_profiles, public.measurement_values,
  public.orders, public.order_items, public.orders_with_totals to authenticated;
-- document_counters: no direct access at all

revoke all on function
  public.lagos_today(),
  public.format_order_number(integer, integer),
  public.require_business_id(),
  public.assert_profile_for_customer(uuid, uuid, uuid),
  public.seed_default_measurement_templates(uuid),
  public.handle_new_business(),
  public.prevent_history_change(),
  public.next_document_number(uuid, text, integer),
  public.is_valid_order_transition(public.order_status, public.order_status),
  public.orders_status_guard(),
  public.replace_order_items(uuid, uuid, jsonb),
  public.create_measurement_profile(uuid, date, text, jsonb, uuid),
  public.create_order(uuid, uuid, date, date, text, jsonb, uuid),
  public.update_order(uuid, uuid, date, date, text, jsonb),
  public.set_order_status(uuid, public.order_status)
  from public, anon, authenticated;

grant execute on function
  public.lagos_today(),
  public.format_order_number(integer, integer),
  public.is_valid_order_transition(public.order_status, public.order_status),
  public.create_measurement_profile(uuid, date, text, jsonb, uuid),
  public.create_order(uuid, uuid, date, date, text, jsonb, uuid),
  public.update_order(uuid, uuid, date, date, text, jsonb),
  public.set_order_status(uuid, public.order_status)
  to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.customers enable row level security;
alter table public.measurement_templates enable row level security;
alter table public.measurement_profiles enable row level security;
alter table public.measurement_values enable row level security;
alter table public.document_counters enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "Business members can read customers"
  on public.customers for select to authenticated
  using (business_id = (select public.current_business_id()));
create policy "Business members can add customers"
  on public.customers for insert to authenticated
  with check (business_id = (select public.current_business_id()));
create policy "Business members can update customers"
  on public.customers for update to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));

create policy "Business members can read measurement fields"
  on public.measurement_templates for select to authenticated
  using (business_id = (select public.current_business_id()));
create policy "Business members can add measurement fields"
  on public.measurement_templates for insert to authenticated
  with check (business_id = (select public.current_business_id()));
create policy "Business members can update measurement fields"
  on public.measurement_templates for update to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));

create policy "Business members can read measurement profiles"
  on public.measurement_profiles for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy "Business members can read measurement values"
  on public.measurement_values for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy "Business members can read orders"
  on public.orders for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy "Business members can read order items"
  on public.order_items for select to authenticated
  using (business_id = (select public.current_business_id()));

-- document_counters: RLS on with no policies = no direct access.

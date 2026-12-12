-- =============================================================================
-- Garment-based measurements
--
-- Measurements are organised by garment (Shirt / top, Trousers, ...). Each
-- garment has styles (Long sleeve, Short sleeve; Suit, Bootcut, Baggy, ...).
-- A measurement field belongs to a garment and is either one value (Chest) or
-- "varies by style" (Sleeve length: one value for long, one for short).
-- Order items can name a style, so an order shows the exact lengths to cut.
--
-- Additive only. History stays immutable: existing measurement sets are not
-- changed; the 12 original standard fields are hidden (not deleted) because
-- the new garment layout replaces them; custom fields stay (shown as "Other").
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Garments and styles
-- -----------------------------------------------------------------------------
create table public.measurement_garments (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null default public.current_business_id()
               references public.business_settings (id) on delete restrict,
  name         text not null,
  sort_order   integer not null default 1000,
  is_default   boolean not null default false,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint measurement_garments_business_id_id_key unique (business_id, id),
  constraint measurement_garments_name_length check (char_length(btrim(name)) between 1 and 40),
  constraint measurement_garments_sort_order check (sort_order between 0 and 100000)
);

comment on table public.measurement_garments is
  'Garments that group measurement fields (Shirt / top, Trousers, ...). Hidden garments are archived, never deleted.';

create unique index measurement_garments_active_name_key
  on public.measurement_garments (business_id, lower(btrim(name)))
  where archived_at is null;

create trigger measurement_garments_set_updated_at
  before update on public.measurement_garments
  for each row execute function public.set_updated_at();

create table public.measurement_styles (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null default public.current_business_id()
               references public.business_settings (id) on delete restrict,
  garment_id   uuid not null,
  name         text not null,
  sort_order   integer not null default 1000,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint measurement_styles_business_id_id_key unique (business_id, id),
  constraint measurement_styles_garment_fk
    foreign key (business_id, garment_id)
    references public.measurement_garments (business_id, id) on delete restrict,
  constraint measurement_styles_name_length check (char_length(btrim(name)) between 1 and 40),
  constraint measurement_styles_sort_order check (sort_order between 0 and 100000)
);

comment on table public.measurement_styles is
  'Styles of a garment (Long sleeve, Bootcut, ...). Fields that vary by style get one value per style.';

create unique index measurement_styles_active_name_key
  on public.measurement_styles (garment_id, lower(btrim(name)))
  where archived_at is null;

create index measurement_styles_garment_idx on public.measurement_styles (garment_id, sort_order);

create trigger measurement_styles_set_updated_at
  before update on public.measurement_styles
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Fields belong to a garment and may vary by style
-- -----------------------------------------------------------------------------
alter table public.measurement_templates
  add column garment_id uuid,
  add column varies_by_style boolean not null default false,
  add constraint measurement_templates_garment_fk
    foreign key (business_id, garment_id)
    references public.measurement_garments (business_id, id) on delete restrict,
  add constraint measurement_templates_style_needs_garment
    check (not varies_by_style or garment_id is not null);

-- Field names are unique within a garment now ("Length" can exist for a shirt and trousers).
drop index public.measurement_templates_active_name_key;
create unique index measurement_templates_active_name_key
  on public.measurement_templates
     (business_id, coalesce(garment_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(name)))
  where archived_at is null;

-- Which garment a field belongs to and whether it varies by style are fixed
-- once created: changing them later would change the meaning of history.
create or replace function public.measurement_templates_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.garment_id is distinct from old.garment_id or new.varies_by_style <> old.varies_by_style then
    raise exception 'A field''s garment and style setting cannot be changed. Hide it and add a new field instead.'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger measurement_templates_guard
  before update on public.measurement_templates
  for each row execute function public.measurement_templates_guard();

-- -----------------------------------------------------------------------------
-- Measurement values: one per field, or one per field and style
-- (snapshots keep the names as they were when measured)
-- -----------------------------------------------------------------------------
alter table public.measurement_values
  add column garment_id   uuid,
  add column style_id     uuid,
  add column garment_name text,
  add column style_name   text,
  add column style_sort   integer,
  add constraint measurement_values_garment_fk
    foreign key (business_id, garment_id)
    references public.measurement_garments (business_id, id) on delete restrict,
  add constraint measurement_values_style_fk
    foreign key (business_id, style_id)
    references public.measurement_styles (business_id, id) on delete restrict,
  add constraint measurement_values_style_snapshot
    check ((style_id is null) = (style_name is null) and (garment_id is null) = (garment_name is null)),
  add constraint measurement_values_style_needs_garment
    check (style_id is null or garment_id is not null);

alter table public.measurement_values drop constraint measurement_values_one_per_field;
alter table public.measurement_values
  add constraint measurement_values_one_per_field unique nulls not distinct (profile_id, template_id, style_id);

-- -----------------------------------------------------------------------------
-- Order items can name a style (snapshot of names for history)
-- -----------------------------------------------------------------------------
alter table public.order_items
  add column style_id     uuid,
  add column garment_id   uuid,
  add column style_name   text,
  add column garment_name text,
  add constraint order_items_style_fk
    foreign key (business_id, style_id)
    references public.measurement_styles (business_id, id) on delete restrict,
  add constraint order_items_garment_fk
    foreign key (business_id, garment_id)
    references public.measurement_garments (business_id, id) on delete restrict,
  add constraint order_items_style_snapshot
    check (
      (style_id is null and garment_id is null and style_name is null and garment_name is null)
      or (style_id is not null and garment_id is not null and style_name is not null and garment_name is not null)
    );

-- -----------------------------------------------------------------------------
-- Default garment layout
-- -----------------------------------------------------------------------------
create or replace function public.seed_default_garments(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shirt    uuid;
  v_trousers uuid;
begin
  if exists (select 1 from public.measurement_garments g where g.business_id = p_business_id) then
    return;
  end if;

  insert into public.measurement_garments (business_id, name, sort_order, is_default)
  values (p_business_id, 'Shirt / top', 10, true) returning id into v_shirt;
  insert into public.measurement_garments (business_id, name, sort_order, is_default)
  values (p_business_id, 'Trousers', 20, true) returning id into v_trousers;

  insert into public.measurement_styles (business_id, garment_id, name, sort_order)
  values (p_business_id, v_shirt, 'Long sleeve', 10),
         (p_business_id, v_shirt, 'Short sleeve', 20),
         (p_business_id, v_shirt, '3/4 sleeve', 30),
         (p_business_id, v_trousers, 'Suit', 10),
         (p_business_id, v_trousers, 'Bootcut', 20),
         (p_business_id, v_trousers, 'Baggy', 30),
         (p_business_id, v_trousers, 'Straight', 40);

  insert into public.measurement_templates (business_id, garment_id, name, unit, sort_order, is_default, varies_by_style)
  values (p_business_id, v_shirt, 'Chest', 'cm', 10, true, false),
         (p_business_id, v_shirt, 'Shoulder', 'cm', 20, true, false),
         (p_business_id, v_shirt, 'Neck', 'cm', 30, true, false),
         (p_business_id, v_shirt, 'Top length', 'cm', 40, true, false),
         (p_business_id, v_shirt, 'Tummy', 'cm', 50, true, false),
         (p_business_id, v_shirt, 'Sleeve length', 'cm', 60, true, true),
         (p_business_id, v_shirt, 'Round sleeve', 'cm', 70, true, true),
         (p_business_id, v_trousers, 'Waist', 'cm', 110, true, false),
         (p_business_id, v_trousers, 'Hip', 'cm', 120, true, false),
         (p_business_id, v_trousers, 'Thigh', 'cm', 130, true, false),
         (p_business_id, v_trousers, 'Knee', 'cm', 140, true, false),
         (p_business_id, v_trousers, 'Crotch', 'cm', 150, true, false),
         (p_business_id, v_trousers, 'Trouser length', 'cm', 160, true, true),
         (p_business_id, v_trousers, 'Bottom', 'cm', 170, true, true);
end;
$$;

-- New businesses get the garment layout instead of the original flat fields.
create or replace function public.handle_new_business()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_default_garments(new.id);
  return new;
end;
$$;

-- Existing businesses: hide the original standard fields (history keeps them),
-- then add the garment layout. Custom fields are left as they are.
do $$
declare
  b record;
begin
  for b in
    select bs.id from public.business_settings bs
    where not exists (select 1 from public.measurement_garments g where g.business_id = bs.id)
  loop
    update public.measurement_templates
       set archived_at = now()
     where business_id = b.id and is_default and garment_id is null and archived_at is null;
    perform public.seed_default_garments(b.id);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------
-- Saving a measurement set
--   p_values: [{ "template_id": uuid, "style_id": uuid | null, "value": "102.5" }]
--   A field that varies by style needs a style of its own garment; other
--   fields must not have one. Each field/style pair appears at most once.
-- -----------------------------------------------------------------------------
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

  select count(*) into v_count from jsonb_array_elements(p_values) e;
  if v_count > 300 then
    raise exception 'Too many measurement values' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_values) e
    where coalesce(e ->> 'value', '') !~ '^[0-9]{1,3}(\.[0-9])?$'
  ) then
    raise exception 'Measurements must be numbers with at most one decimal place (e.g. 102.5)'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_values) e
    where coalesce(e ->> 'template_id', '') !~* '^[0-9a-f-]{36}$'
       or (e ->> 'style_id' is not null and e ->> 'style_id' !~* '^[0-9a-f-]{36}$')
  ) then
    raise exception 'One or more measurement fields are invalid or hidden' using errcode = '22023';
  end if;

  if (select count(distinct (e ->> 'template_id', coalesce(e ->> 'style_id', '')))
        from jsonb_array_elements(p_values) e) <> v_count then
    raise exception 'Each measurement can only appear once' using errcode = '22023';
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
    (business_id, profile_id, template_id, field_name, unit, sort_order, value,
     garment_id, garment_name, style_id, style_name, style_sort)
  select v_business_id, v_profile_id, t.id, t.name, t.unit, t.sort_order, (e ->> 'value')::numeric,
         g.id, g.name, s.id, s.name, s.sort_order
  from jsonb_array_elements(p_values) e
  join public.measurement_templates t
    on t.id = (e ->> 'template_id')::uuid
   and t.business_id = v_business_id
   and t.archived_at is null
  left join public.measurement_garments g
    on g.id = t.garment_id and g.business_id = v_business_id
  left join public.measurement_styles s
    on s.id = (e ->> 'style_id')::uuid
   and s.business_id = v_business_id
   and s.garment_id = t.garment_id
   and s.archived_at is null
  where (t.garment_id is null or g.archived_at is null)
    -- a style exactly when the field varies by style
    and (
      (t.varies_by_style and e ->> 'style_id' is not null and s.id is not null)
      or (not t.varies_by_style and e ->> 'style_id' is null)
    );

  get diagnostics v_inserted = row_count;
  if v_inserted <> v_count then
    raise exception 'One or more measurement fields are invalid or hidden' using errcode = '22023';
  end if;

  return v_profile_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Order items: optional style (any style of this business, so an order can be
-- re-saved even if its style has since been hidden)
-- -----------------------------------------------------------------------------
create or replace function public.replace_order_items(p_business_id uuid, p_order_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count    integer;
  v_inserted integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one clothing item' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_items);
  if v_count > 50 then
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

  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where e ->> 'style_id' is not null and e ->> 'style_id' !~* '^[0-9a-f-]{36}$'
  ) then
    raise exception 'That style is not available' using errcode = '22023';
  end if;

  delete from public.order_items where order_id = p_order_id and business_id = p_business_id;

  insert into public.order_items
    (business_id, order_id, position, category, description, quantity, unit_price,
     style_id, garment_id, style_name, garment_name)
  select p_business_id,
         p_order_id,
         e.ordinality::integer,
         btrim(e.value ->> 'category'),
         nullif(btrim(coalesce(e.value ->> 'description', '')), ''),
         (e.value ->> 'quantity')::integer,
         (e.value ->> 'unit_price')::numeric,
         s.id, g.id, s.name, g.name
  from jsonb_array_elements(p_items) with ordinality as e(value, ordinality)
  left join public.measurement_styles s
    on s.id = (e.value ->> 'style_id')::uuid and s.business_id = p_business_id
  left join public.measurement_garments g
    on g.id = s.garment_id and g.business_id = p_business_id
  where e.value ->> 'style_id' is null or s.id is not null;

  get diagnostics v_inserted = row_count;
  if v_inserted <> v_count then
    raise exception 'That style is not available' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Invoices from orders mention the style: "Trousers (Bootcut) – Navy wool"
-- (identical to the Milestone 3 function apart from the description line)
-- -----------------------------------------------------------------------------
create or replace function public.create_invoice_from_order(
  p_order_id uuid,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_order       record;
  v_invoice_id  uuid;
  v_items       jsonb;
begin
  if p_client_request_id is not null then
    select i.id into v_invoice_id from public.invoices i
    where i.business_id = v_business_id and i.client_request_id = p_client_request_id;
    if found then return v_invoice_id; end if;
  end if;

  select o.id, o.customer_id, o.status, o.order_number into v_order
  from public.orders o
  where o.id = p_order_id and o.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'A cancelled order cannot be invoiced' using errcode = '22023';
  end if;

  select i.id into v_invoice_id from public.invoices i
  where i.business_id = v_business_id and i.order_id = p_order_id and i.status <> 'void';
  if found then
    raise exception 'This order already has an invoice' using errcode = '23505';
  end if;

  select jsonb_agg(jsonb_build_object(
           -- invoice item descriptions are limited to 300 characters
           'description', left(oi.category || coalesce(' (' || oi.style_name || ')', '')
                               || coalesce(' – ' || oi.description, ''), 300),
           'quantity', oi.quantity::text,
           'unit_price', oi.unit_price::text) order by oi.position)
    into v_items
  from public.order_items oi
  where oi.order_id = p_order_id and oi.business_id = v_business_id;

  insert into public.invoices (business_id, customer_id, order_id, issue_date, client_request_id, notes)
  values (v_business_id, v_order.customer_id, p_order_id, public.lagos_today(), p_client_request_id,
          'For order ' || v_order.order_number)
  returning id into v_invoice_id;

  perform public.replace_invoice_items(v_business_id, v_invoice_id, v_items);
  return v_invoice_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privileges and Row Level Security
-- -----------------------------------------------------------------------------
revoke all on table public.measurement_garments, public.measurement_styles from public, anon, authenticated;

grant select on table public.measurement_garments, public.measurement_styles to authenticated;
grant insert (name, sort_order) on table public.measurement_garments to authenticated;
grant update (name, sort_order, archived_at) on table public.measurement_garments to authenticated;
grant insert (garment_id, name, sort_order) on table public.measurement_styles to authenticated;
grant update (name, sort_order, archived_at) on table public.measurement_styles to authenticated;
grant insert (garment_id, varies_by_style) on table public.measurement_templates to authenticated;
grant update (sort_order) on table public.measurement_templates to authenticated;

revoke all on function
  public.seed_default_garments(uuid),
  public.measurement_templates_guard(),
  public.handle_new_business(),
  public.replace_order_items(uuid, uuid, jsonb),
  public.create_measurement_profile(uuid, date, text, jsonb, uuid),
  public.create_invoice_from_order(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_measurement_profile(uuid, date, text, jsonb, uuid),
  public.create_invoice_from_order(uuid, uuid)
  to authenticated;

alter table public.measurement_garments enable row level security;
alter table public.measurement_styles enable row level security;

create policy "Business members can read garments"
  on public.measurement_garments for select to authenticated
  using (business_id = (select public.current_business_id()));
create policy "Business members can add garments"
  on public.measurement_garments for insert to authenticated
  with check (business_id = (select public.current_business_id()));
create policy "Business members can update garments"
  on public.measurement_garments for update to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));

create policy "Business members can read styles"
  on public.measurement_styles for select to authenticated
  using (business_id = (select public.current_business_id()));
create policy "Business members can add styles"
  on public.measurement_styles for insert to authenticated
  with check (business_id = (select public.current_business_id()));
create policy "Business members can update styles"
  on public.measurement_styles for update to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));

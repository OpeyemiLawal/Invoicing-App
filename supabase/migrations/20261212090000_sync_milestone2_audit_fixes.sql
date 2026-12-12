-- =============================================================================
-- Catch-up: Milestone 2 audit fixes for databases that ran the earlier
-- version of 20261210150000_customers_measurements_orders.sql
--
-- Why: the live project applied Milestone 2 before its audit changes were
-- added to that file, so these never reached it (found by comparing a schema
-- fingerprint of the live database with a database built from the current
-- migrations). On a database that already has them, every step is a no-op.
--
-- Changes (additive / loosening only; no existing row is changed or deleted):
--   1. customers.gender (male/female), editable by the owner. Existing
--      customers keep gender empty until it is set in the app; the column is
--      made NOT NULL only if no customer is missing a gender.
--   2. customers.phone becomes optional (same phone format rules when given).
--   3. Two-decimal check on order item prices, one-decimal check on
--      measurement values (checked for new rows; existing rows are validated
--      too unless an old row breaks the rule, in which case a notice is shown).
--   4. TRUNCATE guards on measurement history.
--   5. Current versions of create_measurement_profile, create_order and
--      replace_order_items (exact copies of the functions in the Milestone 2
--      migration, as built by `supabase db reset`).
--   6. Signed-out visitors can no longer call format_order_number.
-- =============================================================================

-- 1. Gender -------------------------------------------------------------------
alter table public.customers add column if not exists gender text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'customers_gender' and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_gender check (gender in ('male', 'female'));
  end if;

  if not exists (select 1 from public.customers where gender is null) then
    alter table public.customers alter column gender set not null;
  else
    raise notice 'Some customers have no gender yet: set it when you next edit them.';
  end if;
end
$$;

grant insert (gender), update (gender) on table public.customers to authenticated;

-- 2. Phone optional -----------------------------------------------------------
alter table public.customers alter column phone drop not null;

alter table public.customers drop constraint if exists customers_phone_format;
alter table public.customers add constraint customers_phone_format
  check (phone is null or (char_length(phone) <= 30 and phone ~ '^[+(0-9][0-9 ()-]{5,29}$'));

comment on table public.customers is
  'Customers of the business. Never deleted: archived_at hides them from active lists and is reversible. Phone is optional; gender is male/female (required in the app).';

-- 3. Decimal checks -------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'measurement_values_value_scale') then
    alter table public.measurement_values
      add constraint measurement_values_value_scale check (value = round(value, 1)) not valid;
    begin
      alter table public.measurement_values validate constraint measurement_values_value_scale;
    exception when check_violation then
      raise notice 'Older measurement values have more than 1 decimal place; the rule applies to new ones.';
    end;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'order_items_unit_price_scale') then
    alter table public.order_items
      add constraint order_items_unit_price_scale check (unit_price = round(unit_price, 2)) not valid;
    begin
      alter table public.order_items validate constraint order_items_unit_price_scale;
    exception when check_violation then
      raise notice 'Older order prices have more than 2 decimal places; the rule applies to new ones.';
    end;
  end if;
end
$$;

-- 4. TRUNCATE guards on measurement history ---------------------------------------
drop trigger if exists measurement_profiles_no_truncate on public.measurement_profiles;
create trigger measurement_profiles_no_truncate
  before truncate on public.measurement_profiles
  for each statement execute function public.prevent_history_change();

drop trigger if exists measurement_values_no_truncate on public.measurement_values;
create trigger measurement_values_no_truncate
  before truncate on public.measurement_values
  for each statement execute function public.prevent_history_change();

-- 5. Current function versions --------------------------------------------------
CREATE OR REPLACE FUNCTION public.replace_order_items(p_business_id uuid, p_order_id uuid, p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$

;

CREATE OR REPLACE FUNCTION public.create_measurement_profile(p_customer_id uuid, p_measured_on date, p_notes text, p_values jsonb, p_based_on_profile_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$

;

CREATE OR REPLACE FUNCTION public.create_order(p_customer_id uuid, p_measurement_profile_id uuid, p_order_date date, p_expected_delivery_date date, p_notes text, p_items jsonb, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$

;

-- create or replace keeps existing privileges; restate them to be sure.
revoke all on function
  public.replace_order_items(uuid, uuid, jsonb),
  public.create_measurement_profile(uuid, date, text, jsonb, uuid),
  public.create_order(uuid, uuid, date, date, text, jsonb, uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_measurement_profile(uuid, date, text, jsonb, uuid),
  public.create_order(uuid, uuid, date, date, text, jsonb, uuid)
  to authenticated;

-- 6. format_order_number: signed-in users only ----------------------------------
revoke all on function public.format_order_number(integer, integer) from public, anon;
grant execute on function public.format_order_number(integer, integer) to authenticated;

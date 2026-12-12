-- =============================================================================
-- Every new order gets a draft invoice automatically
--
--   * create_order() creates the order and its draft invoice in one
--     transaction: both are saved or neither is. A repeated submit (same
--     client_request_id) returns the first order and creates nothing new.
--   * update_order() refreshes the items of the order's draft invoice, if it
--     has one. Issued and voided invoices are never touched.
--   * set_order_status(..., 'cancelled') discards the order's draft invoice
--     first. An issued invoice still blocks cancelling (void it first).
--   * Orders created before this migration are not changed; they keep the
--     "Create invoice" button.
--
-- Draft invoices have no number yet; the number is given when it is issued.
-- Existing migrations are not modified.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Invoice lines for an order, e.g. "Trousers (Bootcut) – Navy wool"
-- (the same lines create_invoice_from_order has produced since the garment
-- migration)
-- -----------------------------------------------------------------------------
create or replace function public.order_invoice_items(p_business_id uuid, p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_agg(jsonb_build_object(
           -- invoice item descriptions are limited to 300 characters
           'description', left(oi.category || coalesce(' (' || oi.style_name || ')', '')
                               || coalesce(' – ' || oi.description, ''), 300),
           'quantity', oi.quantity::text,
           'unit_price', oi.unit_price::text) order by oi.position)
  from public.order_items oi
  where oi.order_id = p_order_id and oi.business_id = p_business_id;
$$;

-- -----------------------------------------------------------------------------
-- New draft invoice for an order (internal; callers have checked the order)
-- -----------------------------------------------------------------------------
create or replace function public.create_order_invoice_draft(
  p_business_id uuid,
  p_order_id uuid,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order      record;
  v_invoice_id uuid;
begin
  select o.customer_id, o.order_number into v_order
  from public.orders o
  where o.id = p_order_id and o.business_id = p_business_id;
  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  insert into public.invoices (business_id, customer_id, order_id, issue_date, client_request_id, notes)
  values (p_business_id, v_order.customer_id, p_order_id, public.lagos_today(), p_client_request_id,
          'For order ' || v_order.order_number)
  returning id into v_invoice_id;

  perform public.replace_invoice_items(p_business_id, v_invoice_id,
                                       public.order_invoice_items(p_business_id, p_order_id));
  return v_invoice_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- create_order: as before, plus the draft invoice
-- -----------------------------------------------------------------------------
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

  -- Every new order starts with a draft invoice (same transaction).
  perform public.create_order_invoice_draft(v_business_id, v_order_id);

  return v_order_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- update_order: as before, plus refreshing a draft invoice's items
-- -----------------------------------------------------------------------------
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
  v_draft_id    uuid;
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

  -- Keep the order's draft invoice in step. Its dates, discount and notes
  -- are left as they are; issued and voided invoices are never touched.
  select i.id into v_draft_id
  from public.invoices i
  where i.business_id = v_business_id and i.order_id = p_order_id and i.status = 'draft'
  for update;
  if found then
    perform public.replace_invoice_items(v_business_id, v_draft_id,
                                         public.order_invoice_items(v_business_id, p_order_id));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- set_order_status: cancelling discards the order's draft invoice first
-- -----------------------------------------------------------------------------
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
  v_status      public.order_status;
begin
  select o.status into v_status
  from public.orders o
  where o.id = p_order_id and o.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  -- Only when the cancel is otherwise allowed: an issued invoice still blocks
  -- it (orders_cancel_guard), and the whole call rolls back if it does.
  if p_status = 'cancelled' and v_status is distinct from 'cancelled'
     and public.is_valid_order_transition(v_status, p_status) then
    delete from public.invoices
    where business_id = v_business_id and order_id = p_order_id and status = 'draft';
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id and business_id = v_business_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- create_invoice_from_order (for older orders): same behaviour, shared code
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
  v_status      public.order_status;
  v_invoice_id  uuid;
begin
  if p_client_request_id is not null then
    select i.id into v_invoice_id from public.invoices i
    where i.business_id = v_business_id and i.client_request_id = p_client_request_id;
    if found then return v_invoice_id; end if;
  end if;

  select o.status into v_status
  from public.orders o
  where o.id = p_order_id and o.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_status = 'cancelled' then
    raise exception 'A cancelled order cannot be invoiced' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.invoices i
    where i.business_id = v_business_id and i.order_id = p_order_id and i.status <> 'void'
  ) then
    raise exception 'This order already has an invoice' using errcode = '23505';
  end if;

  return public.create_order_invoice_draft(v_business_id, p_order_id, p_client_request_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants: the two new helpers are internal only. The public functions above
-- keep the grants they already had (create or replace keeps them).
-- -----------------------------------------------------------------------------
revoke all on function
  public.order_invoice_items(uuid, uuid),
  public.create_order_invoice_draft(uuid, uuid, uuid)
  from public, anon, authenticated;

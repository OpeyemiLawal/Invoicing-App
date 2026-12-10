-- =============================================================================
-- Milestone 3: Invoices, payments and receipts
--
-- Builds on Milestones 1 and 2 (unchanged files):
--   * public.current_business_id(), public.require_business_id(), public.lagos_today()
--   * public.document_counters + public.next_document_number()
--   * customers / orders with composite (business_id, id) keys
--
-- Financial rules enforced here (not only in the app):
--   * Money is numeric; extra decimals are rejected by CHECK constraints (never rounded).
--   * An invoice is a draft (editable, unnumbered) until issued. Issuing assigns the
--     number and freezes snapshots of business, customer, logo and items.
--   * Issued invoices, payments, reversals and receipts cannot be edited or deleted
--     by anyone (triggers, including TRUNCATE). Corrections: reverse a payment (with
--     a reason) or void an invoice that has nothing paid on it.
--   * The amount paid and balance are always calculated from payment records.
--   * record_payment() locks the invoice row, rejects overpayment, and creates the
--     payment and its single receipt in one transaction. It is idempotent per
--     client_request_id.
--   * One active (non-void) invoice per order; an order with an active invoice
--     cannot be cancelled.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Changes to existing objects (non-destructive)
-- -----------------------------------------------------------------------------

-- Allow invoice and payment numbering in the existing counter table.
alter table public.document_counters drop constraint document_counters_kind;
alter table public.document_counters
  add constraint document_counters_kind check (kind in ('order', 'invoice', 'payment'));

-- Lets an invoice reference "this order of this customer" with one foreign key.
alter table public.orders
  add constraint orders_business_customer_id_key unique (business_id, customer_id, id);

-- Generic document number: PREFIX-YYYY-NNNN (never truncates past 9,999).
create or replace function public.format_document_number(p_prefix text, p_year integer, p_seq integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_prefix || '-' || p_year::text || '-' || lpad(p_seq::text, greatest(4, length(p_seq::text)), '0');
$$;

-- Financial history is append-only.
create or replace function public.prevent_financial_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Financial records cannot be changed or deleted. Use a reversal or void instead.'
    using errcode = '42501';
end;
$$;

create type public.invoice_status as enum ('draft', 'issued', 'void');
create type public.payment_method as enum ('cash', 'bank_transfer', 'pos');

-- -----------------------------------------------------------------------------
-- invoices
-- -----------------------------------------------------------------------------
create table public.invoices (
  id                   uuid primary key default gen_random_uuid(),
  business_id          uuid not null references public.business_settings (id) on delete restrict,
  customer_id          uuid not null,
  order_id             uuid,
  status               public.invoice_status not null default 'draft',
  invoice_number       text,
  invoice_year         integer,
  invoice_seq          integer,
  issue_date           date not null,
  due_date             date,
  discount_amount      numeric not null default 0,
  subtotal_amount      numeric,          -- set when issued (sum of item line totals)
  total_amount         numeric,          -- set when issued (subtotal - discount)
  notes                text,
  business_snapshot    jsonb,            -- business name, contacts, logo path, footer at issue
  customer_snapshot    jsonb,            -- customer name and contacts at issue
  issued_at            timestamptz,
  voided_at            timestamptz,
  void_reason          text,
  replaces_invoice_id  uuid,
  client_request_id    uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint invoices_business_id_id_key unique (business_id, id),
  constraint invoices_business_customer_id_key unique (business_id, customer_id, id),
  constraint invoices_number_key unique (business_id, invoice_number),
  constraint invoices_year_seq_key unique (business_id, invoice_year, invoice_seq),
  constraint invoices_client_request_key unique (business_id, client_request_id),
  constraint invoices_customer_fk
    foreign key (business_id, customer_id) references public.customers (business_id, id) on delete restrict,
  -- the order must belong to the same business AND the same customer
  constraint invoices_order_fk
    foreign key (business_id, customer_id, order_id)
    references public.orders (business_id, customer_id, id) on delete restrict,
  constraint invoices_replaces_fk
    foreign key (business_id, replaces_invoice_id) references public.invoices (business_id, id) on delete restrict,

  constraint invoices_discount_range check (discount_amount >= 0 and discount_amount <= 1000000000000),
  constraint invoices_discount_scale check (discount_amount = round(discount_amount, 2)),
  constraint invoices_due_after_issue check (due_date is null or due_date >= issue_date),
  constraint invoices_issue_date_range check (issue_date >= date '2000-01-01'),
  constraint invoices_notes_length check (notes is null or char_length(notes) <= 2000),
  constraint invoices_void_reason_length
    check (void_reason is null or char_length(btrim(void_reason)) between 3 and 500),
  -- shape of each lifecycle state
  constraint invoices_draft_shape check (
    status <> 'draft' or (
      invoice_number is null and invoice_year is null and invoice_seq is null
      and subtotal_amount is null and total_amount is null
      and business_snapshot is null and customer_snapshot is null
      and issued_at is null and voided_at is null and void_reason is null)),
  constraint invoices_issued_shape check (
    status = 'draft' or (
      invoice_number is not null and invoice_year is not null and invoice_seq is not null
      and invoice_number = public.format_document_number('INV', invoice_year, invoice_seq)
      and subtotal_amount is not null and total_amount is not null
      and business_snapshot is not null and customer_snapshot is not null
      and issued_at is not null
      and total_amount = subtotal_amount - discount_amount
      and total_amount >= 0
      and subtotal_amount = round(subtotal_amount, 2))),
  constraint invoices_void_shape check (
    (status = 'void') = (voided_at is not null and void_reason is not null))
);

comment on table public.invoices is
  'Invoices. Drafts are editable and unnumbered; issuing assigns INV-YYYY-NNNN and freezes snapshots. Issued invoices can only be voided (when nothing is paid). Amount paid and balance are never stored: see invoices_with_balance.';

-- one active (non-void) invoice per order
create unique index invoices_one_active_per_order
  on public.invoices (business_id, order_id)
  where order_id is not null and status <> 'void';

create index invoices_business_customer_idx on public.invoices (business_id, customer_id, created_at desc);
create index invoices_business_status_idx on public.invoices (business_id, status, created_at desc);

create trigger invoices_set_updated_at
  before update on public.invoices
  for each row execute function public.set_updated_at();

-- Drafts may change freely (through the functions). Issued invoices may only be
-- voided; voided invoices never change. Only drafts may be deleted.
create or replace function public.invoices_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Issued invoices cannot be deleted. Void the invoice instead.' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.status = 'void' then
    raise exception 'A voided invoice cannot be changed.' using errcode = '42501';
  end if;

  if old.status = 'issued' then
    if new.status <> 'void'
       or new.invoice_number is distinct from old.invoice_number
       or new.invoice_year is distinct from old.invoice_year
       or new.invoice_seq is distinct from old.invoice_seq
       or new.customer_id is distinct from old.customer_id
       or new.order_id is distinct from old.order_id
       or new.issue_date is distinct from old.issue_date
       or new.due_date is distinct from old.due_date
       or new.discount_amount is distinct from old.discount_amount
       or new.subtotal_amount is distinct from old.subtotal_amount
       or new.total_amount is distinct from old.total_amount
       or new.notes is distinct from old.notes
       or new.business_snapshot is distinct from old.business_snapshot
       or new.customer_snapshot is distinct from old.customer_snapshot
       or new.issued_at is distinct from old.issued_at
       or new.replaces_invoice_id is distinct from old.replaces_invoice_id
       or new.client_request_id is distinct from old.client_request_id
       or new.business_id is distinct from old.business_id then
      raise exception 'An issued invoice cannot be edited. Void it and issue a replacement.' using errcode = '42501';
    end if;
  end if;

  if new.business_id is distinct from old.business_id or new.customer_id is distinct from old.customer_id then
    raise exception 'Invoice business and customer cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger invoices_guard
  before update or delete on public.invoices
  for each row execute function public.invoices_guard();

create trigger invoices_no_truncate
  before truncate on public.invoices
  for each statement execute function public.prevent_financial_change();

-- -----------------------------------------------------------------------------
-- invoice_items (copied, not linked: order items can change after invoicing)
-- -----------------------------------------------------------------------------
create table public.invoice_items (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.business_settings (id) on delete restrict,
  invoice_id   uuid not null,
  position     integer not null,
  description  text not null,
  quantity     integer not null,
  unit_price   numeric not null,
  line_total   numeric generated always as (quantity * unit_price) stored,
  created_at   timestamptz not null default now(),

  constraint invoice_items_invoice_fk
    foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete cascade,
  constraint invoice_items_position_key unique (invoice_id, position),
  constraint invoice_items_description_length check (char_length(btrim(description)) between 1 and 300),
  constraint invoice_items_quantity_range check (quantity between 1 and 1000),
  constraint invoice_items_unit_price_range check (unit_price >= 0 and unit_price <= 1000000000),
  constraint invoice_items_unit_price_scale check (unit_price = round(unit_price, 2))
);

create index invoice_items_invoice_idx on public.invoice_items (invoice_id, position);

-- Items can only change while their invoice is a draft.
create or replace function public.invoice_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status public.invoice_status;
begin
  select i.status into v_status
  from public.invoices i
  where i.id = coalesce(new.invoice_id, old.invoice_id);

  -- v_status is null only while the parent draft itself is being deleted (cascade)
  if v_status is not null and v_status <> 'draft' then
    raise exception 'Items of an issued invoice cannot be changed.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger invoice_items_guard
  before insert or update or delete on public.invoice_items
  for each row execute function public.invoice_items_guard();

create trigger invoice_items_no_truncate
  before truncate on public.invoice_items
  for each statement execute function public.prevent_financial_change();

-- -----------------------------------------------------------------------------
-- payments, payment_reversals, receipts (append-only)
-- -----------------------------------------------------------------------------
create table public.payments (
  id                     uuid primary key default gen_random_uuid(),
  business_id            uuid not null references public.business_settings (id) on delete restrict,
  invoice_id             uuid not null,
  customer_id            uuid not null,
  payment_number         text not null,
  payment_year           integer not null,
  payment_seq            integer not null,
  amount                 numeric not null,
  method                 public.payment_method not null,
  paid_at                timestamptz not null,
  transaction_reference  text,
  notes                  text,
  client_request_id      uuid,
  created_by             uuid not null,
  created_at             timestamptz not null default now(),

  constraint payments_business_id_id_key unique (business_id, id),
  constraint payments_number_key unique (business_id, payment_number),
  constraint payments_year_seq_key unique (business_id, payment_year, payment_seq),
  constraint payments_client_request_key unique (business_id, client_request_id),
  constraint payments_invoice_fk
    foreign key (business_id, customer_id, invoice_id)
    references public.invoices (business_id, customer_id, id) on delete restrict,
  constraint payments_number_format
    check (payment_number = public.format_document_number('PAY', payment_year, payment_seq)),
  constraint payments_amount_range check (amount > 0 and amount <= 1000000000000),
  constraint payments_amount_scale check (amount = round(amount, 2)),
  constraint payments_reference_length
    check (transaction_reference is null or char_length(transaction_reference) <= 100),
  constraint payments_notes_length check (notes is null or char_length(notes) <= 1000),
  constraint payments_paid_at_range check (paid_at >= timestamptz '2000-01-01')
);

create index payments_invoice_idx on public.payments (invoice_id);
create index payments_business_customer_idx on public.payments (business_id, customer_id, paid_at desc);
create index payments_business_paid_at_idx on public.payments (business_id, paid_at desc);

create table public.payment_reversals (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.business_settings (id) on delete restrict,
  payment_id   uuid not null,
  reason       text not null,
  reversed_at  timestamptz not null default now(),
  created_by   uuid not null,

  constraint payment_reversals_payment_key unique (payment_id),
  constraint payment_reversals_payment_fk
    foreign key (business_id, payment_id) references public.payments (business_id, id) on delete restrict,
  constraint payment_reversals_reason_length check (char_length(btrim(reason)) between 3 and 500)
);

create table public.receipts (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references public.business_settings (id) on delete restrict,
  payment_id          uuid not null,
  receipt_number      text not null,
  issued_at           timestamptz not null default now(),
  business_snapshot   jsonb not null,
  customer_snapshot   jsonb not null,
  invoice_number      text not null,
  invoice_total       numeric not null,
  amount              numeric not null,
  method              public.payment_method not null,
  paid_at             timestamptz not null,
  total_paid_to_date  numeric not null,
  balance_after       numeric not null,

  constraint receipts_business_id_id_key unique (business_id, id),
  constraint receipts_one_per_payment unique (payment_id),
  constraint receipts_number_key unique (business_id, receipt_number),
  constraint receipts_payment_fk
    foreign key (business_id, payment_id) references public.payments (business_id, id) on delete restrict,
  constraint receipts_amounts_consistent check (
    balance_after = invoice_total - total_paid_to_date
    and balance_after >= 0
    and amount > 0
    and total_paid_to_date >= amount)
);

comment on table public.receipts is
  'One receipt per payment, created in the same transaction. Snapshots are frozen. A receipt whose payment was reversed is shown as Reversed (see payments_with_status).';

create trigger payments_immutable
  before update or delete on public.payments
  for each row execute function public.prevent_financial_change();
create trigger payments_no_truncate
  before truncate on public.payments
  for each statement execute function public.prevent_financial_change();

create trigger payment_reversals_immutable
  before update or delete on public.payment_reversals
  for each row execute function public.prevent_financial_change();
create trigger payment_reversals_no_truncate
  before truncate on public.payment_reversals
  for each statement execute function public.prevent_financial_change();

create trigger receipts_immutable
  before update or delete on public.receipts
  for each row execute function public.prevent_financial_change();
create trigger receipts_no_truncate
  before truncate on public.receipts
  for each statement execute function public.prevent_financial_change();

-- -----------------------------------------------------------------------------
-- Orders: cannot be cancelled while an active invoice exists
-- -----------------------------------------------------------------------------
create or replace function public.orders_cancel_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    if exists (
      select 1 from public.invoices i
      where i.business_id = new.business_id and i.order_id = new.id and i.status <> 'void'
    ) then
      raise exception 'This order has an invoice. Void the invoice (or discard the draft) before cancelling the order.'
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_cancel_guard
  before update on public.orders
  for each row execute function public.orders_cancel_guard();

-- -----------------------------------------------------------------------------
-- Read views (security_invoker: the caller's RLS applies)
-- -----------------------------------------------------------------------------
create view public.payments_with_status
with (security_invoker = true)
as
select
  p.*,
  r.id          as reversal_id,
  r.reason      as reversal_reason,
  r.reversed_at as reversed_at,
  (r.id is not null) as is_reversed
from public.payments p
left join public.payment_reversals r on r.payment_id = p.id;

create view public.invoices_with_balance
with (security_invoker = true)
as
select
  i.*,
  coalesce(paid.amount_paid, 0::numeric) as amount_paid,
  case when i.status = 'draft' then null
       else i.total_amount - coalesce(paid.amount_paid, 0::numeric) end as balance_due,
  case
    when i.status = 'draft' then 'draft'
    when i.status = 'void' then 'void'
    when i.total_amount - coalesce(paid.amount_paid, 0::numeric) = 0 then 'paid'
    when i.due_date is not null and i.due_date < public.lagos_today() then 'overdue'
    when coalesce(paid.amount_paid, 0::numeric) > 0 then 'partially_paid'
    else 'unpaid'
  end as payment_status
from public.invoices i
left join lateral (
  select sum(p.amount) as amount_paid
  from public.payments p
  where p.invoice_id = i.id
    and not exists (select 1 from public.payment_reversals r where r.payment_id = p.id)
) paid on true;

-- Outstanding balance per customer (issued invoices only), exact numeric.
create view public.customer_balances
with (security_invoker = true)
as
select
  i.customer_id,
  sum(i.total_amount)                                     as total_invoiced,
  sum(i.amount_paid)                                      as total_paid,
  sum(i.balance_due)                                      as balance_due,
  count(*) filter (where i.balance_due > 0)::integer      as open_invoices,
  count(*) filter (where i.payment_status = 'overdue')::integer as overdue_invoices
from public.invoices_with_balance i
where i.status = 'issued'
group by i.customer_id;

comment on view public.invoices_with_balance is
  'Invoices with amount_paid (sum of non-reversed payments), balance_due and payment_status, all calculated from payment records.';

-- -----------------------------------------------------------------------------
-- Internal helpers (not callable by app users)
-- -----------------------------------------------------------------------------

-- Validates and (re)writes a draft's items. p_items: [{"description","quantity","unit_price"}]
create or replace function public.replace_invoice_items(p_business_id uuid, p_invoice_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'An invoice can have at most 50 items' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where coalesce(e ->> 'quantity', '') !~ '^[0-9]{1,4}$'
       or coalesce(e ->> 'unit_price', '') !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$'
       or char_length(btrim(coalesce(e ->> 'description', ''))) not between 1 and 300
  ) then
    raise exception 'Each item needs a description, a whole-number quantity and a price with at most 2 decimal places'
      using errcode = '22023';
  end if;

  delete from public.invoice_items where invoice_id = p_invoice_id and business_id = p_business_id;

  insert into public.invoice_items (business_id, invoice_id, position, description, quantity, unit_price)
  select p_business_id, p_invoice_id, e.ordinality::integer,
         btrim(e.value ->> 'description'),
         (e.value ->> 'quantity')::integer,
         (e.value ->> 'unit_price')::numeric
  from jsonb_array_elements(p_items) with ordinality as e(value, ordinality);
end;
$$;

-- Parses a money string ("15000.50") exactly; rejects anything else.
create or replace function public.parse_money(p_value text, p_label text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if coalesce(p_value, '') !~ '^[0-9]{1,13}(\.[0-9]{1,2})?$' then
    raise exception '% must be an amount with at most 2 decimal places', p_label using errcode = '22023';
  end if;
  return p_value::numeric;
end;
$$;

-- Snapshot of the business as it is right now (logo path included).
create or replace function public.business_snapshot(p_business_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', b.business_name,
    'phone', b.phone,
    'email', b.email,
    'address', b.address,
    'logo_path', b.logo_path,
    'invoice_footer', b.invoice_footer,
    'receipt_footer', b.receipt_footer)
  from public.business_settings b
  where b.id = p_business_id;
$$;

-- Snapshot of a customer as they are right now.
create or replace function public.customer_snapshot(p_business_id uuid, p_customer_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', c.full_name,
    'phone', c.phone,
    'email', c.email,
    'address', c.address)
  from public.customers c
  where c.business_id = p_business_id and c.id = p_customer_id;
$$;

-- -----------------------------------------------------------------------------
-- Invoice functions (SECURITY DEFINER; every one checks the caller's business)
-- -----------------------------------------------------------------------------

-- New draft invoice. Idempotent per p_client_request_id.
create or replace function public.create_invoice_draft(
  p_customer_id uuid,
  p_issue_date date,
  p_due_date date,
  p_discount text,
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
  v_invoice_id  uuid;
begin
  if p_client_request_id is not null then
    select i.id into v_invoice_id from public.invoices i
    where i.business_id = v_business_id and i.client_request_id = p_client_request_id;
    if found then return v_invoice_id; end if;
  end if;

  perform 1 from public.customers c
  where c.id = p_customer_id and c.business_id = v_business_id and c.archived_at is null
  for share;
  if not found then
    raise exception 'Customer not found or archived' using errcode = 'P0002';
  end if;

  begin
    insert into public.invoices (business_id, customer_id, issue_date, due_date, discount_amount, notes, client_request_id)
    values (v_business_id, p_customer_id, coalesce(p_issue_date, public.lagos_today()), p_due_date,
            public.parse_money(coalesce(nullif(p_discount, ''), '0'), 'Discount'),
            nullif(btrim(coalesce(p_notes, '')), ''), p_client_request_id)
    returning id into v_invoice_id;
  exception when unique_violation then
    select i.id into v_invoice_id from public.invoices i
    where i.business_id = v_business_id and i.client_request_id = p_client_request_id;
    if not found then raise; end if;
    return v_invoice_id;
  end;

  perform public.replace_invoice_items(v_business_id, v_invoice_id, p_items);
  return v_invoice_id;
end;
$$;

-- Draft invoice prefilled from an order (one active invoice per order).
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
           'description', left(oi.category || coalesce(' – ' || oi.description, ''), 300),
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

-- Edit a draft (dates, discount, notes, items).
create or replace function public.update_invoice_draft(
  p_invoice_id uuid,
  p_issue_date date,
  p_due_date date,
  p_discount text,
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
  v_status      public.invoice_status;
begin
  select i.status into v_status from public.invoices i
  where i.id = p_invoice_id and i.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only draft invoices can be edited' using errcode = '22023';
  end if;

  update public.invoices
  set issue_date = coalesce(p_issue_date, issue_date),
      due_date = p_due_date,
      discount_amount = public.parse_money(coalesce(nullif(p_discount, ''), '0'), 'Discount'),
      notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_invoice_id and business_id = v_business_id;

  perform public.replace_invoice_items(v_business_id, p_invoice_id, p_items);
end;
$$;

-- Throw away a draft (drafts are not financial records yet).
create or replace function public.discard_invoice_draft(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_status      public.invoice_status;
begin
  select i.status into v_status from public.invoices i
  where i.id = p_invoice_id and i.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only draft invoices can be discarded. Void an issued invoice instead.' using errcode = '22023';
  end if;
  delete from public.invoices where id = p_invoice_id and business_id = v_business_id;
end;
$$;

-- Issue a draft: number it, total it (numeric), snapshot business + customer, freeze it.
create or replace function public.issue_invoice(p_invoice_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_inv         record;
  v_subtotal    numeric;
  v_year        integer := extract(year from public.lagos_today())::integer;
  v_seq         integer;
  v_number      text;
begin
  select i.* into v_inv from public.invoices i
  where i.id = p_invoice_id and i.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_inv.status <> 'draft' then
    raise exception 'This invoice has already been issued' using errcode = '22023';
  end if;
  if v_inv.issue_date > public.lagos_today() then
    raise exception 'The issue date cannot be in the future' using errcode = '22023';
  end if;

  select sum(ii.line_total) into v_subtotal
  from public.invoice_items ii where ii.invoice_id = p_invoice_id;
  if v_subtotal is null then
    raise exception 'Add at least one item before issuing' using errcode = '22023';
  end if;
  if v_inv.discount_amount > v_subtotal then
    raise exception 'The discount cannot be more than the subtotal' using errcode = '22023';
  end if;

  if v_inv.order_id is not null then
    perform 1 from public.orders o
    where o.id = v_inv.order_id and o.business_id = v_business_id and o.status <> 'cancelled'
    for share;
    if not found then
      raise exception 'The order for this invoice has been cancelled' using errcode = '22023';
    end if;
  end if;

  v_seq := public.next_document_number(v_business_id, 'invoice', v_year);
  v_number := public.format_document_number('INV', v_year, v_seq);

  update public.invoices
  set status = 'issued',
      invoice_number = v_number,
      invoice_year = v_year,
      invoice_seq = v_seq,
      subtotal_amount = v_subtotal,
      total_amount = v_subtotal - v_inv.discount_amount,
      business_snapshot = public.business_snapshot(v_business_id),
      customer_snapshot = public.customer_snapshot(v_business_id, v_inv.customer_id),
      issued_at = now()
  where id = p_invoice_id and business_id = v_business_id;

  return v_number;
end;
$$;

-- Void an issued invoice. Only allowed when nothing is paid on it.
create or replace function public.void_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_status      public.invoice_status;
  v_paid        numeric;
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Give a reason for voiding (3 to 500 characters)' using errcode = '22023';
  end if;

  select i.status into v_status from public.invoices i
  where i.id = p_invoice_id and i.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_status <> 'issued' then
    raise exception 'Only issued invoices can be voided' using errcode = '22023';
  end if;

  select coalesce(sum(p.amount), 0) into v_paid
  from public.payments p
  where p.invoice_id = p_invoice_id
    and not exists (select 1 from public.payment_reversals r where r.payment_id = p.id);
  if v_paid > 0 then
    raise exception 'This invoice has payments. Reverse them before voiding it.' using errcode = '22023';
  end if;

  update public.invoices
  set status = 'void', voided_at = now(), void_reason = btrim(p_reason)
  where id = p_invoice_id and business_id = v_business_id;
end;
$$;

-- New draft copied from a voided invoice (the void + reissue correction workflow).
create or replace function public.create_replacement_draft(
  p_voided_invoice_id uuid,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_old         record;
  v_invoice_id  uuid;
  v_items       jsonb;
begin
  if p_client_request_id is not null then
    select i.id into v_invoice_id from public.invoices i
    where i.business_id = v_business_id and i.client_request_id = p_client_request_id;
    if found then return v_invoice_id; end if;
  end if;

  select i.* into v_old from public.invoices i
  where i.id = p_voided_invoice_id and i.business_id = v_business_id;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_old.status <> 'void' then
    raise exception 'Only a voided invoice can be replaced' using errcode = '22023';
  end if;

  select jsonb_agg(jsonb_build_object(
           'description', ii.description,
           'quantity', ii.quantity::text,
           'unit_price', ii.unit_price::text) order by ii.position)
    into v_items
  from public.invoice_items ii where ii.invoice_id = p_voided_invoice_id;

  insert into public.invoices (business_id, customer_id, order_id, issue_date, due_date, discount_amount,
                               notes, replaces_invoice_id, client_request_id)
  values (v_business_id, v_old.customer_id, v_old.order_id, public.lagos_today(), null, v_old.discount_amount,
          v_old.notes, v_old.id, p_client_request_id)
  returning id into v_invoice_id;

  perform public.replace_invoice_items(v_business_id, v_invoice_id, v_items);
  return v_invoice_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Payment functions
-- -----------------------------------------------------------------------------

-- Records a payment AND its receipt in one transaction.
-- * Locks the invoice row: concurrent payments on one invoice run one at a time
--   and always see the true balance.
-- * Rejects zero, negative, >2-decimal and overpaying amounts, and future dates.
-- * Idempotent per p_client_request_id (a repeated submit returns the first result).
-- Returns {"payment_id": ..., "receipt_id": ...}.
create or replace function public.record_payment(
  p_invoice_id uuid,
  p_amount text,
  p_method public.payment_method,
  p_paid_at timestamptz,
  p_transaction_reference text,
  p_notes text,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_user_id     uuid := (select auth.uid());
  v_inv         record;
  v_amount      numeric;
  v_paid        numeric;
  v_balance     numeric;
  v_year        integer := extract(year from public.lagos_today())::integer;
  v_seq         integer;
  v_payment_id  uuid;
  v_receipt_id  uuid;
begin
  if p_client_request_id is not null then
    select p.id, r.id into v_payment_id, v_receipt_id
    from public.payments p join public.receipts r on r.payment_id = p.id
    where p.business_id = v_business_id and p.client_request_id = p_client_request_id;
    if found then
      return jsonb_build_object('payment_id', v_payment_id, 'receipt_id', v_receipt_id);
    end if;
  end if;

  v_amount := public.parse_money(p_amount, 'Amount');
  if v_amount <= 0 then
    raise exception 'The amount must be more than zero' using errcode = '22023';
  end if;
  if p_method is null then
    raise exception 'Choose a payment method' using errcode = '22023';
  end if;
  if p_paid_at is null then
    raise exception 'Enter the payment date and time' using errcode = '22023';
  end if;
  -- small allowance for clock differences between devices and the server
  if p_paid_at > now() + interval '5 minutes' then
    raise exception 'The payment date and time cannot be in the future' using errcode = '22023';
  end if;

  -- Lock the invoice: payments on the same invoice are serialised from here on.
  select i.* into v_inv from public.invoices i
  where i.id = p_invoice_id and i.business_id = v_business_id
  for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_inv.status <> 'issued' then
    raise exception 'Payments can only be recorded on issued invoices' using errcode = '22023';
  end if;

  select coalesce(sum(p.amount), 0) into v_paid
  from public.payments p
  where p.invoice_id = p_invoice_id
    and not exists (select 1 from public.payment_reversals r where r.payment_id = p.id);
  v_balance := v_inv.total_amount - v_paid;

  if v_amount > v_balance then
    raise exception 'This payment is more than the balance due (%). Overpayments are not allowed.',
      to_char(v_balance, 'FM999,999,999,999,990.00')
      using errcode = '22023';
  end if;

  begin
    v_seq := public.next_document_number(v_business_id, 'payment', v_year);

    insert into public.payments (business_id, invoice_id, customer_id, payment_number, payment_year, payment_seq,
                                 amount, method, paid_at, transaction_reference, notes, client_request_id, created_by)
    values (v_business_id, p_invoice_id, v_inv.customer_id,
            public.format_document_number('PAY', v_year, v_seq), v_year, v_seq,
            v_amount, p_method, p_paid_at,
            nullif(btrim(coalesce(p_transaction_reference, '')), ''),
            nullif(btrim(coalesce(p_notes, '')), ''),
            p_client_request_id, v_user_id)
    returning id into v_payment_id;

    insert into public.receipts (business_id, payment_id, receipt_number, business_snapshot, customer_snapshot,
                                 invoice_number, invoice_total, amount, method, paid_at,
                                 total_paid_to_date, balance_after)
    values (v_business_id, v_payment_id,
            public.format_document_number('RCT', v_year, v_seq),
            public.business_snapshot(v_business_id),
            v_inv.customer_snapshot,
            v_inv.invoice_number, v_inv.total_amount, v_amount, p_method, p_paid_at,
            v_paid + v_amount, v_balance - v_amount)
    returning id into v_receipt_id;
  exception when unique_violation then
    -- An identical submit committed first (we waited on the invoice lock): return it.
    -- Everything in this block, including the counter increment, is rolled back.
    if p_client_request_id is null then raise; end if;
    select p.id, r.id into v_payment_id, v_receipt_id
    from public.payments p join public.receipts r on r.payment_id = p.id
    where p.business_id = v_business_id and p.client_request_id = p_client_request_id;
    if not found then raise; end if;
  end;

  return jsonb_build_object('payment_id', v_payment_id, 'receipt_id', v_receipt_id);
end;
$$;

-- Reverses a whole payment (mandatory reason). Payment and receipt are kept;
-- the invoice balance goes back up because reversed payments no longer count.
create or replace function public.reverse_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_invoice_id  uuid;
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Give a reason for the reversal (3 to 500 characters)' using errcode = '22023';
  end if;

  select p.invoice_id into v_invoice_id from public.payments p
  where p.id = p_payment_id and p.business_id = v_business_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;

  -- Same lock as record_payment, so balances stay consistent.
  perform 1 from public.invoices i where i.id = v_invoice_id and i.business_id = v_business_id for update;

  if exists (select 1 from public.payment_reversals r where r.payment_id = p_payment_id) then
    raise exception 'This payment has already been reversed' using errcode = '22023';
  end if;

  insert into public.payment_reversals (business_id, payment_id, reason, created_by)
  values (v_business_id, p_payment_id, btrim(p_reason), (select auth.uid()));
end;
$$;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on table public.invoices, public.invoice_items, public.payments, public.payment_reversals,
  public.receipts, public.invoices_with_balance, public.payments_with_status, public.customer_balances
  from anon, authenticated;

-- read-only for signed-in users; every write goes through the functions above
grant select on table public.invoices, public.invoice_items, public.payments, public.payment_reversals,
  public.receipts, public.invoices_with_balance, public.payments_with_status, public.customer_balances
  to authenticated;

revoke all on function
  public.format_document_number(text, integer, integer),
  public.prevent_financial_change(),
  public.invoices_guard(),
  public.invoice_items_guard(),
  public.orders_cancel_guard(),
  public.replace_invoice_items(uuid, uuid, jsonb),
  public.parse_money(text, text),
  public.business_snapshot(uuid),
  public.customer_snapshot(uuid, uuid),
  public.create_invoice_draft(uuid, date, date, text, text, jsonb, uuid),
  public.create_invoice_from_order(uuid, uuid),
  public.update_invoice_draft(uuid, date, date, text, text, jsonb),
  public.discard_invoice_draft(uuid),
  public.issue_invoice(uuid),
  public.void_invoice(uuid, text),
  public.create_replacement_draft(uuid, uuid),
  public.record_payment(uuid, text, public.payment_method, timestamptz, text, text, uuid),
  public.reverse_payment(uuid, text)
  from public, anon, authenticated;

grant execute on function
  public.format_document_number(text, integer, integer),
  public.create_invoice_draft(uuid, date, date, text, text, jsonb, uuid),
  public.create_invoice_from_order(uuid, uuid),
  public.update_invoice_draft(uuid, date, date, text, text, jsonb),
  public.discard_invoice_draft(uuid),
  public.issue_invoice(uuid),
  public.void_invoice(uuid, text),
  public.create_replacement_draft(uuid, uuid),
  public.record_payment(uuid, text, public.payment_method, timestamptz, text, text, uuid),
  public.reverse_payment(uuid, text)
  to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security (read-only policies; no write policies at all)
-- -----------------------------------------------------------------------------
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;
alter table public.payment_reversals enable row level security;
alter table public.receipts enable row level security;

create policy "Business members can read invoices"
  on public.invoices for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy "Business members can read invoice items"
  on public.invoice_items for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy "Business members can read payments"
  on public.payments for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy "Business members can read payment reversals"
  on public.payment_reversals for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy "Business members can read receipts"
  on public.receipts for select to authenticated
  using (business_id = (select public.current_business_id()));

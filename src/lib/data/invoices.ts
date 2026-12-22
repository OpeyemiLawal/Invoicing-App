import "server-only";
import { notFound } from "next/navigation";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { Database, PaymentStatus } from "@/lib/supabase/database.types";
import type { InvoiceFilter } from "@/lib/invoices/status";
import { pageRange } from "@/lib/data/pagination";
import { escapeLike, phoneDigits } from "@/lib/validation/customer";
import { uuid } from "@/lib/validation/shared";

type InvoiceView = Database["public"]["Views"]["invoices_with_balance"]["Row"];
type PaymentView = Database["public"]["Views"]["payments_with_status"]["Row"];

// Money columns are cast to text so they are never turned into JS floats.
const INVOICE_COLUMNS =
  "id, customer_id, order_id, status, invoice_number, issue_date, due_date, discount_amount::text, subtotal_amount::text, total_amount::text, notes, business_snapshot, customer_snapshot, issued_at, voided_at, void_reason, replaces_invoice_id, created_at, amount_paid::text, balance_due::text, payment_status";

export type InvoiceListRow = Pick<
  InvoiceView,
  | "id"
  | "customer_id"
  | "order_id"
  | "status"
  | "invoice_number"
  | "issue_date"
  | "due_date"
  | "total_amount"
  | "amount_paid"
  | "balance_due"
  | "payment_status"
  | "created_at"
> & { customer: { id: string; full_name: string } | null };

const LIST_COLUMNS =
  "id, customer_id, order_id, status, invoice_number, issue_date, due_date, total_amount::text, amount_paid::text, balance_due::text, payment_status, created_at";

async function attachCustomers<T extends { customer_id: string }>(rows: T[]) {
  const ids = [...new Set(rows.map((r) => r.customer_id))];
  if (!ids.length) return rows.map((r) => ({ ...r, customer: null }));
  const supabase = await createClient();
  const { data } = await supabase.from("customers").select("id, full_name").in("id", ids);
  const byId = new Map((data ?? []).map((c) => [c.id, c]));
  return rows.map((r) => ({ ...r, customer: byId.get(r.customer_id) ?? null }));
}

/** Customer ids matching a name or phone search (for invoice/payment lists). */
export async function searchCustomerIds(q: string) {
  const supabase = await createClient();
  const digits = phoneDigits(q);
  let query = supabase.from("customers").select("id").limit(200);
  query =
    digits.length >= 3
      ? query.or(`full_name.ilike.%${escapeLike(q)}%,phone_digits.like.%${digits}%`)
      : query.ilike("full_name", `%${escapeLike(q)}%`);
  const { data } = await query;
  return (data ?? []).map((c) => c.id);
}

/** Order ids whose order number matches a search (so invoices can be found by order). */
async function searchOrderIds(q: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("orders").select("id").ilike("order_number", `%${escapeLike(q)}%`).limit(200);
  return (data ?? []).map((o) => o.id);
}

export async function listInvoices(opts: { q: string; status: InvoiceFilter | ""; page: number }) {
  await requireBusiness();
  const supabase = await createClient();
  const { from, to, page } = pageRange(opts.page);

  let query = supabase.from("invoices_with_balance").select(LIST_COLUMNS, { count: "exact" }).range(from, to);

  if (opts.status === "outstanding") {
    // Money still to collect. Overdue invoices have the earliest due dates, so
    // sorting by due date (undated last) puts every overdue invoice first.
    query = query
      .eq("status", "issued")
      .gt("balance_due", 0)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("issue_date", { ascending: true });
  } else {
    if (opts.status) query = query.eq("payment_status", opts.status);
    query = query.order("created_at", { ascending: false });
  }

  if (opts.q) {
    const [customerIds, orderIds] = await Promise.all([searchCustomerIds(opts.q), searchOrderIds(opts.q)]);
    const filters = [`invoice_number.ilike.%${escapeLike(opts.q)}%`];
    if (customerIds.length) filters.push(`customer_id.in.(${customerIds.join(",")})`);
    if (orderIds.length) filters.push(`order_id.in.(${orderIds.join(",")})`);
    query = query.or(filters.join(","));
  }

  const { data, error, count } = await query;
  if (error) throw new Error("Could not load invoices. Please try again.");
  const rows = await attachCustomers(data as unknown as Omit<InvoiceListRow, "customer">[]);
  return { invoices: rows as InvoiceListRow[], total: count ?? 0, page };
}

export type InvoiceItem = {
  id: string;
  position: number;
  description: string;
  quantity: number;
  unit_price: string;
  line_total: string;
};

export type InvoicePayment = Pick<
  PaymentView,
  | "id"
  | "payment_number"
  | "amount"
  | "method"
  | "paid_at"
  | "transaction_reference"
  | "notes"
  | "is_reversed"
  | "reversal_reason"
  | "reversed_at"
> & { receipt_id: string | null; receipt_number: string | null };

export type InvoiceDetail = Omit<InvoiceView, "business_id" | "invoice_year" | "invoice_seq" | "client_request_id" | "updated_at"> & {
  items: InvoiceItem[];
  payments: InvoicePayment[];
  customer: { id: string; full_name: string; phone: string | null; email: string | null; address: string | null; archived_at: string | null };
  order: { id: string; order_number: string; status: string } | null;
  replaces: { id: string; invoice_number: string | null } | null;
  replacedBy: { id: string; invoice_number: string | null; status: string } | null;
};

const PAYMENT_COLUMNS =
  "id, payment_number, amount::text, method, paid_at, transaction_reference, notes, is_reversed, reversal_reason, reversed_at";

export async function getInvoice(id: string): Promise<InvoiceDetail> {
  if (!uuid.safeParse(id).success) notFound();
  await requireBusiness();
  const supabase = await createClient();

  const { data: invoice, error } = await supabase
    .from("invoices_with_balance")
    .select(INVOICE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Could not load this invoice. Please try again.");
  if (!invoice) notFound(); // also covers other businesses' invoices (hidden by RLS)
  const inv = invoice as unknown as InvoiceDetail;

  const [items, payments, customer, order, replaces, replacedBy] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("id, position, description, quantity, unit_price::text, line_total::text")
      .eq("invoice_id", id)
      .order("position"),
    supabase
      .from("payments_with_status")
      .select(PAYMENT_COLUMNS)
      .eq("invoice_id", id)
      .order("paid_at", { ascending: true }),
    supabase.from("customers").select("id, full_name, phone, email, address, archived_at").eq("id", inv.customer_id).single(),
    inv.order_id
      ? supabase.from("orders").select("id, order_number, status").eq("id", inv.order_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    inv.replaces_invoice_id
      ? supabase.from("invoices").select("id, invoice_number").eq("id", inv.replaces_invoice_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("invoices").select("id, invoice_number, status").eq("replaces_invoice_id", id).maybeSingle(),
  ]);
  if (items.error || payments.error || customer.error || !customer.data) {
    throw new Error("Could not load this invoice. Please try again.");
  }

  const paymentRows = (payments.data ?? []) as unknown as Omit<InvoicePayment, "receipt_id" | "receipt_number">[];
  const receipts = paymentRows.length
    ? (
        await supabase
          .from("receipts")
          .select("id, payment_id, receipt_number")
          .in("payment_id", paymentRows.map((p) => p.id))
      ).data ?? []
    : [];
  const receiptByPayment = new Map(receipts.map((r) => [r.payment_id, r]));

  return {
    ...inv,
    items: (items.data ?? []) as unknown as InvoiceItem[],
    payments: paymentRows.map((p) => ({
      ...p,
      receipt_id: receiptByPayment.get(p.id)?.id ?? null,
      receipt_number: receiptByPayment.get(p.id)?.receipt_number ?? null,
    })),
    customer: customer.data,
    order: (order.data as InvoiceDetail["order"]) ?? null,
    replaces: (replaces.data as InvoiceDetail["replaces"]) ?? null,
    replacedBy: (replacedBy.data as InvoiceDetail["replacedBy"]) ?? null,
  };
}

/** Invoices of one customer, newest first. */
export async function listCustomerInvoices(customerId: string) {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices_with_balance")
    .select(LIST_COLUMNS)
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load invoices. Please try again.");
  return data as unknown as Omit<InvoiceListRow, "customer">[];
}

/** The active (non-void) invoice for an order, if any. */
export async function getActiveInvoiceForOrder(orderId: string) {
  await requireBusiness();
  const supabase = await createClient();
  const { data } = await supabase
    .from("invoices_with_balance")
    .select("id, invoice_number, status, payment_status, total_amount::text, amount_paid::text, balance_due::text")
    .eq("order_id", orderId)
    .neq("status", "void")
    .maybeSingle();
  return data as { id: string; invoice_number: string | null; status: "draft" | "issued"; payment_status: PaymentStatus; total_amount: string | null; amount_paid: string; balance_due: string | null } | null;
}

/** Active customers for the invoice customer picker. */
export async function listInvoiceableCustomers() {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, full_name, phone")
    .is("archived_at", null)
    .order("full_name")
    .limit(1000);
  if (error) throw new Error("Could not load customers. Please try again.");
  return data;
}

import "server-only";

import { LAGOS_OFFSET, addDays } from "@/lib/dates";
import { notFound } from "next/navigation";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { Database, PaymentMethod } from "@/lib/supabase/database.types";
import { pageRange } from "@/lib/data/pagination";
import { searchCustomerIds } from "@/lib/data/invoices";
import { escapeLike } from "@/lib/validation/customer";
import { uuid } from "@/lib/validation/shared";

type PaymentView = Database["public"]["Views"]["payments_with_status"]["Row"];
type ReceiptRow = Database["public"]["Tables"]["receipts"]["Row"];

const COLUMNS =
  "id, invoice_id, customer_id, payment_number, amount::text, method, paid_at, transaction_reference, notes, is_reversed, reversal_reason, reversed_at, created_at";

export type PaymentListRow = Pick<
  PaymentView,
  | "id"
  | "invoice_id"
  | "customer_id"
  | "payment_number"
  | "amount"
  | "method"
  | "paid_at"
  | "transaction_reference"
  | "notes"
  | "is_reversed"
  | "reversal_reason"
  | "reversed_at"
  | "created_at"
> & {
  customer: { id: string; full_name: string } | null;
  invoice: { id: string; invoice_number: string | null } | null;
};

async function attach(rows: Omit<PaymentListRow, "customer" | "invoice">[]): Promise<PaymentListRow[]> {
  if (!rows.length) return [];
  const supabase = await createClient();
  const [customers, invoices] = await Promise.all([
    supabase.from("customers").select("id, full_name").in("id", [...new Set(rows.map((r) => r.customer_id))]),
    supabase.from("invoices").select("id, invoice_number").in("id", [...new Set(rows.map((r) => r.invoice_id))]),
  ]);
  const c = new Map((customers.data ?? []).map((x) => [x.id, x]));
  const i = new Map((invoices.data ?? []).map((x) => [x.id, x]));
  return rows.map((r) => ({ ...r, customer: c.get(r.customer_id) ?? null, invoice: i.get(r.invoice_id) ?? null }));
}

export async function listPayments(opts: {
  q: string;
  method: PaymentMethod | "";
  /** Inclusive Lagos calendar dates (YYYY-MM-DD), already validated. */
  from?: string;
  to?: string;
  page: number;
}) {
  await requireBusiness();
  const supabase = await createClient();
  const { from, to, page } = pageRange(opts.page);

  let query = supabase
    .from("payments_with_status")
    .select(COLUMNS, { count: "exact" })
    .order("paid_at", { ascending: false })
    .range(from, to);
  if (opts.method) query = query.eq("method", opts.method);
  // paid_at is a timestamp; whole Lagos days are [day 00:00 +01:00, next day 00:00 +01:00)
  if (opts.from) query = query.gte("paid_at", `${opts.from}T00:00:00${LAGOS_OFFSET}`);
  if (opts.to) query = query.lt("paid_at", `${addDays(opts.to, 1)}T00:00:00${LAGOS_OFFSET}`);
  if (opts.q) {
    const ids = await searchCustomerIds(opts.q);
    const like = `%${escapeLike(opts.q)}%`;
    query = ids.length
      ? query.or(`payment_number.ilike.${like},transaction_reference.ilike.${like},customer_id.in.(${ids.join(",")})`)
      : query.or(`payment_number.ilike.${like},transaction_reference.ilike.${like}`);
  }

  const { data, error, count } = await query;
  if (error) throw new Error("Could not load payments. Please try again.");
  return {
    payments: await attach(data as unknown as Omit<PaymentListRow, "customer" | "invoice">[]),
    total: count ?? 0,
    page,
  };
}

export async function listCustomerPayments(customerId: string) {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments_with_status")
    .select(COLUMNS)
    .eq("customer_id", customerId)
    .order("paid_at", { ascending: false });
  if (error) throw new Error("Could not load payments. Please try again.");
  return attach(data as unknown as Omit<PaymentListRow, "customer" | "invoice">[]);
}

export type ReceiptView = Omit<ReceiptRow, "business_id"> & { is_reversed: boolean; reversal_reason: string | null; reversed_at: string | null };

export type PaymentDetail = PaymentListRow & { receipt: ReceiptView | null };

const RECEIPT_COLUMNS =
  "id, payment_id, receipt_number, issued_at, business_snapshot, customer_snapshot, invoice_number, invoice_total::text, amount::text, method, paid_at, total_paid_to_date::text, balance_after::text";

export async function getPayment(id: string): Promise<PaymentDetail> {
  if (!uuid.safeParse(id).success) notFound();
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase.from("payments_with_status").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load this payment. Please try again.");
  if (!data) notFound();
  const [payment] = await attach([data as unknown as Omit<PaymentListRow, "customer" | "invoice">]);
  const { data: receipt } = await supabase.from("receipts").select(RECEIPT_COLUMNS).eq("payment_id", id).maybeSingle();
  return {
    ...payment,
    receipt: receipt
      ? {
          ...(receipt as unknown as Omit<ReceiptView, "is_reversed" | "reversal_reason" | "reversed_at">),
          is_reversed: payment.is_reversed,
          reversal_reason: payment.reversal_reason,
          reversed_at: payment.reversed_at,
        }
      : null,
  };
}

/** A receipt with its payment's reversal status (for the PDF). */
export async function getReceipt(id: string): Promise<ReceiptView> {
  if (!uuid.safeParse(id).success) notFound();
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase.from("receipts").select(RECEIPT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load this receipt. Please try again.");
  if (!data) notFound();
  const receipt = data as unknown as Omit<ReceiptView, "is_reversed" | "reversal_reason" | "reversed_at">;
  const { data: status } = await supabase
    .from("payments_with_status")
    .select("is_reversed, reversal_reason, reversed_at")
    .eq("id", receipt.payment_id)
    .single();
  return {
    ...receipt,
    is_reversed: Boolean(status?.is_reversed),
    reversal_reason: status?.reversal_reason ?? null,
    reversed_at: status?.reversed_at ?? null,
  };
}

/** Exact outstanding totals for one customer (computed in the database). */
export async function getCustomerBalance(customerId: string) {
  await requireBusiness();
  const supabase = await createClient();
  const { data } = await supabase
    .from("customer_balances")
    .select("total_invoiced::text, total_paid::text, balance_due::text, open_invoices, overdue_invoices")
    .eq("customer_id", customerId)
    .maybeSingle();
  return (
    (data as unknown as {
      total_invoiced: string;
      total_paid: string;
      balance_due: string;
      open_invoices: number;
      overdue_invoices: number;
    } | null) ?? { total_invoiced: "0", total_paid: "0", balance_due: "0", open_invoices: 0, overdue_invoices: 0 }
  );
}

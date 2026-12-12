import "server-only";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { Database, OrderStatus, PaymentMethod, PaymentStatus } from "@/lib/supabase/database.types";
import { addDays } from "@/lib/dates";
import { sortActivity } from "@/lib/dashboard/activity";
import { koboToDecimalString, parseNairaToKobo } from "@/lib/money";

export type DashboardSummary = Database["public"]["Functions"]["dashboard_summary"]["Returns"][number];

/** Counts and outstanding balances, calculated in the database (RLS applies). */
export async function getDashboardSummary(): Promise<DashboardSummary> {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_summary").single();
  if (error || !data) throw new Error("Could not load the dashboard. Please try again.");
  return data as DashboardSummary;
}

const OPEN_STATUSES: OrderStatus[] = ["pending", "in_progress", "completed"];
const LIST_LIMIT = 8;

export type UpcomingDelivery = {
  id: string;
  order_number: string;
  customer_id: string;
  expected_delivery_date: string;
  status: OrderStatus;
  customer: { id: string; full_name: string } | null;
};

async function customerNames(ids: string[]) {
  if (!ids.length) return new Map<string, { id: string; full_name: string }>();
  const supabase = await createClient();
  const { data } = await supabase.from("customers").select("id, full_name").in("id", [...new Set(ids)]);
  return new Map((data ?? []).map((c) => [c.id, c]));
}

/**
 * Orders still to be delivered that are overdue or due within the next 7 days
 * (same rule as the dashboard counts and the Orders "due" filters).
 */
export async function listUpcomingDeliveries(today: string): Promise<UpcomingDelivery[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select("id, order_number, customer_id, expected_delivery_date, status")
    .in("status", OPEN_STATUSES)
    .not("expected_delivery_date", "is", null)
    .lte("expected_delivery_date", addDays(today, 7))
    .order("expected_delivery_date", { ascending: true })
    .order("order_number", { ascending: true })
    .limit(LIST_LIMIT);
  if (error) throw new Error("Could not load upcoming deliveries.");
  const rows = (data ?? []) as Omit<UpcomingDelivery, "customer">[];
  const names = await customerNames(rows.map((r) => r.customer_id));
  return rows.map((r) => ({ ...r, customer: names.get(r.customer_id) ?? null }));
}

export type ActivityItem =
  | {
      kind: "order";
      id: string;
      at: string;
      number: string;
      status: OrderStatus;
      amount: string;
      customer: { id: string; full_name: string } | null;
    }
  | {
      kind: "invoice";
      id: string;
      at: string;
      number: string | null;
      paymentStatus: PaymentStatus;
      amount: string | null;
      customer: { id: string; full_name: string } | null;
    }
  | {
      kind: "payment";
      id: string;
      at: string;
      number: string;
      method: PaymentMethod;
      amount: string;
      reversed: boolean;
      customer: { id: string; full_name: string } | null;
    };

/**
 * The latest orders, invoices and payments merged into one timeline.
 * Built from existing records; there is no separate activity log.
 */
export async function listRecentActivity(): Promise<ActivityItem[]> {
  const supabase = await createClient();
  const [orders, invoices, payments] = await Promise.all([
    supabase
      .from("orders_with_totals")
      .select("id, order_number, customer_id, status, total_amount::text, created_at")
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    supabase
      .from("invoices_with_balance")
      .select("id, invoice_number, customer_id, payment_status, total_amount::text, created_at, issued_at")
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    supabase
      .from("payments_with_status")
      .select("id, payment_number, customer_id, method, amount::text, paid_at, created_at, is_reversed")
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
  ]);
  if (orders.error || invoices.error || payments.error) throw new Error("Could not load recent activity.");

  type O = { id: string; order_number: string; customer_id: string; status: OrderStatus; total_amount: string; created_at: string };
  type I = {
    id: string;
    invoice_number: string | null;
    customer_id: string;
    payment_status: PaymentStatus;
    total_amount: string | null;
    created_at: string;
    issued_at: string | null;
  };
  type P = {
    id: string;
    payment_number: string;
    customer_id: string;
    method: PaymentMethod;
    amount: string;
    paid_at: string;
    created_at: string;
    is_reversed: boolean;
  };
  const o = (orders.data ?? []) as unknown as O[];
  const i = (invoices.data ?? []) as unknown as I[];
  const p = (payments.data ?? []) as unknown as P[];

  const names = await customerNames([...o, ...i, ...p].map((r) => r.customer_id));
  const items: ActivityItem[] = [
    ...o.map((r) => ({
      kind: "order" as const,
      id: r.id,
      at: r.created_at,
      number: r.order_number,
      status: r.status,
      amount: r.total_amount,
      customer: names.get(r.customer_id) ?? null,
    })),
    ...i.map((r) => ({
      kind: "invoice" as const,
      id: r.id,
      at: r.issued_at ?? r.created_at,
      number: r.invoice_number,
      paymentStatus: r.payment_status,
      amount: r.total_amount,
      customer: names.get(r.customer_id) ?? null,
    })),
    ...p.map((r) => ({
      kind: "payment" as const,
      id: r.id,
      at: r.created_at,
      number: r.payment_number,
      method: r.method,
      amount: r.amount,
      reversed: r.is_reversed,
      customer: names.get(r.customer_id) ?? null,
    })),
  ];
  return sortActivity(items).slice(0, LIST_LIMIT);
}

/**
 * Billed and collected on the invoices that still have money owed: the
 * length and the pulled-out part of the dashboard's tape measure.
 * Summed in exact kobo; read in batches because Supabase caps rows per request.
 */
export async function getOpenInvoiceTotals(): Promise<{ billed: string; collected: string }> {
  const supabase = await createClient();
  let billed = 0n;
  let collected = 0n;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("invoices_with_balance")
      .select("total_amount::text, amount_paid::text")
      .eq("status", "issued")
      .gt("balance_due", 0)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error("Could not load the dashboard. Please try again.");
    const rows = (data ?? []) as unknown as { total_amount: string | null; amount_paid: string | null }[];
    for (const r of rows) {
      billed += parseNairaToKobo(r.total_amount ?? "0") ?? 0n;
      collected += parseNairaToKobo(r.amount_paid ?? "0") ?? 0n;
    }
    if (rows.length < 1000) break;
  }
  return { billed: koboToDecimalString(billed), collected: koboToDecimalString(collected) };
}

import "server-only";
import { notFound } from "next/navigation";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/lib/supabase/database.types";
import { addDays, todayInLagos } from "@/lib/dates";
import { pageRange } from "@/lib/data/pagination";
import { getMeasurementProfile, type MeasurementProfile } from "@/lib/data/measurements";
import { escapeLike, phoneDigits } from "@/lib/validation/customer";
import { uuid } from "@/lib/validation/shared";

export type OrderDueFilter = "" | "overdue" | "week" | "today";

const ORDER_LIST_COLUMNS =
  "id, order_number, customer_id, measurement_profile_id, order_date, expected_delivery_date, status, total_amount::text, item_count, created_at";

export type OrderListRow = {
  id: string;
  order_number: string;
  customer_id: string;
  measurement_profile_id: string | null;
  order_date: string;
  expected_delivery_date: string | null;
  status: OrderStatus;
  total_amount: string;
  item_count: number;
  created_at: string;
  customer: { id: string; full_name: string; phone: string | null } | null;
};

async function attachCustomers<T extends { customer_id: string }>(rows: T[]) {
  const ids = [...new Set(rows.map((r) => r.customer_id))];
  if (ids.length === 0) return rows.map((r) => ({ ...r, customer: null }));
  const supabase = await createClient();
  const { data } = await supabase.from("customers").select("id, full_name, phone").in("id", ids);
  const byId = new Map((data ?? []).map((c) => [c.id, c]));
  return rows.map((r) => ({ ...r, customer: byId.get(r.customer_id) ?? null }));
}

export async function listOrders(opts: {
  q: string;
  status: OrderStatus | "" | "open" | "active";
  due: OrderDueFilter;
  page: number;
}) {
  await requireBusiness();
  const supabase = await createClient();
  const { from, to, page } = pageRange(opts.page);
  const today = todayInLagos();

  let query = supabase
    .from("orders_with_totals")
    .select(ORDER_LIST_COLUMNS, { count: "exact" })
    .range(from, to);

  if (opts.status === "open") query = query.in("status", ["pending", "in_progress", "completed"]);
  else if (opts.status === "active") query = query.in("status", ["pending", "in_progress"]);
  else if (opts.status) query = query.eq("status", opts.status);

  if (opts.due) {
    // Deliveries still to be made: not yet delivered or cancelled
    query = query.in("status", ["pending", "in_progress", "completed"]);
    if (opts.due === "overdue") query = query.lt("expected_delivery_date", today);
    if (opts.due === "today") query = query.eq("expected_delivery_date", today);
    if (opts.due === "week") {
      query = query.gte("expected_delivery_date", today).lte("expected_delivery_date", addDays(today, 7));
    }
    query = query.order("expected_delivery_date", { ascending: true });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  if (opts.q) {
    // Match order number, or customers by name/phone
    const digits = phoneDigits(opts.q);
    let customerQuery = supabase.from("customers").select("id").limit(200);
    customerQuery = digits.length >= 3
      ? customerQuery.or(`full_name.ilike.%${escapeLike(opts.q)}%,phone_digits.like.%${digits}%`)
      : customerQuery.ilike("full_name", `%${escapeLike(opts.q)}%`);
    const { data: matches } = await customerQuery;
    const ids = (matches ?? []).map((c) => c.id);
    query = ids.length
      ? query.or(`order_number.ilike.%${escapeLike(opts.q)}%,customer_id.in.(${ids.join(",")})`)
      : query.ilike("order_number", `%${escapeLike(opts.q)}%`);
  }

  const { data, error, count } = await query;
  if (error) throw new Error("Could not load orders. Please try again.");
  const rows = await attachCustomers(data as unknown as Omit<OrderListRow, "customer">[]);
  return { orders: rows as OrderListRow[], total: count ?? 0, page, today };
}

export async function listCustomerOrders(customerId: string) {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders_with_totals")
    .select(ORDER_LIST_COLUMNS)
    .eq("customer_id", customerId)
    .order("order_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load orders. Please try again.");
  return data as unknown as Omit<OrderListRow, "customer">[];
}

export type OrderItem = {
  id: string;
  position: number;
  category: string;
  description: string | null;
  quantity: number;
  unit_price: string;
  line_total: string;
  style_id: string | null;
  garment_id: string | null;
  style_name: string | null;
  garment_name: string | null;
};

export type OrderDetail = {
  id: string;
  order_number: string;
  customer_id: string;
  measurement_profile_id: string | null;
  order_date: string;
  expected_delivery_date: string | null;
  status: OrderStatus;
  notes: string | null;
  status_changed_at: string;
  completed_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  total_amount: string;
  item_count: number;
  items: OrderItem[];
  customer: { id: string; full_name: string; phone: string | null; email: string | null; archived_at: string | null };
  measurementProfile: MeasurementProfile | null;
};

export async function getOrder(id: string): Promise<OrderDetail> {
  if (!uuid.safeParse(id).success) notFound();
  await requireBusiness();
  const supabase = await createClient();

  const { data: order, error } = await supabase
    .from("orders_with_totals")
    .select(
      "id, order_number, customer_id, measurement_profile_id, order_date, expected_delivery_date, status, notes, status_changed_at, completed_at, delivered_at, cancelled_at, created_at, updated_at, total_amount::text, item_count",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Could not load this order. Please try again.");
  if (!order) notFound();

  const [{ data: items, error: itemsError }, { data: customer, error: customerError }] =
    await Promise.all([
      supabase
        .from("order_items")
        .select("id, position, category, description, quantity, unit_price::text, line_total::text, style_id, garment_id, style_name, garment_name")
        .eq("order_id", id)
        .order("position"),
      supabase
        .from("customers")
        .select("id, full_name, phone, email, archived_at")
        .eq("id", order.customer_id)
        .single(),
    ]);
  if (itemsError || customerError || !customer) {
    throw new Error("Could not load this order. Please try again.");
  }

  const measurementProfile = order.measurement_profile_id
    ? await getMeasurementProfile(order.measurement_profile_id)
    : null;

  return {
    ...(order as unknown as Omit<OrderDetail, "items" | "customer" | "measurementProfile">),
    items: items as unknown as OrderItem[],
    customer,
    measurementProfile,
  };
}

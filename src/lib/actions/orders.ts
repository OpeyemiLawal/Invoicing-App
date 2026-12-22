"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { listMeasurementProfiles } from "@/lib/data/measurements";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import { dbErrorMessage } from "@/lib/actions/db-errors";
import { isOrderStatus, ORDER_STATUS_LABELS } from "@/lib/orders/status";
import { orderSchema, toOrderItemsPayload, type OrderFormValues } from "@/lib/validation/order";
import { uuid } from "@/lib/validation/shared";

/**
 * Every order has an invoice from the start. create_order() makes the draft
 * itself; if the database didn't (the auto-invoice migration isn't applied
 * yet), make it here so nobody has to do it by hand. The order is already
 * saved, so a failure is only logged: the order page still offers the button.
 */
async function ensureDraftInvoice(orderId: string) {
  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("invoices")
    .select("id")
    .eq("order_id", orderId)
    .limit(1);
  if (!readError && existing.length > 0) return;

  const { error } = await supabase.rpc("create_invoice_from_order", {
    p_order_id: orderId,
    p_client_request_id: null,
  });
  // 23505: the order already has its invoice.
  if (error && error.code !== "23505") {
    console.error("[auto invoice] order saved without a draft invoice", { orderId, code: error.code, message: error.message });
  }
}

/**
 * @param clientRequestId one id per form submission attempt; the database
 *   returns the same order if it arrives twice (double click, retry).
 */
export async function createOrder(
  input: OrderFormValues,
  clientRequestId?: string,
): Promise<ActionResult> {
  await requireBusiness();
  const requestId = clientRequestId && uuid.safeParse(clientRequestId).success ? clientRequestId : null;
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  const supabase = await createClient();
  const { data: orderId, error } = await supabase.rpc("create_order", {
    p_customer_id: v.customerId,
    p_measurement_profile_id: v.measurementProfileId,
    p_order_date: v.orderDate,
    p_expected_delivery_date: v.expectedDeliveryDate,
    p_notes: v.notes,
    p_items: toOrderItemsPayload(v.items),
    p_client_request_id: requestId,
  });
  if (error || !orderId) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't create this order. Please try again.") };
  }

  await ensureDraftInvoice(orderId);

  revalidatePath("/orders");
  revalidatePath("/invoices");
  revalidatePath(`/customers/${v.customerId}`);
  redirect(`/orders/${orderId}?created=1`);
}

export async function updateOrder(orderId: string, input: OrderFormValues): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(orderId).success) return { ok: false, error: "Order not found." };
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_order", {
    p_order_id: orderId,
    p_measurement_profile_id: v.measurementProfileId,
    p_order_date: v.orderDate,
    p_expected_delivery_date: v.expectedDeliveryDate,
    p_notes: v.notes,
    p_items: toOrderItemsPayload(v.items),
  });
  if (error) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't save this order. Please try again.") };
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  revalidatePath(`/customers/${v.customerId}`);
  redirect(`/orders/${orderId}?saved=1`);
}

export async function changeOrderStatus(orderId: string, status: string): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(orderId).success) return { ok: false, error: "Order not found." };
  if (!isOrderStatus(status)) return { ok: false, error: "Unknown status." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_order_status", { p_order_id: orderId, p_status: status });
  if (error) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't update the status. Please try again.") };
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  return { ok: true, message: `Order marked as ${ORDER_STATUS_LABELS[status]}.` };
}

/** Measurement sets for the order form's picker when the customer changes. */
export async function getMeasurementOptions(customerId: string) {
  await requireBusiness();
  if (!uuid.safeParse(customerId).success) return [];
  const profiles = await listMeasurementProfiles(customerId);
  return profiles.map((p) => ({
    id: p.id,
    measured_on: p.measured_on,
    notes: p.notes,
    valueCount: p.values.length,
  }));
}

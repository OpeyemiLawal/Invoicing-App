"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import { dbErrorMessage } from "@/lib/actions/db-errors";
import {
  invoiceDraftSchema,
  reasonSchema,
  toInvoiceItemsPayload,
  type InvoiceDraftFormValues,
} from "@/lib/validation/invoice";
import { normaliseNairaInput } from "@/lib/money";
import { uuid } from "@/lib/validation/shared";

const validId = (id: string | undefined) => (id && uuid.safeParse(id).success ? id : null);

function revalidateInvoice(id: string, customerId?: string) {
  revalidatePath("/invoices");
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/payments");
  // Order pages show their invoice's status and actions.
  revalidatePath("/(app)/orders/[id]", "page");
  if (customerId) revalidatePath(`/customers/${customerId}`);
}

export async function createInvoiceDraft(
  input: InvoiceDraftFormValues,
  clientRequestId?: string,
): Promise<ActionResult> {
  await requireBusiness();
  const parsed = invoiceDraftSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_invoice_draft", {
    p_customer_id: v.customerId,
    p_issue_date: v.issueDate,
    p_due_date: v.dueDate,
    p_discount: normaliseNairaInput(v.discount) ?? "0",
    p_notes: v.notes,
    p_items: toInvoiceItemsPayload(v.items),
    p_client_request_id: validId(clientRequestId),
  });
  if (error || !id) return { ok: false, error: dbErrorMessage(error, "We couldn't save this invoice. Please try again.") };

  revalidateInvoice(id, v.customerId);
  redirect(`/invoices/${id}?drafted=1`);
}

export async function createInvoiceFromOrder(orderId: string, clientRequestId?: string): Promise<ActionResult> {
  await requireBusiness();
  if (!validId(orderId)) return { ok: false, error: "Order not found." };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_invoice_from_order", {
    p_order_id: orderId,
    p_client_request_id: validId(clientRequestId),
  });
  if (error || !id) {
    if (error?.code === "23505") return { ok: false, error: "This order already has an invoice." };
    return { ok: false, error: dbErrorMessage(error, "We couldn't create the invoice. Please try again.") };
  }

  revalidatePath(`/orders/${orderId}`);
  revalidateInvoice(id);
  redirect(`/invoices/${id}/edit?fromOrder=1`);
}

export async function updateInvoiceDraft(invoiceId: string, input: InvoiceDraftFormValues): Promise<ActionResult> {
  await requireBusiness();
  if (!validId(invoiceId)) return { ok: false, error: "Invoice not found." };
  const parsed = invoiceDraftSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_invoice_draft", {
    p_invoice_id: invoiceId,
    p_issue_date: v.issueDate,
    p_due_date: v.dueDate,
    p_discount: normaliseNairaInput(v.discount) ?? "0",
    p_notes: v.notes,
    p_items: toInvoiceItemsPayload(v.items),
  });
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't save this draft. Please try again.") };

  revalidateInvoice(invoiceId, v.customerId);
  redirect(`/invoices/${invoiceId}?saved=1`);
}

export async function discardInvoiceDraft(invoiceId: string): Promise<ActionResult> {
  await requireBusiness();
  if (!validId(invoiceId)) return { ok: false, error: "Invoice not found." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("discard_invoice_draft", { p_invoice_id: invoiceId });
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't discard this draft. Please try again.") };
  revalidatePath("/invoices");
  redirect("/invoices?discarded=1");
}

export async function issueInvoice(invoiceId: string): Promise<ActionResult> {
  await requireBusiness();
  if (!validId(invoiceId)) return { ok: false, error: "Invoice not found." };
  const supabase = await createClient();
  const { data: number, error } = await supabase.rpc("issue_invoice", { p_invoice_id: invoiceId });
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't issue this invoice. Please try again.") };
  revalidateInvoice(invoiceId);
  return { ok: true, message: `Invoice ${number} issued.` };
}

export async function voidInvoice(invoiceId: string, reason: string): Promise<ActionResult> {
  await requireBusiness();
  if (!validId(invoiceId)) return { ok: false, error: "Invoice not found." };
  const parsed = reasonSchema.safeParse(reason);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_invoice", { p_invoice_id: invoiceId, p_reason: parsed.data });
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't void this invoice. Please try again.") };
  revalidateInvoice(invoiceId);
  return { ok: true, message: "Invoice voided. It stays in your records." };
}

export async function createReplacementDraft(voidedInvoiceId: string, clientRequestId?: string): Promise<ActionResult> {
  await requireBusiness();
  if (!validId(voidedInvoiceId)) return { ok: false, error: "Invoice not found." };
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_replacement_draft", {
    p_voided_invoice_id: voidedInvoiceId,
    p_client_request_id: validId(clientRequestId),
  });
  if (error || !id) return { ok: false, error: dbErrorMessage(error, "We couldn't create the replacement. Please try again.") };
  revalidatePath("/invoices");
  redirect(`/invoices/${id}/edit?replacement=1`);
}

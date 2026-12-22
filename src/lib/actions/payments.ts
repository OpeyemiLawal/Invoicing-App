"use server";

import { revalidatePath } from "next/cache";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import { dbErrorMessage } from "@/lib/actions/db-errors";
import { lagosLocalToIso } from "@/lib/dates";
import { normaliseNairaInput } from "@/lib/money";
import { paymentSchema, reasonSchema, type PaymentFormValues } from "@/lib/validation/invoice";
import { uuid } from "@/lib/validation/shared";

/**
 * Records a payment. The database creates the payment and its receipt in one
 * transaction, locks the invoice, rejects overpayment and returns the same
 * result if the same request id arrives twice.
 */
export async function recordPayment(
  invoiceId: string,
  input: PaymentFormValues,
  clientRequestId: string,
): Promise<ActionResult<{ paymentId: string; receiptId: string }>> {
  await requireBusiness();
  if (!uuid.safeParse(invoiceId).success) return { ok: false, error: "Invoice not found." };
  if (!uuid.safeParse(clientRequestId).success) return { ok: false, error: "Please reload the page and try again." };
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_payment", {
    p_invoice_id: invoiceId,
    p_amount: normaliseNairaInput(v.amount) ?? "",
    p_method: v.method,
    p_paid_at: lagosLocalToIso(v.paidAt),
    p_transaction_reference: v.reference,
    p_notes: v.notes,
    p_client_request_id: clientRequestId,
  });
  if (error || !data) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't record this payment. Please try again.") };
  }

  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");
  revalidatePath("/payments");
  // Payments can be recorded from the order page too.
  revalidatePath("/(app)/orders/[id]", "page");
  return {
    ok: true,
    message: "Payment recorded and receipt created.",
    data: { paymentId: data.payment_id, receiptId: data.receipt_id },
  };
}

export async function reversePayment(paymentId: string, reason: string): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(paymentId).success) return { ok: false, error: "Payment not found." };
  const parsed = reasonSchema.safeParse(reason);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_payment", { p_payment_id: paymentId, p_reason: parsed.data });
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't reverse this payment. Please try again.") };

  revalidatePath("/payments");
  revalidatePath(`/payments/${paymentId}`);
  revalidatePath("/invoices");
  return { ok: true, message: "Payment reversed. The invoice balance has been restored." };
}

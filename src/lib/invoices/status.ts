import type { PaymentMethod, PaymentStatus } from "@/lib/supabase/database.types";

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  draft: "Draft",
  void: "Void",
  unpaid: "Unpaid",
  partially_paid: "Partially Paid",
  paid: "Paid",
  overdue: "Overdue",
};

/** Filters on the invoices list (statuses are calculated in the database). */
export const INVOICE_FILTERS: PaymentStatus[] = ["unpaid", "partially_paid", "overdue", "paid", "draft", "void"];

export function isPaymentStatus(value: string): value is PaymentStatus {
  return value in PAYMENT_STATUS_LABELS;
}

export const PAYMENT_METHODS: PaymentMethod[] = ["cash", "bank_transfer", "pos"];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  pos: "POS",
};

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as string[]).includes(value);
}

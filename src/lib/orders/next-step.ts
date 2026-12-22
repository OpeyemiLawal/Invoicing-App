import type { OrderStatus } from "@/lib/supabase/database.types";
import { isZeroAmount } from "@/lib/money";

/** The parts of an order's invoice that decide what to do next. */
export type OrderInvoiceState = { status: "draft" | "issued"; balance_due: string | null } | null;

export type NextStep = {
  /** Which side of the order the step is on; that side gets the main button. */
  area: "work" | "payment" | null;
  title: string;
  detail: string;
};

/**
 * The one thing to do next on an order. It is only advice: every other allowed
 * action stays available, and the database still enforces the real rules.
 */
export function nextOrderStep(status: OrderStatus, invoice: OrderInvoiceState): NextStep {
  if (status === "cancelled") {
    return { area: null, title: "Order cancelled", detail: "It stays in your records. Nothing more to do." };
  }
  if (!invoice) {
    return { area: "payment", title: "Create the invoice", detail: "This order doesn't have an invoice yet." };
  }
  if (invoice.status === "draft") {
    return {
      area: "payment",
      title: "Issue the invoice",
      detail: "Check the items and prices first. Once issued, you can share it and record payments.",
    };
  }
  if (status === "pending") {
    return { area: "work", title: "Start the work", detail: "The invoice is issued. A deposit can be recorded at any time." };
  }
  if (status === "in_progress") {
    return { area: "work", title: "Finish the work", detail: "Mark the order completed when every item is ready." };
  }

  const owing = invoice.balance_due !== null && !isZeroAmount(invoice.balance_due);
  if (owing) {
    return {
      area: "payment",
      title: "Collect the balance",
      detail: status === "delivered" ? "The order is delivered but not fully paid." : "The order is ready. Collect what is left before handing it over.",
    };
  }
  if (status === "completed") {
    return { area: "work", title: "Deliver the order", detail: "It is ready and fully paid." };
  }
  return { area: null, title: "All done", detail: "Delivered and fully paid." };
}

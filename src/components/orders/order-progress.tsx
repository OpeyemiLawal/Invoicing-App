import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatNaira } from "@/lib/format";
import { isZeroAmount, percentCollected } from "@/lib/money";
import { nextOrderStep } from "@/lib/orders/next-step";
import { ORDER_STATUS_LABELS } from "@/lib/orders/status";
import type { OrderStatus, PaymentStatus } from "@/lib/supabase/database.types";
import { CreateInvoiceFromOrderButton } from "@/components/invoices/create-invoice-button";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { InvoiceStatusBadge } from "@/components/invoices/invoice-status-badge";
import { OrderStatusActions } from "@/components/orders/order-status-actions";
import { TapeMeasure } from "@/components/tape-measure";
import { Button } from "@/components/ui/button";

export type OrderInvoiceSummary = {
  id: string;
  invoice_number: string | null;
  status: "draft" | "issued";
  payment_status: PaymentStatus;
  total_amount: string | null;
  amount_paid: string;
  balance_due: string | null;
};

const STEPS: OrderStatus[] = ["pending", "in_progress", "completed", "delivered"];

/** Where an order stands (work and payment) and the one thing to do next. */
export function OrderProgress({
  orderId,
  status,
  orderTotal,
  invoice,
}: {
  orderId: string;
  status: OrderStatus;
  orderTotal: string;
  invoice: OrderInvoiceSummary | null;
}) {
  const next = nextOrderStep(status, invoice);
  const cancelled = status === "cancelled";

  return (
    <section aria-label="Order progress" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-start gap-3 border-b bg-accent px-5 py-4 text-accent-foreground sm:px-6">
        {next.area ? (
          <ArrowRight className="mt-0.5 size-5 shrink-0" aria-hidden />
        ) : (
          !cancelled && <Check className="mt-0.5 size-5 shrink-0" aria-hidden />
        )}
        <div>
          <h2 className="font-semibold">
            {next.area && <span className="font-normal">Next: </span>}
            {next.title}
          </h2>
          <p className="text-sm">{next.detail}</p>
        </div>
      </div>

      <div className="grid divide-y md:grid-cols-2 md:divide-x md:divide-y-0">
        <div className="flex flex-col gap-5 p-5 sm:p-6">
          <h3 className="text-sm font-medium text-muted-foreground">Work</h3>
          {cancelled ? <p className="text-sm">This order was cancelled.</p> : <WorkSteps status={status} />}
          <div className="mt-auto empty:hidden">
            <OrderStatusActions orderId={orderId} status={status} emphasised={next.area === "work"} />
          </div>
        </div>

        <div className="flex flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium text-muted-foreground">Payment</h3>
            {invoice && (
              <>
                <Link
                  href={`/invoices/${invoice.id}`}
                  className="text-sm font-medium underline-offset-4 hover:underline"
                >
                  {invoice.invoice_number ?? "Draft invoice"}
                </Link>
                <InvoiceStatusBadge status={invoice.payment_status} />
              </>
            )}
          </div>

          <PaymentSummary invoice={invoice} orderTotal={orderTotal} cancelled={cancelled} />

          <div className="mt-auto flex flex-wrap gap-2 empty:hidden">
            {invoice ? (
              <>
                <InvoiceActions
                  compact
                  emphasised={next.area === "payment"}
                  invoiceId={invoice.id}
                  status={invoice.status}
                  balanceDue={invoice.balance_due}
                  amountPaid={invoice.amount_paid}
                  hasReplacement={false}
                />
                {invoice.status === "issued" && (
                  <Button asChild variant="outline">
                    <Link href={`/invoices/${invoice.id}`}>View and share</Link>
                  </Button>
                )}
              </>
            ) : (
              !cancelled && <CreateInvoiceFromOrderButton orderId={orderId} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function WorkSteps({ status }: { status: OrderStatus }) {
  const current = STEPS.indexOf(status);
  return (
    <ol className="isolate grid grid-cols-4">
      {STEPS.map((step, index) => {
        // Delivered is the end of the line, so it counts as done once reached.
        const done = index < current || status === "delivered";
        const active = index === current;
        return (
          <li key={step} aria-current={active ? "step" : undefined} className="relative grid justify-items-center gap-2 text-center">
            {index > 0 && (
              <span
                aria-hidden
                className={cn("absolute top-3 right-1/2 h-0.5 w-full", index <= current ? "bg-primary" : "bg-border")}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "relative z-10 grid size-6 place-items-center rounded-full border-2 bg-card",
                done && "border-primary bg-primary text-primary-foreground",
                active && !done && "border-primary",
              )}
            >
              {done ? <Check className="size-3.5" /> : active && <span className="size-2 rounded-full bg-primary" />}
            </span>
            <span className={cn("text-xs", active ? "font-semibold" : "text-muted-foreground")}>
              {ORDER_STATUS_LABELS[step]}
              {done && !active && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function PaymentSummary({
  invoice,
  orderTotal,
  cancelled,
}: {
  invoice: OrderInvoiceSummary | null;
  orderTotal: string;
  cancelled: boolean;
}) {
  if (!invoice) {
    return (
      <p className="text-sm">
        {cancelled ? "Cancelled orders can't be invoiced." : "No invoice yet. Create one from this order's items."}
      </p>
    );
  }
  if (invoice.status === "draft" || invoice.total_amount === null || invoice.balance_due === null) {
    return (
      <div>
        <p className="type-display text-3xl">{formatNaira(orderTotal)}</p>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Order total, before any discount. The draft follows this order until you issue it.
        </p>
      </div>
    );
  }
  const settled = isZeroAmount(invoice.balance_due);
  const progress = `${formatNaira(invoice.amount_paid)} of ${formatNaira(invoice.total_amount)} paid`;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <p className="type-display text-3xl">
          {formatNaira(settled ? invoice.total_amount : invoice.balance_due)}{" "}
          <span className="font-sans text-sm font-normal tracking-normal text-muted-foreground [font-stretch:100%]">
            {settled ? "paid in full" : "left to pay"}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">{progress}</p>
      </div>
      <TapeMeasure percent={percentCollected(invoice.amount_paid, invoice.total_amount)} label={progress} size="sm" />
    </div>
  );
}

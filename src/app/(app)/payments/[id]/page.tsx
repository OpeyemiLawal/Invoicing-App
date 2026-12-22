import Link from "next/link";
import type { Metadata } from "next";

import { getPayment } from "@/lib/data/payments";
import { formatDateTime, formatNaira } from "@/lib/format";
import { isZeroAmount } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/invoices/status";
import { RECEIPT_THANKS, RECEIPT_WELCOME_BACK } from "@/lib/receipt-message";
import { DocumentActions } from "@/components/documents/document-actions";
import { ReversedBadge } from "@/components/invoices/invoice-status-badge";
import { ReversePaymentButton } from "@/components/payments/reverse-payment-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Payment" };

function Row({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-b-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={`text-right text-sm tabular-nums ${strong ? "font-semibold" : ""}`}>{children}</span>
    </div>
  );
}

export default async function PaymentPage({ params }: PageProps<"/payments/[id]">) {
  const { id } = await params;
  const p = await getPayment(id);
  const r = p.receipt;

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="type-display text-[2.5rem] sm:text-5xl">{p.payment_number}</h1>
          {p.is_reversed && <ReversedBadge />}
        </div>
        <p className="text-sm text-muted-foreground">
          {formatNaira(p.amount)} · {PAYMENT_METHOD_LABELS[p.method]} · {formatDateTime(p.paid_at)}
          {p.invoice && (
            <>
              {" · "}
              <Link href={`/invoices/${p.invoice.id}`} className="underline-offset-4 hover:underline">
                Invoice {p.invoice.invoice_number}
              </Link>
            </>
          )}
        </p>
        {!p.is_reversed && (
          <div>
            <ReversePaymentButton paymentId={p.id} amount={p.amount} paymentNumber={p.payment_number} />
          </div>
        )}
      </div>

      {p.is_reversed && (
        <div role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">
            Reversed {p.reversed_at ? formatDateTime(p.reversed_at) : ""}. It no longer counts towards the invoice.
          </p>
          <p>Reason: {p.reversal_reason}</p>
        </div>
      )}

      {r ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              Receipt {r.receipt_number}
              {r.is_reversed && <ReversedBadge />}
            </CardTitle>
            <CardDescription>
              Issued {formatDateTime(r.issued_at)} by {r.business_snapshot.name}. Figures are as at this payment.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <div className="rounded-lg bg-muted/60 p-4">
              <p className="text-xs tracking-wide text-muted-foreground uppercase">Amount received</p>
              <p className={`text-2xl font-semibold tabular-nums ${r.is_reversed ? "line-through" : ""}`}>{formatNaira(r.amount)}</p>
              <p className="text-sm text-muted-foreground">from {r.customer_snapshot.name}</p>
            </div>
            <div>
              <Row label="Payment reference">{p.payment_number}</Row>
              {p.transaction_reference && <Row label="Bank / POS reference">{p.transaction_reference}</Row>}
              <Row label="Method">{PAYMENT_METHOD_LABELS[r.method]}</Row>
              <Row label="For invoice">{r.invoice_number}</Row>
              <Row label="Invoice total">{formatNaira(r.invoice_total)}</Row>
              <Row label="Total paid to date">{formatNaira(r.total_paid_to_date)}</Row>
              <Row label="Balance after this payment" strong>{formatNaira(r.balance_after)}</Row>
            </div>
            <p className="text-sm text-muted-foreground">
              {isZeroAmount(r.balance_after)
                ? "This payment settled the invoice in full."
                : "This receipt acknowledges this payment only; the invoice is not yet fully paid."}
            </p>
            {!r.is_reversed && (
              <div className="border-t pt-5 text-center">
                <p className="font-semibold">{RECEIPT_THANKS}</p>
                <p className="text-sm text-muted-foreground">{RECEIPT_WELCOME_BACK}</p>
              </div>
            )}
            {p.notes && <p className="text-sm whitespace-pre-line">Notes: {p.notes}</p>}
            <DocumentActions
              pdfUrl={`/receipts/${r.id}/pdf`}
              filename={`${r.receipt_number}.pdf`}
              shareTitle={`Receipt ${r.receipt_number}`}
              shareText={`Hello ${r.customer_snapshot.name}, thank you for your payment of ${formatNaira(r.amount)} for invoice ${r.invoice_number}. Receipt ${r.receipt_number}. Balance remaining: ${formatNaira(r.balance_after)}. – ${r.business_snapshot.name}`}
              phone={r.customer_snapshot.phone}
            />
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-destructive">The receipt for this payment could not be loaded.</p>
      )}
    </div>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { Receipt, User } from "lucide-react";

import { getInvoice } from "@/lib/data/invoices";
import { formatDateOnly } from "@/lib/dates";
import { formatDateTime, formatNaira } from "@/lib/format";
import { isZeroAmount, percentCollected } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/invoices/status";
import { FlashToast } from "@/components/flash-toast";
import { TapeMeasure } from "@/components/tape-measure";
import { DocumentActions } from "@/components/documents/document-actions";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { InvoiceStatusBadge, ReversedBadge } from "@/components/invoices/invoice-status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: "Invoice" };

const FLASH = { drafted: "Draft invoice saved.", saved: "Draft saved." };

export default async function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const inv = await getInvoice(id);
  const issued = inv.status !== "draft";
  // Issued invoices show their frozen snapshot; drafts show the current customer.
  const customer = issued
    ? inv.customer_snapshot!
    : { name: inv.customer.full_name, phone: inv.customer.phone, email: inv.customer.email, address: inv.customer.address };
  const business = inv.business_snapshot;
  const title = inv.invoice_number ?? "Draft invoice";

  const shareText = [
    `Hello ${customer.name},`,
    `here is invoice ${inv.invoice_number} from ${business?.name ?? "us"}.`,
    `Total: ${formatNaira(inv.total_amount ?? "0")}. Balance due: ${formatNaira(inv.balance_due ?? "0")}.`,
    inv.due_date ? `Due by ${formatDateOnly(inv.due_date)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="grid grid-cols-1 gap-6">
      <FlashToast messages={FLASH} />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="type-display text-[2.5rem] sm:text-5xl">{title}</h1>
          <InvoiceStatusBadge status={inv.payment_status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {inv.status === "draft"
            ? inv.order
              ? "Draft: not yet issued, so it has no number and can't be paid. Editing the order updates its items."
              : "Draft: not yet issued, so it has no number and can't be paid."
            : `Issued ${formatDateTime(inv.issued_at!)}`}
          {inv.order && (
            <>
              {" · "}
              <Link href={`/orders/${inv.order.id}`} className="underline-offset-4 hover:underline">
                Order {inv.order.order_number}
              </Link>
            </>
          )}
        </p>
        <InvoiceActions
          invoiceId={inv.id}
          status={inv.status}
          balanceDue={inv.balance_due}
          amountPaid={inv.amount_paid}
          hasReplacement={Boolean(inv.replacedBy)}
        />
      </div>

      {inv.status === "void" && (
        <div role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">This invoice was voided {formatDateTime(inv.voided_at!)}.</p>
          <p>Reason: {inv.void_reason}</p>
          {inv.replacedBy && (
            <p className="mt-1">
              Replaced by{" "}
              <Link href={`/invoices/${inv.replacedBy.id}`} className="font-medium underline underline-offset-4">
                {inv.replacedBy.invoice_number ?? "a draft invoice"}
              </Link>
              .
            </p>
          )}
        </div>
      )}
      {inv.status === "issued" && inv.total_amount && inv.amount_paid && inv.balance_due && (
        <section aria-labelledby="paid-heading" className="grid gap-3">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <div>
              <h2 id="paid-heading" className="text-sm font-medium text-muted-foreground">
                {isZeroAmount(inv.balance_due) ? "Paid in full" : "Balance due"}
              </h2>
              <p className="type-display mt-1 text-5xl">
                {formatNaira(isZeroAmount(inv.balance_due) ? inv.total_amount : inv.balance_due)}
              </p>
            </div>
            <p className="pb-1 text-sm text-muted-foreground">
              {formatNaira(inv.amount_paid)} of {formatNaira(inv.total_amount)} paid
            </p>
          </div>
          <TapeMeasure
            percent={percentCollected(inv.amount_paid, inv.total_amount)}
            label={`${formatNaira(inv.amount_paid)} of ${formatNaira(inv.total_amount)} paid`}
          />
        </section>
      )}
      {inv.replaces && (
        <p className="text-sm text-muted-foreground">
          Replaces voided invoice{" "}
          <Link href={`/invoices/${inv.replaces.id}`} className="underline underline-offset-4">
            {inv.replaces.invoice_number}
          </Link>
          .
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{issued ? "Invoice document" : "Preview"}</CardTitle>
          <CardDescription>
            {issued
              ? "PDF with the business, customer and logo details saved when the invoice was issued."
              : "Preview the draft as a PDF. It's marked DRAFT until you issue it."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {issued ? (
            <DocumentActions
              pdfUrl={`/invoices/${inv.id}/pdf`}
              filename={`${title}.pdf`}
              shareTitle={`Invoice ${title}`}
              shareText={shareText}
              phone={customer.phone}
            />
          ) : (
            <a href={`/invoices/${inv.id}/pdf`} target="_blank" rel="noopener" className="text-sm font-medium underline underline-offset-4">
              Open draft preview (PDF)
            </a>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="size-4" aria-hidden />
              Bill to
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <Link href={`/customers/${inv.customer.id}`} className="font-medium hover:underline">
              {customer.name}
            </Link>
            {customer.phone && <span className="text-muted-foreground">{customer.phone}</span>}
            {customer.email && <span className="text-muted-foreground">{customer.email}</span>}
            {customer.address && <span className="text-muted-foreground">{customer.address}</span>}
            {issued && customer.name !== inv.customer.full_name && (
              <span className="text-xs text-muted-foreground">Customer is now named {inv.customer.full_name}.</span>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Dates</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-muted-foreground">Issue date</p>
              <p className="font-medium">{formatDateOnly(inv.issue_date)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Due date</p>
              <p className="font-medium">{inv.due_date ? formatDateOnly(inv.due_date) : "Not set"}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 pb-0">
        <CardHeader className="pb-4">
          <CardTitle>Items</CardTitle>
          <CardDescription>Amounts in ₦ (NGN).</CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Unit price</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {inv.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="whitespace-normal">
                  {item.description}
                  <span className="block text-xs text-muted-foreground sm:hidden">{formatNaira(item.unit_price)} each</span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatNaira(item.unit_price)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNaira(item.line_total)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          {issued && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="text-right text-muted-foreground">Subtotal</TableCell>
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="text-right tabular-nums">{formatNaira(inv.subtotal_amount!)}</TableCell>
              </TableRow>
              {!isZeroAmount(inv.discount_amount) && (
                <TableRow>
                  <TableCell colSpan={2} className="text-right text-muted-foreground">Discount</TableCell>
                <TableCell className="hidden sm:table-cell" />
                  <TableCell className="text-right tabular-nums">-{formatNaira(inv.discount_amount)}</TableCell>
                </TableRow>
              )}
              <TableRow>
                <TableCell colSpan={2} className="text-right font-medium">Total</TableCell>
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="text-right font-semibold tabular-nums">{formatNaira(inv.total_amount!)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={2} className="text-right text-muted-foreground">Amount paid</TableCell>
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="text-right tabular-nums">{formatNaira(inv.amount_paid)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={2} className="text-right font-medium">Balance due</TableCell>
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="text-right text-base font-semibold tabular-nums">{formatNaira(inv.balance_due!)}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
        {!issued && !isZeroAmount(inv.discount_amount) && (
          <p className="px-6 py-3 text-sm text-muted-foreground">
            Discount of {formatNaira(inv.discount_amount)} will be applied when issued.
          </p>
        )}
      </Card>

      {issued && (
        <Card id="payments" className="scroll-mt-20 gap-0 pb-0">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2">
              <Receipt className="size-4" aria-hidden />
              Payments
            </CardTitle>
            <CardDescription>
              Each payment has its own receipt. Reversed payments stay listed but don&apos;t count.
            </CardDescription>
          </CardHeader>
          {inv.payments.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Payment</TableHead>
                  <TableHead className="hidden sm:table-cell">Paid</TableHead>
                  <TableHead className="hidden md:table-cell">Method</TableHead>
                  <TableHead className="hidden sm:table-cell">Receipt</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inv.payments.map((p) => (
                  <TableRow key={p.id} className="relative">
                    <TableCell className="font-medium whitespace-nowrap">
                      <Link href={`/payments/${p.id}`} className="after:absolute after:inset-0 hover:underline">
                        {p.payment_number}
                      </Link>
                      {p.is_reversed && (
                        <span className="ml-2">
                          <ReversedBadge />
                        </span>
                      )}
                      <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                        {formatDateTime(p.paid_at)} · {p.receipt_number}
                      </span>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{formatDateTime(p.paid_at)}</TableCell>
                    <TableCell className="hidden md:table-cell">{PAYMENT_METHOD_LABELS[p.method]}</TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{p.receipt_number ?? "—"}</TableCell>
                    <TableCell className={`text-right tabular-nums ${p.is_reversed ? "text-muted-foreground line-through" : ""}`}>
                      {formatNaira(p.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      )}

      {inv.notes && (
        <Card>
          <CardHeader>
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent className="text-sm whitespace-pre-line">{inv.notes}</CardContent>
        </Card>
      )}
    </div>
  );
}

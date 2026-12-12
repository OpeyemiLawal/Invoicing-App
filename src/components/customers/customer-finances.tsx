import Link from "next/link";
import { FileText, Plus, Wallet } from "lucide-react";

import { formatDateOnly } from "@/lib/dates";
import { formatDateTime, formatNaira } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/lib/invoices/status";
import { isZeroAmount, percentCollected } from "@/lib/money";
import { TapeMeasure } from "@/components/tape-measure";
import type { InvoiceListRow } from "@/lib/data/invoices";
import type { PaymentListRow } from "@/lib/data/payments";
import { InvoiceStatusBadge, ReversedBadge } from "@/components/invoices/invoice-status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Balance = { total_invoiced: string; total_paid: string; balance_due: string; open_invoices: number; overdue_invoices: number };

/** Customer profile: outstanding balance, invoice history and payment history. */
export function CustomerFinances({
  customerId,
  archived,
  balance,
  invoices,
  payments,
}: {
  customerId: string;
  archived: boolean;
  balance: Balance;
  invoices: Omit<InvoiceListRow, "customer">[];
  payments: PaymentListRow[];
}) {
  return (
    <>
      <Card id="invoices" className="scroll-mt-20">
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1.5">
            <CardTitle className="flex items-center gap-2">
              <FileText className="size-4" aria-hidden />
              Invoices
            </CardTitle>
            <CardDescription>
              Outstanding: <span className="font-semibold text-foreground">{formatNaira(balance.balance_due)}</span>
              {" · "}Invoiced {formatNaira(balance.total_invoiced)} · Paid {formatNaira(balance.total_paid)}
              {balance.overdue_invoices > 0 && <span className="text-destructive"> · {balance.overdue_invoices} overdue</span>}
            </CardDescription>
          </div>
          {!archived && (
            <Button asChild size="sm">
              <Link href={`/invoices/new?customer=${customerId}`}>
                <Plus aria-hidden />
                New invoice
              </Link>
            </Button>
          )}
        </CardHeader>
        {!isZeroAmount(balance.total_invoiced) && (
          <CardContent>
            <TapeMeasure
              size="sm"
              percent={percentCollected(balance.total_paid, balance.total_invoiced)}
              label={`${formatNaira(balance.total_paid)} of ${formatNaira(balance.total_invoiced)} paid`}
            />
          </CardContent>
        )}
        <CardContent className="px-0">
          {invoices.length === 0 ? (
            <p className="px-6 text-sm text-muted-foreground">No invoices yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-6">Invoice</TableHead>
                  <TableHead className="hidden sm:table-cell">Issued</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Total</TableHead>
                  <TableHead className="pr-6 text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => (
                  <TableRow key={inv.id} className="relative">
                    <TableCell className="pl-6 font-medium whitespace-nowrap">
                      <Link href={`/invoices/${inv.id}`} className="after:absolute after:inset-0 hover:underline">
                        {inv.invoice_number ?? "Draft"}
                      </Link>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                      {inv.status === "draft" ? "—" : formatDateOnly(inv.issue_date)}
                    </TableCell>
                    <TableCell>
                      <InvoiceStatusBadge status={inv.payment_status} />
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {inv.total_amount ? formatNaira(inv.total_amount) : "—"}
                    </TableCell>
                    <TableCell className="pr-6 text-right tabular-nums">
                      {inv.status === "issued" && inv.balance_due !== null ? formatNaira(inv.balance_due) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card id="payments" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="size-4" aria-hidden />
            Payments and receipts
          </CardTitle>
          <CardDescription>Every payment has a receipt. Open a payment to view, print or share it.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {payments.length === 0 ? (
            <p className="px-6 text-sm text-muted-foreground">No payments yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-6">Payment</TableHead>
                  <TableHead className="hidden sm:table-cell">Paid</TableHead>
                  <TableHead className="hidden md:table-cell">Invoice</TableHead>
                  <TableHead className="pr-6 text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id} className="relative">
                    <TableCell className="pl-6 font-medium whitespace-nowrap">
                      <Link href={`/payments/${p.id}`} className="after:absolute after:inset-0 hover:underline">
                        {p.payment_number}
                      </Link>
                      <span className="block text-xs font-normal text-muted-foreground">{PAYMENT_METHOD_LABELS[p.method]}</span>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{formatDateTime(p.paid_at)}</TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{p.invoice?.invoice_number ?? "—"}</TableCell>
                    <TableCell className="pr-6 text-right whitespace-nowrap tabular-nums">
                      {p.is_reversed ? (
                        <span className="flex items-center justify-end gap-2">
                          <ReversedBadge />
                          <span className="text-muted-foreground line-through">{formatNaira(p.amount)}</span>
                        </span>
                      ) : (
                        formatNaira(p.amount)
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}

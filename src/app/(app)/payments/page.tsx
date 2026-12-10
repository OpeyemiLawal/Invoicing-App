import Link from "next/link";
import type { Metadata } from "next";
import { Wallet } from "lucide-react";

import { listPayments } from "@/lib/data/payments";
import { firstParam, parsePage, sanitizeSearch } from "@/lib/data/pagination";
import { formatDateTime, formatNaira } from "@/lib/format";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, isPaymentMethod } from "@/lib/invoices/status";
import type { PaymentMethod } from "@/lib/supabase/database.types";
import { PageHeader } from "@/components/page-header";
import { ListSearch } from "@/components/list-search";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/empty-state";
import { ReversedBadge } from "@/components/invoices/invoice-status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const params = await searchParams;
  const q = sanitizeSearch(params.q);
  const raw = firstParam(params.method);
  const method: PaymentMethod | "" = isPaymentMethod(raw) ? raw : "";
  const { payments, total, page } = await listPayments({ q, method, page: parsePage(params.page) });
  const filtered = Boolean(q || method);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Payments"
        description="Every payment received, each with its own receipt. Record payments from an invoice."
      />

      <ListSearch action="/payments" q={q} placeholder="Payment number, bank/POS reference or customer">
        <NativeSelect name="method" defaultValue={method} aria-label="Filter by method" className="sm:w-44">
          <option value="">Any method</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
          ))}
        </NativeSelect>
      </ListSearch>

      {payments.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={filtered ? "No payments match" : "No payments yet"}
          description={
            filtered ? "Try another search or filter." : "Open an issued invoice and choose Record payment."
          }
          action={
            !filtered ? (
              <Button asChild variant="outline">
                <Link href="/invoices">Go to invoices</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Payment</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden md:table-cell">Invoice</TableHead>
                <TableHead className="hidden sm:table-cell">Paid</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => (
                <TableRow key={p.id} className="relative">
                  <TableCell className="font-medium whitespace-nowrap">
                    <Link href={`/payments/${p.id}`} className="after:absolute after:inset-0 hover:underline">
                      {p.payment_number}
                    </Link>
                    <span className="block text-xs font-normal text-muted-foreground">{PAYMENT_METHOD_LABELS[p.method]}</span>
                  </TableCell>
                  <TableCell>{p.customer?.full_name ?? "—"}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">
                    {p.invoice?.invoice_number ?? "—"}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{formatDateTime(p.paid_at)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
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
        </Card>
      )}

      <Pagination basePath="/payments" params={{ q, method }} page={page} total={total} />
    </div>
  );
}

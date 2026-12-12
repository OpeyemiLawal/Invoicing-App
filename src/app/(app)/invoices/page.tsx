import Link from "next/link";
import type { Metadata } from "next";
import { FileText, Plus } from "lucide-react";

import { listInvoices } from "@/lib/data/invoices";
import { firstParam, parsePage, sanitizeSearch } from "@/lib/data/pagination";
import { formatDateOnly } from "@/lib/dates";
import { formatNaira } from "@/lib/format";
import {
  INVOICE_FILTERS,
  OUTSTANDING_LABEL,
  PAYMENT_STATUS_LABELS,
  isInvoiceFilter,
  type InvoiceFilter,
} from "@/lib/invoices/status";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { ListSearch } from "@/components/list-search";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/empty-state";
import { FlashToast } from "@/components/flash-toast";
import { InvoiceStatusBadge } from "@/components/invoices/invoice-status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Invoices" };

const FLASH = { discarded: "Draft discarded." };

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const params = await searchParams;
  const q = sanitizeSearch(params.q);
  const raw = firstParam(params.status);
  const status: InvoiceFilter | "" = isInvoiceFilter(raw) ? raw : "";
  const { invoices, total, page } = await listInvoices({ q, status, page: parsePage(params.page) });
  const filtered = Boolean(q || status);

  const tabHref = (value: InvoiceFilter | "") => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (value) search.set("status", value);
    const s = search.toString();
    return `/invoices${s ? `?${s}` : ""}`;
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <FlashToast messages={FLASH} />
      <PageHeader
        title="Invoices"
        description="Bills for your customers. Status is worked out from recorded payments."
        actions={
          <Button asChild>
            <Link href="/invoices/new">
              <Plus aria-hidden />
              New invoice
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 sm:w-fit">
          {(["", "outstanding", ...INVOICE_FILTERS] as (InvoiceFilter | "")[]).map((value) => (
            <Link
              key={value || "all"}
              href={tabHref(value)}
              aria-current={status === value ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                status === value ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
                value === "overdue" && status !== value && "text-red-700",
              )}
            >
              {value === "outstanding" ? OUTSTANDING_LABEL : value ? PAYMENT_STATUS_LABELS[value] : "All"}
            </Link>
          ))}
        </div>
        {status === "outstanding" && (
          <p className="text-sm text-muted-foreground">
            Overdue invoices are listed first. Open an invoice to record a payment against it.
          </p>
        )}
        <ListSearch action="/invoices" q={q} placeholder="Invoice or order number, customer name or phone" hidden={{ status }} />
      </div>

      {invoices.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={status === "outstanding" && !q ? "Nothing to collect" : filtered ? "No invoices match" : "No invoices yet"}
          description={
            status === "outstanding" && !q
              ? "Every issued invoice is fully paid."
              : filtered
              ? "Try another search or filter."
              : "Create an invoice from an order, or start one from scratch."
          }
          action={
            !filtered ? (
              <Button asChild>
                <Link href="/invoices/new">
                  <Plus aria-hidden />
                  New invoice
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Invoice</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden md:table-cell">Issued</TableHead>
                <TableHead className="hidden md:table-cell">Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((inv) => (
                <TableRow key={inv.id} className="relative">
                  <TableCell className="font-medium whitespace-nowrap">
                    <Link href={`/invoices/${inv.id}`} className="after:absolute after:inset-0 hover:underline">
                      {inv.invoice_number ?? "Draft"}
                    </Link>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {inv.total_amount ? formatNaira(inv.total_amount) : "Not issued"}
                    </span>
                  </TableCell>
                  <TableCell>{inv.customer?.full_name ?? "—"}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">
                    {inv.status === "draft" ? "—" : formatDateOnly(inv.issue_date)}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">
                    {inv.due_date ? formatDateOnly(inv.due_date) : "—"}
                  </TableCell>
                  <TableCell>
                    <InvoiceStatusBadge status={inv.payment_status} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {inv.balance_due !== null && inv.status === "issued" ? formatNaira(inv.balance_due) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Pagination basePath="/invoices" params={{ q, status }} page={page} total={total} />
    </div>
  );
}

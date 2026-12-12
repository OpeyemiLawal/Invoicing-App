import Link from "next/link";
import type { Metadata } from "next";
import { ClipboardList, Plus } from "lucide-react";

import { listOrders, type OrderDueFilter } from "@/lib/data/orders";
import { firstParam, parsePage, sanitizeSearch } from "@/lib/data/pagination";
import { formatDateOnly } from "@/lib/dates";
import { formatNaira } from "@/lib/format";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, isOrderStatus } from "@/lib/orders/status";
import type { OrderStatus } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { ListSearch } from "@/components/list-search";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/empty-state";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { DeliveryDate } from "@/components/orders/delivery-date";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Orders" };

const DUE_FILTERS: { value: OrderDueFilter; label: string }[] = [
  { value: "", label: "All orders" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Due in 7 days" },
];

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const params = await searchParams;
  const q = sanitizeSearch(params.q);
  const rawStatus = firstParam(params.status);
  const status: OrderStatus | "" | "open" | "active" =
    rawStatus === "open" || rawStatus === "active" || isOrderStatus(rawStatus) ? rawStatus : "";
  const rawDue = firstParam(params.due);
  const due = (DUE_FILTERS.some((d) => d.value === rawDue) ? rawDue : "") as OrderDueFilter;

  const { orders, total, page, today } = await listOrders({ q, status, due, page: parsePage(params.page) });
  const filtered = Boolean(q || status || due);

  const dueHref = (value: OrderDueFilter) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (value) search.set("due", value);
    else if (status) search.set("status", status);
    const s = search.toString();
    return `/orders${s ? `?${s}` : ""}`;
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Orders"
        description="Track every job from first fitting to delivery."
        actions={
          <Button asChild>
            <Link href="/orders/new">
              <Plus aria-hidden />
              New order
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 sm:w-fit">
          {DUE_FILTERS.map((d) => (
            <Link
              key={d.value || "all"}
              href={dueHref(d.value)}
              aria-current={due === d.value ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                due === d.value ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
                d.value === "overdue" && due !== d.value && "text-red-700",
              )}
            >
              {d.label}
            </Link>
          ))}
        </div>

        <ListSearch action="/orders" q={q} placeholder="Order number, customer name or phone" hidden={{ due }}>
          {!due && (
            <NativeSelect name="status" defaultValue={status} aria-label="Filter by status" className="sm:w-44">
              <option value="">Any status</option>
              <option value="active">Active (pending or in progress)</option>
              <option value="open">Open (not delivered)</option>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
              ))}
            </NativeSelect>
          )}
        </ListSearch>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={filtered ? "No orders match" : "No orders yet"}
          description={
            filtered
              ? "Try another search or filter."
              : "Create an order for a customer to start tracking it."
          }
          action={
            !filtered ? (
              <Button asChild>
                <Link href="/orders/new">
                  <Plus aria-hidden />
                  New order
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
                <TableHead>Order</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden md:table-cell">Ordered</TableHead>
                <TableHead>Delivery</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id} className="relative">
                  <TableCell className="font-medium whitespace-nowrap">
                    <Link href={`/orders/${o.id}`} className="after:absolute after:inset-0 hover:underline">
                      {o.order_number}
                    </Link>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {o.item_count} item{o.item_count === 1 ? "" : "s"}
                    </span>
                  </TableCell>
                  <TableCell>{o.customer?.full_name ?? "—"}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">
                    {formatDateOnly(o.order_date)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <DeliveryDate date={o.expected_delivery_date} status={o.status} today={today} />
                  </TableCell>
                  <TableCell>
                    <OrderStatusBadge status={o.status} />
                  </TableCell>
                  <TableCell className="hidden text-right whitespace-nowrap tabular-nums sm:table-cell">
                    {formatNaira(o.total_amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Pagination basePath="/orders" params={{ q, status: due ? "" : status, due }} page={page} total={total} />
    </div>
  );
}

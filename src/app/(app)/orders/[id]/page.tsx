import Link from "next/link";
import type { Metadata } from "next";
import { Pencil, Ruler, User } from "lucide-react";

import { getOrder } from "@/lib/data/orders";
import { getActiveInvoiceForOrder } from "@/lib/data/invoices";
import { CreateInvoiceFromOrderButton } from "@/components/invoices/create-invoice-button";
import { InvoiceStatusBadge } from "@/components/invoices/invoice-status-badge";
import { formatDateOnly, todayInLagos } from "@/lib/dates";
import { formatDateTime, formatNaira } from "@/lib/format";
import { isOpenOrder } from "@/lib/orders/status";
import { FlashToast } from "@/components/flash-toast";
import { OrderMeasurements } from "@/components/measurements/order-measurements";
import { OrderStatusActions } from "@/components/orders/order-status-actions";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { DeliveryDate } from "@/components/orders/delivery-date";
import { Button } from "@/components/ui/button";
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

export const metadata: Metadata = { title: "Order" };

const FLASH = { created: "Order created with a draft invoice.", saved: "Order saved." };

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const { id } = await params;
  const order = await getOrder(id);
  const invoice = await getActiveInvoiceForOrder(id);
  const today = todayInLagos();
  const open = isOpenOrder(order.status);

  return (
    <div className="grid grid-cols-1 gap-6">
      <FlashToast messages={FLASH} />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="type-display text-[2.5rem] sm:text-5xl">{order.order_number}</h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            Status updated {formatDateTime(order.status_changed_at)}
          </p>
        </div>
        {open && (
          <Button asChild variant="outline">
            <Link href={`/orders/${order.id}/edit`}>
              <Pencil aria-hidden />
              Edit order
            </Link>
          </Button>
        )}
      </div>

      <OrderStatusActions orderId={order.id} status={order.status} />

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
        {invoice?.status === "draft" ? (
          <>
            <span className="text-muted-foreground">Invoice</span>
            <Link href={`/invoices/${invoice.id}`} className="font-medium underline-offset-4 hover:underline">
              Draft invoice
            </Link>
            <InvoiceStatusBadge status={invoice.payment_status} />
            <span className="basis-full text-muted-foreground sm:basis-0 sm:flex-1">
              Follows this order&apos;s items until you issue it.
            </span>
            <Button asChild size="sm">
              <Link href={`/invoices/${invoice.id}`}>Review and issue</Link>
            </Button>
          </>
        ) : invoice ? (
          <>
            <span className="text-muted-foreground">Invoice</span>
            <Link href={`/invoices/${invoice.id}`} className="font-medium underline-offset-4 hover:underline">
              {invoice.invoice_number ?? "Draft invoice"}
            </Link>
            <InvoiceStatusBadge status={invoice.payment_status} />
            {invoice.status === "issued" && invoice.balance_due !== null && (
              <span className="text-muted-foreground">Balance {formatNaira(invoice.balance_due)}</span>
            )}
          </>
        ) : order.status === "cancelled" ? (
          <span className="text-muted-foreground">Cancelled orders can&apos;t be invoiced.</span>
        ) : (
          <>
            <span className="flex-1 text-muted-foreground">No invoice yet. Create one from this order&apos;s items.</span>
            <CreateInvoiceFromOrderButton orderId={order.id} />
          </>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="size-4" aria-hidden />
              Customer
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <Link href={`/customers/${order.customer.id}`} className="font-medium hover:underline">
              {order.customer.full_name}
            </Link>
            <span className="text-muted-foreground">{order.customer.phone ?? "No phone number"}</span>
            {order.customer.archived_at && <span className="text-xs text-amber-700">Archived customer</span>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Dates</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Ordered</dt>
                <dd className="font-medium">{formatDateOnly(order.order_date)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Expected delivery</dt>
                <dd className="font-medium">
                  <DeliveryDate date={order.expected_delivery_date} status={order.status} today={today} />
                </dd>
              </div>
              {order.delivered_at && (
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Delivered</dt>
                  <dd className="font-medium">{formatDateTime(order.delivered_at)}</dd>
                </div>
              )}
              {order.cancelled_at && (
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Cancelled</dt>
                  <dd className="font-medium">{formatDateTime(order.cancelled_at)}</dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 pb-0">
        <CardHeader className="pb-4">
          <CardTitle>Clothing items</CardTitle>
          <CardDescription>
            {order.item_count} item{order.item_count === 1 ? "" : "s"}. Amounts in ₦ (NGN).
          </CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6">Item</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Unit price</TableHead>
              <TableHead className="pr-6 text-right">Line total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="pl-6">
                  <span className="font-medium">{item.category}</span>
                  {item.style_name && (
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Style: <span className="font-medium text-foreground">{item.style_name}</span>
                      {item.garment_name !== item.category && ` (${item.garment_name})`}
                    </span>
                  )}
                  {item.description && (
                    <span className="block text-xs whitespace-pre-line text-muted-foreground">{item.description}</span>
                  )}
                  <span className="block text-xs text-muted-foreground sm:hidden">
                    {formatNaira(item.unit_price)} each
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                <TableCell className="hidden text-right whitespace-nowrap tabular-nums sm:table-cell">
                  {formatNaira(item.unit_price)}
                </TableCell>
                <TableCell className="pr-6 text-right whitespace-nowrap tabular-nums">
                  {formatNaira(item.line_total)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell className="pl-6" colSpan={2}>Order total</TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="pr-6 text-right text-base font-semibold whitespace-nowrap tabular-nums">
                {formatNaira(order.total_amount)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ruler className="size-4" aria-hidden />
            Measurements used
          </CardTitle>
          <CardDescription>
            {order.measurementProfile
              ? `Set recorded on ${formatDateOnly(order.measurementProfile.measured_on)}. This stays linked to the order even if newer measurements are recorded.`
              : "No measurements linked to this order."}
          </CardDescription>
        </CardHeader>
        {order.measurementProfile && (
          <CardContent className="grid gap-3">
            <OrderMeasurements items={order.items} values={order.measurementProfile.values} />
            {order.measurementProfile.notes && (
              <p className="text-sm text-muted-foreground">Notes: {order.measurementProfile.notes}</p>
            )}
          </CardContent>
        )}
      </Card>

      {order.notes && (
        <Card>
          <CardHeader>
            <CardTitle>Special instructions</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-line">{order.notes}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

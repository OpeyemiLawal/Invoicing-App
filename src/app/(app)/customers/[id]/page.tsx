import Link from "next/link";
import type { Metadata } from "next";
import { Archive, ClipboardList, Mail, MapPin, Pencil, Phone, Plus, Ruler } from "lucide-react";

import { getCustomer } from "@/lib/data/customers";
import { listMeasurementProfiles } from "@/lib/data/measurements";
import { listCustomerOrders } from "@/lib/data/orders";
import { listCustomerInvoices } from "@/lib/data/invoices";
import { getCustomerBalance, listCustomerPayments } from "@/lib/data/payments";
import { CustomerFinances } from "@/components/customers/customer-finances";
import { formatDateOnly, todayInLagos } from "@/lib/dates";
import { formatDate, formatNaira } from "@/lib/format";
import { GENDER_LABELS } from "@/lib/validation/customer";
import { FlashToast } from "@/components/flash-toast";
import { ArchiveCustomerButton } from "@/components/customers/archive-customer-button";
import { MeasurementHistory } from "@/components/measurements/measurement-history";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { DeliveryDate } from "@/components/orders/delivery-date";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Customer" };

const FLASH = {
  created: "Customer added.",
  saved: "Changes saved.",
  measured: "Measurements saved.",
};

export default async function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  const customer = await getCustomer(id);
  const [profiles, orders, invoices, payments, balance] = await Promise.all([
    listMeasurementProfiles(id),
    listCustomerOrders(id),
    listCustomerInvoices(id),
    listCustomerPayments(id),
    getCustomerBalance(id),
  ]);
  const archived = Boolean(customer.archived_at);
  const today = todayInLagos();

  const usage: Record<string, string[]> = {};
  for (const o of orders) {
    if (o.measurement_profile_id) (usage[o.measurement_profile_id] ??= []).push(o.order_number);
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <FlashToast messages={FLASH} />

      {archived && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Archive className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">
            Archived on {formatDate(customer.archived_at!)}. History is kept. Restore this customer to
            add new measurements or orders.
          </span>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="type-display text-[2.5rem] sm:text-5xl">{customer.full_name}</h1>
          <p className="text-sm text-muted-foreground">
            {customer.gender ? (
              GENDER_LABELS[customer.gender]
            ) : (
              <Link href={`/customers/${customer.id}/edit`} className="text-brand underline-offset-4 hover:underline">
                Gender not set
              </Link>
            )}{" "}
            · Customer since {formatDate(customer.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!archived && (
            <Button asChild>
              <Link href={`/orders/new?customer=${id}`}>
                <Plus aria-hidden />
                Create order
              </Link>
            </Button>
          )}
          {!archived && (
            <Button asChild variant="outline">
              <Link href={`/customers/${id}/edit`}>
                <Pencil aria-hidden />
                Edit
              </Link>
            </Button>
          )}
          <ArchiveCustomerButton customerId={id} name={customer.full_name} archived={archived} />
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
          <p className="flex items-center gap-2">
            <Phone className="size-4 text-muted-foreground" aria-hidden />
            {customer.phone ? (
              <a href={`tel:${customer.phone_digits}`} className="hover:underline">{customer.phone}</a>
            ) : (
              <span className="text-muted-foreground">No phone number</span>
            )}
          </p>
          <p className="flex items-center gap-2">
            <Mail className="size-4 text-muted-foreground" aria-hidden />
            {customer.email ? (
              <a href={`mailto:${customer.email}`} className="hover:underline">{customer.email}</a>
            ) : (
              <span className="text-muted-foreground">No email</span>
            )}
          </p>
          <p className="flex items-start gap-2 sm:col-span-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            {customer.address ?? <span className="text-muted-foreground">No address</span>}
          </p>
          {customer.notes && (
            <p className="rounded-md bg-muted/60 px-3 py-2 whitespace-pre-line sm:col-span-2">{customer.notes}</p>
          )}
        </CardContent>
      </Card>

      <Card id="measurements" className="scroll-mt-20">
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1.5">
            <CardTitle className="flex items-center gap-2">
              <Ruler className="size-4" aria-hidden />
              Measurements
            </CardTitle>
            <CardDescription>
              Each set is saved with its date and never changed. Recording new measurements adds a new set.
            </CardDescription>
          </div>
          {!archived && (
            <Button asChild size="sm" variant="outline">
              <Link href={`/customers/${id}/measurements/new`}>
                <Plus aria-hidden />
                {profiles.length ? "New measurements" : "Add measurements"}
              </Link>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <MeasurementHistory profiles={profiles} usage={usage} />
        </CardContent>
      </Card>

      <Card id="orders" className="scroll-mt-20">
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1.5">
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="size-4" aria-hidden />
              Orders
            </CardTitle>
            <CardDescription>
              {orders.length ? `${orders.length} order${orders.length === 1 ? "" : "s"}` : "No orders yet."}
            </CardDescription>
          </div>
          {!archived && (
            <Button asChild size="sm" variant="outline">
              <Link href={`/orders/new?customer=${id}`}>
                <Plus aria-hidden />
                New order
              </Link>
            </Button>
          )}
        </CardHeader>
        {orders.length > 0 && (
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-6">Order</TableHead>
                  <TableHead className="hidden sm:table-cell">Ordered</TableHead>
                  <TableHead>Delivery</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-6 text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((o) => (
                  <TableRow key={o.id} className="relative">
                    <TableCell className="pl-6 font-medium whitespace-nowrap">
                      <Link href={`/orders/${o.id}`} className="after:absolute after:inset-0 hover:underline">
                        {o.order_number}
                      </Link>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                      {formatDateOnly(o.order_date)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <DeliveryDate date={o.expected_delivery_date} status={o.status} today={today} />
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge status={o.status} />
                    </TableCell>
                    <TableCell className="pr-6 text-right whitespace-nowrap tabular-nums">
                      {formatNaira(o.total_amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        )}
      </Card>

      <CustomerFinances
        customerId={id}
        archived={archived}
        balance={balance}
        invoices={invoices}
        payments={payments}
      />
    </div>
  );
}

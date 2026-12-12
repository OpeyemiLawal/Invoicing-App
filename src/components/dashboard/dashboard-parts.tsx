import Link from "next/link";
import { ArrowUpRight, FileText, ShoppingBag, Wallet } from "lucide-react";

import type { ActivityItem, DashboardSummary, UpcomingDelivery } from "@/lib/data/dashboard";
import { plural } from "@/lib/dashboard/activity";
import { formatDateTime, formatNaira } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/lib/invoices/status";
import { isZeroAmount, percentCollected } from "@/lib/money";
import { cn } from "@/lib/utils";
import { DeliveryDate } from "@/components/orders/delivery-date";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { InvoiceStatusBadge, ReversedBadge } from "@/components/invoices/invoice-status-badge";
import { TapeMeasure } from "@/components/tape-measure";

/* -------------------------------------------------------------------------- */
/* Money to collect: the one bold moment of the dashboard                       */
/* -------------------------------------------------------------------------- */

export function MoneyToCollect({
  summary,
  totals,
}: {
  summary: DashboardSummary;
  totals: { billed: string; collected: string };
}) {
  const settled = summary.invoices_open === 0;
  const pct = percentCollected(totals.collected, totals.billed);

  return (
    <section data-slot="card" aria-labelledby="collect-heading" className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 id="collect-heading" className="text-sm font-medium text-muted-foreground">
            Outstanding payments
          </h2>
          <p className="type-display mt-2 text-[clamp(2.75rem,9vw,5.5rem)] break-words text-foreground">
            {formatNaira(summary.outstanding_total)}
          </p>
        </div>
        {!settled && (
          <Link
            href="/invoices?status=outstanding"
            className="group inline-flex items-center gap-1 pb-2 text-sm font-medium text-brand underline-offset-4 hover:underline"
          >
            See who owes
            <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
          </Link>
        )}
      </div>

      {settled ? (
        <p className="text-muted-foreground">Every issued invoice is fully paid.</p>
      ) : (
        <div className="grid gap-2">
          <TapeMeasure
            size="lg"
            animate
            percent={pct}
            label={`${formatNaira(totals.collected)} of ${formatNaira(totals.billed)} collected on open invoices`}
          />
          <p className="text-sm text-muted-foreground">
            {formatNaira(totals.collected)} of {formatNaira(totals.billed)} collected, across{" "}
            {plural(summary.invoices_open, "invoice")}
          </p>
        </div>
      )}

      {!settled && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <CountLink href="/invoices?status=unpaid" label="Unpaid" value={summary.invoices_unpaid} />
          <CountLink href="/invoices?status=partially_paid" label="Partly paid" value={summary.invoices_partially_paid} />
          <CountLink
            href="/invoices?status=overdue"
            label="Overdue"
            value={summary.invoices_overdue}
            alert={summary.invoices_overdue > 0}
            detail={
              summary.invoices_overdue > 0 && !isZeroAmount(summary.overdue_total)
                ? `${formatNaira(summary.overdue_total)} past due`
                : undefined
            }
          />
          {summary.invoices_draft > 0 && (
            <CountLink href="/invoices?status=draft" label="Drafts to issue" value={summary.invoices_draft} />
          )}
        </div>
      )}
    </section>
  );
}

function CountLink({
  href,
  label,
  value,
  alert = false,
  detail,
}: {
  href: string;
  label: string;
  value: number;
  alert?: boolean;
  detail?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-baseline gap-1.5 underline-offset-4 hover:underline",
        alert ? "text-destructive" : "text-foreground",
      )}
    >
      <span className="type-figure text-base">{value}</span>
      <span className={alert ? "" : "text-muted-foreground"}>{label}</span>
      {detail && <span className="font-medium">· {detail}</span>}
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Counts: one ruled row, no boxes                                              */
/* -------------------------------------------------------------------------- */

export function CountsRow({ items }: { items: { label: string; value: number; hint?: string; href: string }[] }) {
  return (
    <section aria-label="Totals" className="grid grid-cols-2 border-y lg:grid-cols-4">
      {items.map((item, i) => (
        <Link
          key={item.href}
          href={item.href}
          className={cn(
            "group px-1 py-4 outline-none hover:bg-card focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-4",
            i % 2 === 1 && "border-l",
            i >= 2 && "border-t lg:border-t-0",
            i === 2 && "lg:border-l",
          )}
        >
          <span className="block text-sm text-muted-foreground">{item.label}</span>
          <span className="type-display mt-1 block text-4xl tabular-nums">{item.value.toLocaleString("en-NG")}</span>
          {item.hint && <span className="mt-1 block text-xs text-muted-foreground">{item.hint}</span>}
        </Link>
      ))}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Lists                                                                        */
/* -------------------------------------------------------------------------- */

function Panel({
  title,
  description,
  footer,
  children,
}: {
  title: string;
  description: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section data-slot="card" className="grid content-start gap-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
      {footer && <div className="text-sm">{footer}</div>}
    </section>
  );
}

function QuietEmpty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed bg-card/60 px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 font-medium text-brand underline-offset-4 hover:underline">
      {children}
      <ArrowUpRight className="size-3.5" aria-hidden />
    </Link>
  );
}

export function UpcomingDeliveries({
  deliveries,
  today,
  overdueCount,
  next7Count,
}: {
  deliveries: UpcomingDelivery[];
  today: string;
  overdueCount: number;
  next7Count: number;
}) {
  const total = overdueCount + next7Count;
  return (
    <Panel
      title="Upcoming deliveries"
      description="Overdue, and due in the next 7 days."
      footer={
        total > deliveries.length ? (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {overdueCount > 0 && <MoreLink href="/orders?due=overdue">All {overdueCount} overdue</MoreLink>}
            {next7Count > 0 && <MoreLink href="/orders?due=week">All {next7Count} due this week</MoreLink>}
          </div>
        ) : undefined
      }
    >
      {deliveries.length === 0 ? (
        <QuietEmpty>No deliveries due in the next 7 days.</QuietEmpty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {deliveries.map((d) => (
            <li key={d.id} className="relative flex items-center justify-between gap-3 px-4 py-3 hover:bg-accent/50">
              <div className="min-w-0">
                <Link href={`/orders/${d.id}`} className="block truncate font-medium after:absolute after:inset-0 hover:underline">
                  {d.order_number}
                </Link>
                <p className="truncate text-sm text-muted-foreground">{d.customer?.full_name ?? "—"}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1 text-right text-sm">
                <DeliveryDate date={d.expected_delivery_date} status={d.status} today={today} className="items-end" />
                <OrderStatusBadge status={d.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const ACTIVITY_ICON = { order: ShoppingBag, invoice: FileText, payment: Wallet } as const;

function activityHref(item: ActivityItem) {
  if (item.kind === "order") return `/orders/${item.id}`;
  if (item.kind === "invoice") return `/invoices/${item.id}`;
  return `/payments/${item.id}`;
}

function activityTitle(item: ActivityItem) {
  if (item.kind === "order") return `Order ${item.number}`;
  if (item.kind === "invoice") return item.number ? `Invoice ${item.number}` : "Draft invoice";
  return `Payment ${item.number}`;
}

function activityDetail(item: ActivityItem) {
  const who = item.customer?.full_name ?? "Unknown customer";
  if (item.kind === "payment") return `${who} · ${PAYMENT_METHOD_LABELS[item.method]}`;
  return who;
}

export function RecentActivity({ items }: { items: ActivityItem[] }) {
  return (
    <Panel title="Recent activity" description="Latest orders, invoices and payments.">
      {items.length === 0 ? (
        <QuietEmpty>New orders, invoices and payments will appear here.</QuietEmpty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {items.map((item) => {
            const Icon = ACTIVITY_ICON[item.kind];
            return (
              <li key={`${item.kind}-${item.id}`} className="relative flex items-center gap-3 px-4 py-3 hover:bg-accent/50">
                <Icon className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden />
                <div className="min-w-0 flex-1">
                  <Link href={activityHref(item)} className="block truncate font-medium after:absolute after:inset-0 hover:underline">
                    {activityTitle(item)}
                  </Link>
                  <p className="truncate text-sm text-muted-foreground">{activityDetail(item)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  {item.kind === "order" && <OrderStatusBadge status={item.status} />}
                  {item.kind === "invoice" && <InvoiceStatusBadge status={item.paymentStatus} />}
                  {item.kind === "payment" && item.reversed && <ReversedBadge />}
                  <span
                    className={cn(
                      "type-figure text-sm",
                      item.kind === "payment" && item.reversed && "text-muted-foreground line-through",
                    )}
                  >
                    {item.amount ? formatNaira(item.amount) : "—"}
                  </span>
                  <span className="hidden text-xs text-muted-foreground sm:block">{formatDateTime(item.at)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { FilePlus2, Ruler, ShoppingBag, UserPlus, Wallet } from "lucide-react";

import { requireBusiness } from "@/lib/auth/dal";
import { getBusinessSettings } from "@/lib/data/business";
import {
  getDashboardSummary,
  getOpenInvoiceTotals,
  listRecentActivity,
  listUpcomingDeliveries,
} from "@/lib/data/dashboard";
import { firstName, greetingFor, lagosHour, workSummary } from "@/lib/dashboard/greeting";
import { formatDateOnly } from "@/lib/dates";
import { CountsRow, MoneyToCollect, RecentActivity, UpcomingDeliveries } from "@/components/dashboard/dashboard-parts";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Dashboard" };

const QUICK_ACTIONS = [
  { href: "/customers/new", label: "Add customer", icon: UserPlus },
  // Measurements always belong to a customer: start from the list of customers
  { href: "/measurements", label: "Take measurements", icon: Ruler },
  { href: "/orders/new", label: "Create order", icon: ShoppingBag },
  { href: "/invoices/new", label: "Create invoice", icon: FilePlus2 },
  // A payment always belongs to an invoice: start from invoices with money owed
  { href: "/invoices?status=outstanding", label: "Record payment", icon: Wallet },
] as const;

export default async function DashboardPage() {
  const [owner, settings, summary, totals] = await Promise.all([
    requireBusiness(),
    getBusinessSettings(),
    getDashboardSummary(),
    getOpenInvoiceTotals(),
  ]);
  const [deliveries, activity] = await Promise.all([listUpcomingDeliveries(summary.today), listRecentActivity()]);

  const name = firstName(owner.fullName);
  const greeting = `${greetingFor(lagosHour(new Date()))}${name ? `, ${name}` : ""}.`;

  const missing = [
    !settings.logo_path && "logo",
    !settings.phone && "phone number",
    !settings.email && "email",
    !settings.address && "address",
  ].filter(Boolean) as string[];

  return (
    <div className="grid grid-cols-1 gap-10">
      <header className="grid gap-5">
        <h1 className="sr-only">Dashboard</h1>
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">
            {settings.business_name}, {formatDateOnly(summary.today)}
          </p>
          <p className="type-display text-[clamp(2.25rem,6vw,3.75rem)]">{greeting}</p>
          <p className="text-lg text-muted-foreground">{workSummary(summary)}</p>
        </div>

        <nav aria-label="Quick actions" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {QUICK_ACTIONS.map(({ href, label, icon: Icon }, index) => (
            <Button
              key={href}
              asChild
              variant={index === 0 ? "default" : "outline"}
              className={`rounded-full max-sm:justify-start ${index === 0 ? "col-span-2" : ""}`}
            >
              <Link href={href}>
                <Icon aria-hidden />
                {label}
              </Link>
            </Button>
          ))}
        </nav>
      </header>

      {missing.length > 0 && (
        <p className="rounded-xl border border-dashed border-brand/40 bg-card px-4 py-3 text-sm">
          Your invoices and receipts still need your {missing.join(", ")}.{" "}
          <Link href="/settings" className="font-medium text-brand underline-offset-4 hover:underline">
            Finish your business profile
          </Link>
        </p>
      )}

      <MoneyToCollect summary={summary} totals={totals} />

      <CountsRow
        items={[
          {
            label: "Customers",
            value: summary.customers_active,
            hint: summary.customers_archived ? `${summary.customers_archived} archived` : undefined,
            href: "/customers",
          },
          {
            label: "Total orders",
            value: summary.orders_total,
            hint: summary.orders_delivered ? `${summary.orders_delivered} delivered` : undefined,
            href: "/orders",
          },
          { label: "Active orders", value: summary.orders_active, hint: "Pending or in progress", href: "/orders?status=active" },
          { label: "Completed", value: summary.orders_completed, hint: "Ready, not yet delivered", href: "/orders?status=completed" },
        ]}
      />

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-8">
        <UpcomingDeliveries
          deliveries={deliveries}
          today={summary.today}
          overdueCount={summary.deliveries_overdue}
          next7Count={summary.deliveries_next_7_days}
        />
        <RecentActivity items={activity} />
      </div>
    </div>
  );
}

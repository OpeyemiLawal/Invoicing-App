import Link from "next/link";
import type { Metadata } from "next";
import { UserPlus } from "lucide-react";

import { listActiveCustomerOptions } from "@/lib/data/customers";
import { listMeasurementProfiles, listStylesForOrders } from "@/lib/data/measurements";
import { firstParam } from "@/lib/data/pagination";
import { todayInLagos } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { OrderForm } from "@/components/orders/order-form";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "New order" };

export default async function NewOrderPage({ searchParams }: PageProps<"/orders/new">) {
  const params = await searchParams;
  const customers = await listActiveCustomerOptions();

  if (customers.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-6">
        <PageHeader title="New order" />
        <EmptyState
          icon={UserPlus}
          title="Add a customer first"
          description="Every order belongs to a customer. Add one, then create their order."
          action={
            <Button asChild>
              <Link href="/customers/new">Add customer</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const requested = firstParam(params.customer);
  const fixedCustomer = customers.find((c) => c.id === requested);
  const [profiles, styles] = await Promise.all([fixedCustomer ? listMeasurementProfiles(fixedCustomer.id) : [], listStylesForOrders()]);

  return (
    <div className="grid grid-cols-1 max-w-3xl gap-6">
      <PageHeader title="New order" description="The order number and a draft invoice are created automatically when you save." />
      <OrderForm
        customers={customers}
        fixedCustomer={fixedCustomer}
        styleOptions={styles.map((st) => ({
          id: st.id,
          name: st.name,
          garmentId: st.garment_id,
          garmentName: st.garment.name,
          hidden: Boolean(st.archived_at || st.garment.archived_at),
        }))}
        initialMeasurementOptions={profiles.map((p) => ({
          id: p.id,
          measured_on: p.measured_on,
          notes: p.notes,
          valueCount: p.values.length,
        }))}
        cancelHref={fixedCustomer ? `/customers/${fixedCustomer.id}` : "/orders"}
        defaultValues={{
          customerId: fixedCustomer?.id ?? "",
          measurementProfileId: profiles[0]?.id ?? "",
          orderDate: todayInLagos(),
          expectedDeliveryDate: "",
          notes: "",
          items: [{ category: "", styleId: "", description: "", quantity: "1", unitPrice: "" }],
        }}
      />
    </div>
  );
}

import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { getOrder } from "@/lib/data/orders";
import { listMeasurementProfiles, listStylesForOrders } from "@/lib/data/measurements";
import { isOpenOrder } from "@/lib/orders/status";
import { PageHeader } from "@/components/page-header";
import { OrderForm } from "@/components/orders/order-form";

export const metadata: Metadata = { title: "Edit order" };

export default async function EditOrderPage({ params }: PageProps<"/orders/[id]/edit">) {
  const { id } = await params;
  const order = await getOrder(id);
  if (!isOpenOrder(order.status)) redirect(`/orders/${id}`);

  const [profiles, styles] = await Promise.all([listMeasurementProfiles(order.customer_id), listStylesForOrders()]);

  return (
    <div className="grid grid-cols-1 max-w-3xl gap-6">
      <PageHeader title={`Edit ${order.order_number}`} description="The order number and customer can't be changed. Item changes also update the order's draft invoice." />
      <OrderForm
        orderId={order.id}
        customers={[]}
        fixedCustomer={{ id: order.customer.id, full_name: order.customer.full_name, phone: order.customer.phone }}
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
        cancelHref={`/orders/${order.id}`}
        defaultValues={{
          customerId: order.customer_id,
          measurementProfileId: order.measurement_profile_id ?? "",
          orderDate: order.order_date,
          expectedDeliveryDate: order.expected_delivery_date ?? "",
          notes: order.notes ?? "",
          items: order.items.map((i) => ({
            category: i.category,
            description: i.description ?? "",
            quantity: String(i.quantity),
            unitPrice: i.unit_price,
            styleId: i.style_id ?? "",
          })),
        }}
      />
    </div>
  );
}

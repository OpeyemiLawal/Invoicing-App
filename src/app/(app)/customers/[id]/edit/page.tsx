import type { Metadata } from "next";

import { getCustomer } from "@/lib/data/customers";
import { PageHeader } from "@/components/page-header";
import { CustomerForm } from "@/components/customers/customer-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Edit customer" };

export default async function EditCustomerPage({ params }: PageProps<"/customers/[id]/edit">) {
  const { id } = await params;
  const customer = await getCustomer(id);

  return (
    <div className="grid grid-cols-1 max-w-2xl gap-6">
      <PageHeader title="Edit customer" description={customer.full_name} />
      <Card>
        <CardContent>
          <CustomerForm
            customerId={customer.id}
            cancelHref={`/customers/${customer.id}`}
            defaultValues={{
              fullName: customer.full_name,
              gender: customer.gender ?? "",
              phone: customer.phone ?? "",
              email: customer.email ?? "",
              address: customer.address ?? "",
              notes: customer.notes ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

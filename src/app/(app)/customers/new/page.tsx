import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { CustomerForm } from "@/components/customers/customer-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Add customer" };

export default function NewCustomerPage() {
  return (
    <div className="grid grid-cols-1 max-w-2xl gap-6">
      <PageHeader title="Add customer" description="Name and gender are required. Everything else is optional." />
      <Card>
        <CardContent>
          <CustomerForm cancelHref="/customers" />
        </CardContent>
      </Card>
    </div>
  );
}

import type { Metadata } from "next";

import { requireBusiness } from "@/lib/auth/dal";

import { PageHeader } from "@/components/page-header";
import { CustomerForm } from "@/components/customers/customer-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Add customer" };

export default async function NewCustomerPage() {
  await requireBusiness(); // signed in, with a business (else redirect)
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

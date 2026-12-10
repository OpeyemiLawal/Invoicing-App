import Link from "next/link";
import type { Metadata } from "next";
import { UserPlus } from "lucide-react";

import { listInvoiceableCustomers } from "@/lib/data/invoices";
import { firstParam } from "@/lib/data/pagination";
import { todayInLagos } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { InvoiceForm } from "@/components/invoices/invoice-form";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: PageProps<"/invoices/new">) {
  const params = await searchParams;
  const customers = await listInvoiceableCustomers();
  if (customers.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-6">
        <PageHeader title="New invoice" />
        <EmptyState
          icon={UserPlus}
          title="Add a customer first"
          description="Every invoice belongs to a customer."
          action={
            <Button asChild>
              <Link href="/customers/new">Add customer</Link>
            </Button>
          }
        />
      </div>
    );
  }
  const fixedCustomer = customers.find((c) => c.id === firstParam(params.customer));

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader
        title="New invoice"
        description="Saved as a draft first. The invoice number is assigned when you issue it."
      />
      <InvoiceForm
        customers={customers}
        fixedCustomer={fixedCustomer}
        cancelHref={fixedCustomer ? `/customers/${fixedCustomer.id}` : "/invoices"}
        defaultValues={{
          customerId: fixedCustomer?.id ?? "",
          issueDate: todayInLagos(),
          dueDate: "",
          discount: "",
          notes: "",
          items: [{ description: "", quantity: "1", unitPrice: "" }],
        }}
      />
    </div>
  );
}

import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { getInvoice } from "@/lib/data/invoices";
import { isZeroAmount } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { FlashToast } from "@/components/flash-toast";
import { InvoiceForm } from "@/components/invoices/invoice-form";

export const metadata: Metadata = { title: "Edit draft invoice" };

const FLASH = {
  fromOrder: "Draft created from the order. Check it, then save and issue.",
  replacement: "Replacement draft created. Correct it, then save and issue.",
};

export default async function EditInvoicePage({ params }: PageProps<"/invoices/[id]/edit">) {
  const { id } = await params;
  const invoice = await getInvoice(id);
  if (invoice.status !== "draft") redirect(`/invoices/${id}`); // issued invoices are locked

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <FlashToast messages={FLASH} />
      <PageHeader
        title="Edit draft invoice"
        description={invoice.order ? `For order ${invoice.order.order_number}.` : "Drafts can be changed until they're issued."}
      />
      <InvoiceForm
        invoiceId={invoice.id}
        customers={[]}
        fixedCustomer={{ id: invoice.customer.id, full_name: invoice.customer.full_name, phone: invoice.customer.phone }}
        cancelHref={`/invoices/${invoice.id}`}
        defaultValues={{
          customerId: invoice.customer_id,
          issueDate: invoice.issue_date,
          dueDate: invoice.due_date ?? "",
          discount: isZeroAmount(invoice.discount_amount) ? "" : invoice.discount_amount,
          notes: invoice.notes ?? "",
          items: invoice.items.map((i) => ({
            description: i.description,
            quantity: String(i.quantity),
            unitPrice: i.unit_price,
          })),
        }}
      />
    </div>
  );
}

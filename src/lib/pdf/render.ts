import "server-only";
import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";

import { getInvoice } from "@/lib/data/invoices";
import { getPayment, getReceipt } from "@/lib/data/payments";
import { createClient } from "@/lib/supabase/server";
import { requireBusiness } from "@/lib/auth/dal";
import type { BusinessSnapshot, CustomerSnapshot } from "@/lib/supabase/database.types";
import { registerPdfFonts } from "@/lib/pdf/fonts";
import { loadLogoDataUri } from "@/lib/pdf/logo";
import { InvoiceDocument, type InvoicePdfData } from "@/lib/pdf/invoice-document";
import { ReceiptDocument } from "@/lib/pdf/receipt-document";

/** Live business details, only used to PREVIEW a draft (issued invoices use their snapshot). */
async function currentBusinessSnapshot(): Promise<BusinessSnapshot> {
  const { businessId } = await requireBusiness();
  const supabase = await createClient();
  const { data } = await supabase
    .from("business_settings")
    .select("business_name, phone, email, address, logo_path, invoice_footer, receipt_footer")
    .eq("id", businessId)
    .single();
  return {
    name: data?.business_name ?? "",
    phone: data?.phone ?? null,
    email: data?.email ?? null,
    address: data?.address ?? null,
    logo_path: data?.logo_path ?? null,
    invoice_footer: data?.invoice_footer ?? null,
    receipt_footer: data?.receipt_footer ?? null,
  };
}

export async function renderInvoicePdf(id: string) {
  registerPdfFonts();
  const inv = await getInvoice(id);
  const isDraft = inv.status === "draft";

  // Issued/void invoices always use the snapshot taken at issue (incl. the exact logo path).
  const business: BusinessSnapshot = isDraft ? await currentBusinessSnapshot() : inv.business_snapshot!;
  const customer: CustomerSnapshot = isDraft
    ? { name: inv.customer.full_name, phone: inv.customer.phone, email: inv.customer.email, address: inv.customer.address }
    : inv.customer_snapshot!;

  // Draft totals are a preview from exact database line totals (summed as kobo, never floats).
  const sumKobo = inv.items.reduce((sum, i) => sum + toKobo(i.line_total), BigInt(0));
  const data: InvoicePdfData = {
    status: inv.status,
    paymentStatus: inv.payment_status,
    invoiceNumber: inv.invoice_number,
    issueDate: inv.issue_date,
    dueDate: inv.due_date,
    business,
    customer,
    items: inv.items,
    subtotal: inv.subtotal_amount ?? koboToString(sumKobo),
    discount: inv.discount_amount,
    total: inv.total_amount ?? koboToString(sumKobo - toKobo(inv.discount_amount)),
    amountPaid: inv.amount_paid,
    balanceDue: inv.balance_due ?? "0",
    notes: inv.notes,
    voidReason: inv.void_reason,
    payments: inv.payments,
    logo: await loadLogoDataUri(business.logo_path),
    generatedAt: new Date().toISOString(),
  };
  const buffer = await renderToBuffer(createElement(InvoiceDocument, { d: data }) as never);
  return { buffer, filename: `${inv.invoice_number ?? "draft-invoice"}.pdf` };
}

export async function renderReceiptPdf(id: string) {
  registerPdfFonts();
  const receipt = await getReceipt(id);
  const payment = await getPayment(receipt.payment_id);
  const buffer = await renderToBuffer(
    createElement(ReceiptDocument, {
      d: {
        receiptNumber: receipt.receipt_number,
        paymentNumber: payment.payment_number,
        issuedAt: receipt.issued_at,
        paidAt: receipt.paid_at,
        business: receipt.business_snapshot,
        customer: receipt.customer_snapshot,
        invoiceNumber: receipt.invoice_number,
        invoiceTotal: receipt.invoice_total,
        amount: receipt.amount,
        method: receipt.method,
        transactionReference: payment.transaction_reference,
        totalPaidToDate: receipt.total_paid_to_date,
        balanceAfter: receipt.balance_after,
        isReversed: receipt.is_reversed,
        reversalReason: receipt.reversal_reason,
        reversedAt: receipt.reversed_at,
        logo: await loadLogoDataUri(receipt.business_snapshot.logo_path),
        generatedAt: new Date().toISOString(),
      },
    }) as never,
  );
  return { buffer, filename: `${receipt.receipt_number}.pdf` };
}

function toKobo(value: string): bigint {
  const [naira, frac = ""] = value.split(".");
  const negative = naira.startsWith("-");
  const kobo = BigInt(naira.replace("-", "") || "0") * BigInt(100) + BigInt((frac + "00").slice(0, 2));
  return negative ? -kobo : kobo;
}

function koboToString(kobo: bigint): string {
  const neg = kobo < BigInt(0);
  const abs = neg ? -kobo : kobo;
  return `${neg ? "-" : ""}${abs / BigInt(100)}.${(abs % BigInt(100)).toString().padStart(2, "0")}`;
}

/** Response helper shared by the PDF routes. */
export function pdfResponse(buffer: Buffer, filename: string, download: boolean) {
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

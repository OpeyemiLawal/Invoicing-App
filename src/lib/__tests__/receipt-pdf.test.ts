import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { registerPdfFonts } from "@/lib/pdf/fonts";
import { ReceiptDocument, type ReceiptPdfData } from "@/lib/pdf/receipt-document";

/** A receipt with every optional line filled in. */
const FULL: ReceiptPdfData = {
  receiptNumber: "RCT-2026-0001",
  paymentNumber: "PAY-2026-0001",
  issuedAt: "2026-12-23T09:00:00Z",
  paidAt: "2026-12-23T09:00:00Z",
  business: {
    name: "Sample Business",
    phone: "0800 000 0000",
    email: "hello@example.com",
    address: "Shop 14, Second Floor, Sample Plaza, 120 Long Example Road, Ikeja, Lagos",
    logo_path: null,
    invoice_footer: null,
    receipt_footer: "Alterations are free within 14 days of collection. Please bring this receipt with you when you come.",
  },
  customer: {
    name: "Sample Customer",
    phone: "0803 000 0000",
    email: "customer@example.com",
    address: "25 Another Long Example Street, Surulere, Lagos",
  },
  invoiceNumber: "INV-2026-0001",
  invoiceTotal: "100000.00",
  amount: "40000.00",
  method: "bank_transfer",
  transactionReference: "TRF-0012345",
  totalPaidToDate: "40000.00",
  balanceAfter: "60000.00",
  isReversed: false,
  reversalReason: null,
  reversedAt: null,
  logo: null,
  generatedAt: "2026-12-23T09:00:00Z",
};

describe("receipt PDF", () => {
  it("fits on one A5 page with every optional line filled in", async () => {
    registerPdfFonts();
    const pdf = await renderToBuffer(createElement(ReceiptDocument, { d: FULL }) as never);
    expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  });
});

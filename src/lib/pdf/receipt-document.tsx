import { Document, Page, Text, View } from "@react-pdf/renderer";

import { formatDateTime, formatNaira } from "@/lib/format";
import { isZeroAmount, percentCollected } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/invoices/status";
import { RECEIPT_THANKS, RECEIPT_WELCOME_BACK } from "@/lib/receipt-message";
import type { BusinessSnapshot, CustomerSnapshot, PaymentMethod } from "@/lib/supabase/database.types";
import { BusinessHeader, CustomerBlock } from "@/lib/pdf/invoice-document";
import { C, s } from "@/lib/pdf/styles";
import { PdfTape, PdfTapeEdge, PdfWatermark } from "@/lib/pdf/tape";

/** A5 is 419.53pt wide; the page has 32pt side margins. */
const A5_WIDTH = 419.53;
const A5_CONTENT = A5_WIDTH - 64;
const A5_HEIGHT = 595.28;

export type ReceiptPdfData = {
  receiptNumber: string;
  paymentNumber: string;
  issuedAt: string;
  paidAt: string;
  business: BusinessSnapshot;
  customer: CustomerSnapshot;
  invoiceNumber: string;
  invoiceTotal: string;
  amount: string;
  method: PaymentMethod;
  transactionReference: string | null;
  totalPaidToDate: string;
  balanceAfter: string;
  isReversed: boolean;
  reversalReason: string | null;
  reversedAt: string | null;
  logo: string | null;
  generatedAt: string;
};

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={[s.totalRow, { borderBottomWidth: 0.75, borderColor: C.border, paddingVertical: 3.5 }]}>
      <Text style={bold ? s.bold : s.muted}>{label}</Text>
      <Text style={bold ? [s.bold, { color: C.ink }] : undefined}>{value}</Text>
    </View>
  );
}

export function ReceiptDocument({ d }: { d: ReceiptPdfData }) {
  return (
    <Document title={`Receipt ${d.receiptNumber}`} author={d.business.name} creator="Body Amor">
      <Page size="A5" style={[s.page, { paddingHorizontal: 32, paddingTop: 26, paddingBottom: 16, fontSize: 9 }]}>
        <PdfTapeEdge width={A5_WIDTH} />
        <PdfWatermark pageWidth={A5_WIDTH} pageHeight={A5_HEIGHT} fontSize={84} />
        {d.isReversed ? (
          <Text style={[s.stamp, { color: C.danger, top: 405, left: 40, fontSize: 56 }]} fixed>
            REVERSED
          </Text>
        ) : null}

        <View style={[s.header, { marginTop: 10, marginBottom: 12 }]}>
          <BusinessHeader business={d.business} logo={d.logo} />
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[s.docTitle, { fontSize: 30 }]}>Receipt</Text>
            <Text style={s.docNumber}>{d.receiptNumber}</Text>
            <Text style={[s.muted, { textAlign: "right" }]}>{formatDateTime(d.issuedAt)}</Text>
          </View>
        </View>

        {d.isReversed ? (
          <View style={[s.banner, { borderColor: C.danger }]}>
            <Text style={[s.bold, { color: C.danger }]}>
              Reversed{d.reversedAt ? ` on ${formatDateTime(d.reversedAt)}` : ""}. This payment no longer counts towards the invoice.
            </Text>
            {d.reversalReason ? <Text>Reason: {d.reversalReason}</Text> : null}
          </View>
        ) : null}

        <View style={[s.section, { marginBottom: 12 }]}>
          <CustomerBlock label="Received from" customer={d.customer} />
        </View>

        <View style={{ marginBottom: 10 }}>
          <Text style={s.label}>Amount received</Text>
          <Text style={[s.display, { fontSize: 32, marginVertical: 2 }]}>{formatNaira(d.amount)}</Text>
          <Text style={s.muted}>
            {PAYMENT_METHOD_LABELS[d.method]}, {formatDateTime(d.paidAt)}
          </Text>
        </View>

        <Row label="Payment reference" value={d.paymentNumber} />
        {d.transactionReference ? <Row label="Bank / POS reference" value={d.transactionReference} /> : null}
        <Row label="For invoice" value={d.invoiceNumber} />
        <Row label="Invoice total" value={formatNaira(d.invoiceTotal)} />
        <Row label="Total paid to date" value={formatNaira(d.totalPaidToDate)} />
        <Row label="Balance after this payment" value={formatNaira(d.balanceAfter)} bold />

        {!d.isReversed && !isZeroAmount(d.invoiceTotal) ? (
          <View style={{ marginTop: 10 }} wrap={false}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
              <Text style={s.label}>Invoice {d.invoiceNumber} paid so far</Text>
              <Text style={s.label}>
                {formatNaira(d.totalPaidToDate)} of {formatNaira(d.invoiceTotal)}
              </Text>
            </View>
            <PdfTape width={A5_CONTENT} height={14} percent={percentCollected(d.totalPaidToDate, d.invoiceTotal)} />
          </View>
        ) : null}

        <Text style={{ marginTop: 8, color: C.muted, fontSize: 8 }}>
          This receipt acknowledges the payment shown above.{" "}
          {isZeroAmount(d.balanceAfter)
            ? "The invoice was fully paid with this payment."
            : "It does not mean the invoice is fully paid."}{" "}
          Figures are as at the time of this payment.
        </Text>

        {/* No thank-you on a reversed payment */}
        {!d.isReversed ? (
          <View style={{ marginTop: 10, alignItems: "center" }} wrap={false}>
            <Text style={[s.bold, { fontSize: 11, color: C.ink, textAlign: "center" }]}>{RECEIPT_THANKS}</Text>
            <Text style={[s.muted, { marginTop: 1, textAlign: "center" }]}>{RECEIPT_WELCOME_BACK}</Text>
          </View>
        ) : null}

        <View style={[s.footer, { marginTop: 9, paddingTop: 6 }]} wrap={false}>
          {d.business.receipt_footer ? <Text style={{ color: C.text, fontSize: 9.5 }}>{d.business.receipt_footer}</Text> : null}
          <Text style={{ marginTop: 4 }}>Amounts in Nigerian Naira (₦). Generated {formatDateTime(d.generatedAt)}.</Text>
        </View>
      </Page>
    </Document>
  );
}

import { Document, Page, Text, View } from "@react-pdf/renderer";

import { formatDateTime, formatNaira } from "@/lib/format";
import { isZeroAmount } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/invoices/status";
import type { BusinessSnapshot, CustomerSnapshot, PaymentMethod } from "@/lib/supabase/database.types";
import { BusinessHeader, CustomerBlock } from "@/lib/pdf/invoice-document";
import { C, s } from "@/lib/pdf/styles";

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
    <View style={[s.totalRow, { borderBottomWidth: 1, borderColor: C.border, paddingVertical: 6 }]}>
      <Text style={bold ? s.bold : s.muted}>{label}</Text>
      <Text style={bold ? s.bold : undefined}>{value}</Text>
    </View>
  );
}

export function ReceiptDocument({ d }: { d: ReceiptPdfData }) {
  return (
    <Document title={`Receipt ${d.receiptNumber}`} author={d.business.name} creator="Tailor Manager">
      <Page size="A5" style={[s.page, { padding: 32 }]}>
        {d.isReversed ? (
          <Text style={[s.stamp, { color: C.danger, top: 250, left: 40, fontSize: 60 }]} fixed>
            REVERSED
          </Text>
        ) : null}

        <View style={s.header}>
          <BusinessHeader business={d.business} logo={d.logo} />
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.docTitle}>RECEIPT</Text>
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

        <View style={s.section}>
          <CustomerBlock label="Received from" customer={d.customer} />
        </View>

        <View style={{ backgroundColor: C.soft, padding: 12, borderRadius: 4, marginBottom: 14 }}>
          <Text style={s.label}>Amount received</Text>
          <Text style={s.bigAmount}>{formatNaira(d.amount)}</Text>
          <Text style={s.muted}>
            {PAYMENT_METHOD_LABELS[d.method]} · {formatDateTime(d.paidAt)}
          </Text>
        </View>

        <Row label="Payment reference" value={d.paymentNumber} />
        {d.transactionReference ? <Row label="Bank / POS reference" value={d.transactionReference} /> : null}
        <Row label="For invoice" value={d.invoiceNumber} />
        <Row label="Invoice total" value={formatNaira(d.invoiceTotal)} />
        <Row label="Total paid to date" value={formatNaira(d.totalPaidToDate)} />
        <Row label="Balance after this payment" value={formatNaira(d.balanceAfter)} bold />

        <Text style={{ marginTop: 12, color: C.muted }}>
          This receipt acknowledges the payment shown above.{" "}
          {isZeroAmount(d.balanceAfter)
            ? "The invoice was fully paid with this payment."
            : "It does not mean the invoice is fully paid."}{" "}
          Figures are as at the time of this payment.
        </Text>

        <View style={s.footer}>
          {d.business.receipt_footer ? <Text style={{ color: C.text }}>{d.business.receipt_footer}</Text> : null}
          <Text style={{ marginTop: 4 }}>Amounts in Nigerian Naira (₦). Generated {formatDateTime(d.generatedAt)}.</Text>
        </View>
      </Page>
    </Document>
  );
}

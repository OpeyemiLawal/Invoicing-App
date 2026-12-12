import { Document, Image, Page, Text, View } from "@react-pdf/renderer";

import { formatDateOnly } from "@/lib/dates";
import { formatDateTime, formatNaira } from "@/lib/format";
import { isZeroAmount, percentCollected } from "@/lib/money";
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/invoices/status";
import type { BusinessSnapshot, CustomerSnapshot, PaymentMethod, PaymentStatus } from "@/lib/supabase/database.types";
import { C, s } from "@/lib/pdf/styles";
import { PdfTape, PdfTapeEdge, PdfWatermark } from "@/lib/pdf/tape";

/** A4 is 595.28pt wide; the page has 44pt side margins. */
const A4_WIDTH = 595.28;
const A4_CONTENT = A4_WIDTH - 88;
const A4_HEIGHT = 841.89;

export type InvoicePdfData = {
  status: "draft" | "issued" | "void";
  paymentStatus: PaymentStatus;
  invoiceNumber: string | null;
  issueDate: string;
  dueDate: string | null;
  business: BusinessSnapshot;
  customer: CustomerSnapshot;
  items: { description: string; quantity: number; unit_price: string; line_total: string }[];
  subtotal: string;
  discount: string;
  total: string;
  amountPaid: string;
  balanceDue: string;
  notes: string | null;
  voidReason: string | null;
  payments: { payment_number: string; paid_at: string; method: PaymentMethod; amount: string; is_reversed: boolean }[];
  logo: string | null;
  generatedAt: string;
};

export function BusinessHeader({ business, logo }: { business: BusinessSnapshot; logo: string | null }) {
  return (
    <View style={s.brandBlock}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
      {logo ? <Image src={logo} style={s.logo} /> : null}
      <View>
        <Text style={s.businessName}>{business.name}</Text>
        {business.address ? <Text style={s.muted}>{business.address}</Text> : null}
        {business.phone ? <Text style={s.muted}>{business.phone}</Text> : null}
        {business.email ? <Text style={s.muted}>{business.email}</Text> : null}
      </View>
    </View>
  );
}

export function CustomerBlock({ label, customer }: { label: string; customer: CustomerSnapshot }) {
  return (
    <View style={{ maxWidth: 260 }}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.bold}>{customer.name}</Text>
      {customer.phone ? <Text>{customer.phone}</Text> : null}
      {customer.email ? <Text>{customer.email}</Text> : null}
      {customer.address ? <Text style={s.muted}>{customer.address}</Text> : null}
    </View>
  );
}

export function InvoiceDocument({ d }: { d: InvoicePdfData }) {
  const title = d.invoiceNumber ? `Invoice ${d.invoiceNumber}` : "Draft invoice";
  const issued = d.status === "issued";
  const statusColor = d.paymentStatus === "paid" ? C.success : d.paymentStatus === "overdue" ? C.danger : C.ink;
  return (
    <Document title={title} author={d.business.name} creator="Body Amor">
      <Page size="A4" style={s.page}>
        <PdfTapeEdge width={A4_WIDTH} />
        <PdfWatermark pageWidth={A4_WIDTH} pageHeight={A4_HEIGHT} fontSize={120} />
        {!issued ? (
          <Text style={[s.stamp, { color: d.status === "void" ? C.danger : C.muted, top: 210, left: 70 }]} fixed>
            {d.status === "void" ? "VOID" : "DRAFT"}
          </Text>
        ) : null}

        <View style={s.header}>
          <BusinessHeader business={d.business} logo={d.logo} />
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.docTitle}>Invoice</Text>
            <Text style={s.docNumber}>{d.invoiceNumber ?? "Draft, not yet issued"}</Text>
            <View style={s.metaRow}>
              <Text style={s.muted}>Issued</Text>
              <Text>{formatDateOnly(d.issueDate)}</Text>
            </View>
            {d.dueDate ? (
              <View style={s.metaRow}>
                <Text style={s.muted}>Due</Text>
                <Text>{formatDateOnly(d.dueDate)}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {d.status === "void" ? (
          <View style={[s.banner, { borderColor: C.danger }]}>
            <Text style={[s.bold, { color: C.danger }]}>This invoice has been voided and is not payable.</Text>
            {d.voidReason ? <Text>Reason: {d.voidReason}</Text> : null}
          </View>
        ) : null}

        <View style={[s.section, { alignItems: "flex-end" }]}>
          <CustomerBlock label="Bill to" customer={d.customer} />
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.label}>{issued ? (isZeroAmount(d.balanceDue) ? "Paid in full" : "Balance due") : "Total"}</Text>
            <Text style={[s.display, { fontSize: 30 }]}>
              {formatNaira(issued && !isZeroAmount(d.balanceDue) ? d.balanceDue : d.total)}
            </Text>
            {issued ? (
              <Text style={[s.bold, { color: statusColor, marginTop: 4 }]}>{PAYMENT_STATUS_LABELS[d.paymentStatus]}</Text>
            ) : null}
          </View>
        </View>

        <View style={s.table}>
          <View style={s.th} fixed>
            <Text style={[s.colDesc, s.thText]}>Item</Text>
            <Text style={[s.colQty, s.thText]}>Qty</Text>
            <Text style={[s.colPrice, s.thText]}>Unit price</Text>
            <Text style={[s.colTotal, s.thText]}>Amount</Text>
          </View>
          {d.items.map((item, i) => (
            <View key={i} style={s.tr} wrap={false}>
              <Text style={s.colDesc}>{item.description}</Text>
              <Text style={s.colQty}>{item.quantity}</Text>
              <Text style={s.colPrice}>{formatNaira(item.unit_price)}</Text>
              <Text style={[s.colTotal, s.bold]}>{formatNaira(item.line_total)}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          <View style={s.totalRow}>
            <Text style={s.muted}>Subtotal</Text>
            <Text>{formatNaira(d.subtotal)}</Text>
          </View>
          {!isZeroAmount(d.discount) ? (
            <View style={s.totalRow}>
              <Text style={s.muted}>Discount</Text>
              <Text>-{formatNaira(d.discount)}</Text>
            </View>
          ) : null}
          <View style={s.grandRow}>
            <Text style={s.bold}>Total</Text>
            <Text style={s.bold}>{formatNaira(d.total)}</Text>
          </View>
          {issued ? (
            <>
              <View style={s.totalRow}>
                <Text style={s.muted}>Amount paid</Text>
                <Text>{formatNaira(d.amountPaid)}</Text>
              </View>
              <View style={s.totalRow}>
                <Text style={s.bold}>Balance due</Text>
                <Text style={[s.bold, { color: C.ink }]}>{formatNaira(d.balanceDue)}</Text>
              </View>
            </>
          ) : null}
        </View>

        {issued && !isZeroAmount(d.total) ? (
          <View style={{ marginTop: 22 }} wrap={false}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 5 }}>
              <Text style={s.label}>Paid so far</Text>
              <Text style={s.label}>
                {formatNaira(d.amountPaid)} of {formatNaira(d.total)}
              </Text>
            </View>
            <PdfTape width={A4_CONTENT} percent={percentCollected(d.amountPaid, d.total)} />
          </View>
        ) : null}

        {issued && d.payments.length ? (
          <View style={{ marginTop: 20 }} wrap={false}>
            <Text style={s.label}>Payments received</Text>
            {d.payments.map((p) => (
              <View key={p.payment_number} style={[s.totalRow, { borderBottomWidth: 0.75, borderColor: C.border, paddingVertical: 5 }]}>
                <Text style={p.is_reversed ? s.muted : undefined}>
                  {p.payment_number}, {formatDateTime(p.paid_at)}, {PAYMENT_METHOD_LABELS[p.method]}
                  {p.is_reversed ? " (reversed, not counted)" : ""}
                </Text>
                <Text style={p.is_reversed ? [s.muted, { textDecoration: "line-through" }] : s.bold}>{formatNaira(p.amount)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {d.notes ? (
          <View style={{ marginTop: 20 }}>
            <Text style={s.label}>Notes</Text>
            <Text>{d.notes}</Text>
          </View>
        ) : null}

        <View style={s.footer}>
          {d.business.invoice_footer ? <Text style={{ color: C.text, fontSize: 9.5 }}>{d.business.invoice_footer}</Text> : null}
          <Text style={{ marginTop: 4 }}>Amounts in Nigerian Naira (₦). Generated {formatDateTime(d.generatedAt)}.</Text>
        </View>
      </Page>
    </Document>
  );
}

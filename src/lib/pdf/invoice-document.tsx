import { Document, Image, Page, Text, View } from "@react-pdf/renderer";

import { formatDateOnly } from "@/lib/dates";
import { formatDateTime, formatNaira } from "@/lib/format";
import { isZeroAmount } from "@/lib/money";
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/invoices/status";
import type { BusinessSnapshot, CustomerSnapshot, PaymentMethod, PaymentStatus } from "@/lib/supabase/database.types";
import { C, s } from "@/lib/pdf/styles";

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
  return (
    <Document title={title} author={d.business.name} creator="Tailor Manager">
      <Page size="A4" style={s.page}>
        {d.status !== "issued" ? (
          <Text style={[s.stamp, { color: d.status === "void" ? C.danger : C.muted }]} fixed>
            {d.status === "void" ? "VOID" : "DRAFT"}
          </Text>
        ) : null}

        <View style={s.header}>
          <BusinessHeader business={d.business} logo={d.logo} />
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.docTitle}>INVOICE</Text>
            <Text style={s.docNumber}>{d.invoiceNumber ?? "Draft – not yet issued"}</Text>
            <View style={s.metaRow}>
              <Text style={s.muted}>Date:</Text>
              <Text>{formatDateOnly(d.issueDate)}</Text>
            </View>
            {d.dueDate ? (
              <View style={s.metaRow}>
                <Text style={s.muted}>Due:</Text>
                <Text>{formatDateOnly(d.dueDate)}</Text>
              </View>
            ) : null}
            {d.status === "issued" ? (
              <View style={s.metaRow}>
                <Text style={s.muted}>Status:</Text>
                <Text style={[s.bold, { color: d.paymentStatus === "paid" ? C.success : d.paymentStatus === "overdue" ? C.danger : C.text }]}>
                  {PAYMENT_STATUS_LABELS[d.paymentStatus]}
                </Text>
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

        <View style={s.section}>
          <CustomerBlock label="Bill to" customer={d.customer} />
        </View>

        <View style={s.table}>
          <View style={s.th} fixed>
            <Text style={[s.colDesc, s.bold]}>Item</Text>
            <Text style={[s.colQty, s.bold]}>Qty</Text>
            <Text style={[s.colPrice, s.bold]}>Unit price</Text>
            <Text style={[s.colTotal, s.bold]}>Amount</Text>
          </View>
          {d.items.map((item, i) => (
            <View key={i} style={s.tr} wrap={false}>
              <Text style={s.colDesc}>{item.description}</Text>
              <Text style={s.colQty}>{item.quantity}</Text>
              <Text style={s.colPrice}>{formatNaira(item.unit_price)}</Text>
              <Text style={s.colTotal}>{formatNaira(item.line_total)}</Text>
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
          {d.status === "issued" ? (
            <>
              <View style={s.totalRow}>
                <Text style={s.muted}>Amount paid</Text>
                <Text>{formatNaira(d.amountPaid)}</Text>
              </View>
              <View style={s.totalRow}>
                <Text style={s.bold}>Balance due</Text>
                <Text style={s.bold}>{formatNaira(d.balanceDue)}</Text>
              </View>
            </>
          ) : null}
        </View>

        {d.status === "issued" && d.payments.length ? (
          <View style={{ marginTop: 18 }} wrap={false}>
            <Text style={s.label}>Payments received</Text>
            {d.payments.map((p) => (
              <View key={p.payment_number} style={[s.totalRow, { borderBottomWidth: 1, borderColor: C.border }]}>
                <Text style={p.is_reversed ? s.muted : undefined}>
                  {p.payment_number} · {formatDateTime(p.paid_at)} · {PAYMENT_METHOD_LABELS[p.method]}
                  {p.is_reversed ? " · REVERSED (not counted)" : ""}
                </Text>
                <Text style={p.is_reversed ? s.muted : undefined}>{formatNaira(p.amount)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {d.notes ? (
          <View style={{ marginTop: 18 }}>
            <Text style={s.label}>Notes</Text>
            <Text>{d.notes}</Text>
          </View>
        ) : null}

        <View style={s.footer}>
          {d.business.invoice_footer ? <Text style={{ color: C.text }}>{d.business.invoice_footer}</Text> : null}
          <Text style={{ marginTop: 4 }}>Amounts in Nigerian Naira (₦). Generated {formatDateTime(d.generatedAt)}.</Text>
        </View>
      </Page>
    </Document>
  );
}

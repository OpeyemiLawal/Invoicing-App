import { z } from "zod";

import { normaliseNairaInput, parseNairaToKobo } from "@/lib/money";
import { isLocalDateTime } from "@/lib/dates";
import { isPaymentMethod } from "@/lib/invoices/status";
import type { PaymentMethod } from "@/lib/supabase/database.types";
import { dateOnly, optionalDateOnly, optionalText, uuid } from "@/lib/validation/shared";

const MAX_KOBO = BigInt(1_000_000_000) * BigInt(100); // ₦1,000,000,000

const nairaAmount = (label: string, { allowZero }: { allowZero: boolean }) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label.toLowerCase()}`)
    .refine((v) => parseNairaToKobo(v) !== null, `${label}: enter an amount like 15000 or 15000.50`)
    .refine((v) => {
      const kobo = parseNairaToKobo(v);
      return kobo === null || (allowZero ? kobo >= BigInt(0) : kobo > BigInt(0));
    }, `${label} must be more than zero`)
    .refine((v) => {
      const kobo = parseNairaToKobo(v);
      return kobo === null || kobo <= MAX_KOBO;
    }, `${label} is too large`);

export const invoiceItemSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Describe the item")
    .max(300, "Description must be 300 characters or fewer"),
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, "Enter a whole number")
    .refine((v) => Number(v) >= 1 && Number(v) <= 1000, "Quantity must be between 1 and 1,000"),
  unitPrice: nairaAmount("Price", { allowZero: true }),
});

export const invoiceDraftSchema = z
  .object({
    customerId: uuid,
    issueDate: dateOnly("Issue date"),
    dueDate: optionalDateOnly("Due date"),
    discount: z
      .string()
      .trim()
      .transform((v) => (v === "" ? "0" : v))
      .pipe(nairaAmount("Discount", { allowZero: true })),
    notes: optionalText(2000, "Notes"),
    items: z.array(invoiceItemSchema).min(1, "Add at least one item").max(50, "At most 50 items"),
  })
  .refine((v) => v.dueDate === null || v.dueDate >= v.issueDate, {
    path: ["dueDate"],
    message: "Due date cannot be before the issue date",
  })
  .refine(
    (v) => {
      const subtotal = v.items.reduce((sum, i) => {
        const price = parseNairaToKobo(i.unitPrice);
        return price === null ? sum : sum + price * BigInt(i.quantity);
      }, BigInt(0));
      const discount = parseNairaToKobo(v.discount);
      return discount === null || discount <= subtotal;
    },
    { path: ["discount"], message: "The discount cannot be more than the subtotal" },
  );

export type InvoiceDraftFormValues = z.input<typeof invoiceDraftSchema>;
export type InvoiceDraftValues = z.output<typeof invoiceDraftSchema>;

/** Items in the exact shape the database functions expect (strings, never floats). */
export function toInvoiceItemsPayload(items: InvoiceDraftValues["items"]) {
  return items.map((i) => ({
    description: i.description,
    quantity: i.quantity,
    unit_price: normaliseNairaInput(i.unitPrice),
  }));
}

export const paymentSchema = z.object({
  amount: nairaAmount("Amount", { allowZero: false }),
  method: z
    .string()
    .refine((v): v is PaymentMethod => isPaymentMethod(v), "Choose how the customer paid")
    .transform((v) => v as PaymentMethod),
  paidAt: z
    .string()
    .trim()
    .refine(isLocalDateTime, "Enter the date and time of the payment"),
  reference: optionalText(100, "Reference"),
  notes: optionalText(1000, "Notes"),
});

export type PaymentFormValues = z.input<typeof paymentSchema>;
export type PaymentValues = z.output<typeof paymentSchema>;

export const reasonSchema = z
  .string()
  .trim()
  .min(3, "Give a short reason (at least 3 characters)")
  .max(500, "Reason must be 500 characters or fewer");

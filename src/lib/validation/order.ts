import { z } from "zod";

import { parseNairaToKobo, normaliseNairaInput } from "@/lib/money";
import { dateOnly, optionalDateOnly, optionalText, uuid } from "@/lib/validation/shared";

export const CLOTHING_CATEGORIES = [
  "Agbada",
  "Kaftan",
  "Senator",
  "Buba and Sokoto",
  "Shirt",
  "Trousers",
  "Suit",
  "Native wear",
  "Gown",
  "Skirt and Blouse",
  "Iro and Buba",
  "Jumpsuit",
  "Alteration",
] as const;

const MAX_UNIT_PRICE_KOBO = BigInt(1_000_000_000) * BigInt(100); // ₦1,000,000,000

export const orderItemSchema = z.object({
  category: z
    .string()
    .trim()
    .min(1, "Enter the clothing type")
    .max(60, "Clothing type must be 60 characters or fewer"),
  description: optionalText(1000, "Description"),
  /** optional garment style, e.g. Trousers > Bootcut ("" = none) */
  styleId: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || uuid.safeParse(v).success, "Choose a style from the list")
    .transform((v) => (v ? v : null)),
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, "Enter a whole number")
    .refine((v) => Number(v) >= 1 && Number(v) <= 1000, "Quantity must be between 1 and 1,000"),
  unitPrice: z
    .string()
    .trim()
    .min(1, "Enter the agreed price")
    .refine((v) => parseNairaToKobo(v) !== null, "Enter an amount like 15000 or 15000.50")
    .refine((v) => {
      const kobo = parseNairaToKobo(v);
      return kobo === null || kobo <= MAX_UNIT_PRICE_KOBO;
    }, "That amount is too large"),
});

export const orderSchema = z
  .object({
    customerId: uuid,
    measurementProfileId: z
      .string()
      .trim()
      .refine((v) => v === "" || uuid.safeParse(v).success, "Invalid measurement set")
      .transform((v) => (v === "" ? null : v)),
    orderDate: dateOnly("Order date"),
    expectedDeliveryDate: optionalDateOnly("Delivery date"),
    notes: optionalText(2000, "Special instructions"),
    items: z.array(orderItemSchema).min(1, "Add at least one item").max(50, "An order can have at most 50 items"),
  })
  .refine((v) => v.expectedDeliveryDate === null || v.expectedDeliveryDate >= v.orderDate, {
    path: ["expectedDeliveryDate"],
    message: "Delivery date cannot be before the order date",
  });

export type OrderFormValues = z.input<typeof orderSchema>;
export type OrderValues = z.output<typeof orderSchema>;

/** Items in the exact shape public.create_order()/update_order() expect. */
export function toOrderItemsPayload(items: OrderValues["items"]) {
  return items.map((item) => ({
    category: item.category,
    description: item.description,
    style_id: item.styleId,
    quantity: Number(item.quantity),
    // exact decimal string, e.g. "15000.50"; never a float
    unit_price: normaliseNairaInput(item.unitPrice),
  }));
}

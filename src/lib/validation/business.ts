import { z } from "zod";

/** Trims text and turns empty strings into null (for optional DB columns). */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .transform((v) => (v === "" ? null : v));

export const businessNameSchema = z
  .string()
  .trim()
  .min(1, "Enter your business name")
  .max(120, "Business name must be 120 characters or fewer");

export const setupBusinessSchema = z.object({
  businessName: businessNameSchema,
});
export type SetupBusinessInput = z.input<typeof setupBusinessSchema>;

export const businessSettingsSchema = z.object({
  businessName: businessNameSchema,
  phone: optionalText(30, "Phone number").refine(
    (v) => v === null || /^[+(\d][\d\s()-]{5,29}$/.test(v),
    "Enter a valid phone number, e.g. 0801 234 5678 or +234 801 234 5678",
  ),
  email: optionalText(254, "Email").refine(
    (v) => v === null || z.email().safeParse(v).success,
    "Enter a valid email address",
  ),
  address: optionalText(500, "Address"),
  invoiceFooter: optionalText(1000, "Invoice footer"),
  receiptFooter: optionalText(1000, "Receipt footer"),
});

/** What the form holds (strings). */
export type BusinessSettingsFormValues = z.input<typeof businessSettingsSchema>;
/** What gets saved (empty strings become null). */
export type BusinessSettingsValues = z.output<typeof businessSettingsSchema>;

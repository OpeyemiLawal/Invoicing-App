import { z } from "zod";

import { optionalEmail, optionalText, requiredPhone } from "@/lib/validation/shared";

export const customerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter the customer's full name")
    .max(120, "Name must be 120 characters or fewer"),
  phone: requiredPhone,
  email: optionalEmail,
  address: optionalText(500, "Address"),
  notes: optionalText(2000, "Notes"),
});

export type CustomerFormValues = z.input<typeof customerSchema>;
export type CustomerValues = z.output<typeof customerSchema>;

/** Digits only, matching customers.phone_digits in the database. */
export function phoneDigits(phone: string) {
  return phone.replace(/\D/g, "");
}

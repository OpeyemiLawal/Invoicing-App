import { z } from "zod";

import {
  optionalEmail,
  optionalText,
  PHONE_HINT,
  PHONE_PATTERN,
} from "@/lib/validation/shared";

export const GENDERS = ["male", "female"] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABELS: Record<Gender, string> = { male: "Male", female: "Female" };

export const customerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter the customer's full name")
    .max(120, "Name must be 120 characters or fewer"),
  // The form starts empty (""), so accept any string and require male/female.
  gender: z
    .string()
    .refine((v): v is Gender => (GENDERS as readonly string[]).includes(v), "Choose male or female")
    .transform((v) => v as Gender),
  // Optional: empty becomes null. When given, it must look like a phone number.
  phone: optionalText(30, "Phone number").refine(
    (v) => v === null || PHONE_PATTERN.test(v),
    PHONE_HINT,
  ),
  email: optionalEmail,
  address: optionalText(500, "Address"),
  notes: optionalText(2000, "Notes"),
});

/** Form state (gender is "" until the user picks one). */
export type CustomerFormValues = z.input<typeof customerSchema>;
export type CustomerValues = z.output<typeof customerSchema>;

/** Digits only, matching customers.phone_digits in the database. */
export function phoneDigits(phone: string) {
  return phone.replace(/\D/g, "");
}

/** Escapes LIKE wildcards so a name is matched literally (case-insensitive). */
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

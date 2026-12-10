import { z } from "zod";

import { isDateOnly } from "@/lib/dates";

/** Trims text and turns empty strings into null (for optional DB columns). */
export const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .transform((v) => (v === "" ? null : v));

export const PHONE_PATTERN = /^[+(\d][\d\s()-]{5,29}$/;
export const PHONE_HINT = "Enter a valid phone number, e.g. 0801 234 5678 or +234 801 234 5678";

export const requiredPhone = z
  .string()
  .trim()
  .min(1, "Enter a phone number")
  .max(30, "Phone number must be 30 characters or fewer")
  .regex(PHONE_PATTERN, PHONE_HINT);

export const optionalEmail = optionalText(254, "Email").refine(
  (v) => v === null || z.email().safeParse(v).success,
  "Enter a valid email address",
);

export const dateOnly = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Choose the ${label.toLowerCase()}`)
    .refine(isDateOnly, `Enter a valid ${label.toLowerCase()}`);

export const optionalDateOnly = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || isDateOnly(v), `Enter a valid ${label.toLowerCase()}`)
    .transform((v) => (v === "" ? null : v));

export const uuid = z.uuid("Invalid reference");

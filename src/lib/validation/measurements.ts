import { z } from "zod";

import { dateOnly, optionalText } from "@/lib/validation/shared";

export const MEASUREMENT_UNIT = "cm";
export const MEASUREMENT_PATTERN = /^\d{1,3}(\.\d)?$/;

export const measurementFieldNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a field name")
  .max(60, "Field name must be 60 characters or fewer");

export const measurementFieldSchema = z.object({ name: measurementFieldNameSchema });
export type MeasurementFieldValues = z.input<typeof measurementFieldSchema>;

/**
 * A measurement set. `values` maps field id -> text typed by the user.
 * Empty fields are skipped; at least one value is required.
 */
export const measurementSetSchema = z
  .object({
    measuredOn: dateOnly("Measurement date"),
    notes: optionalText(1000, "Notes"),
    values: z.record(z.string(), z.string().trim()),
  })
  .superRefine((v, ctx) => {
    let filled = 0;
    for (const [fieldId, raw] of Object.entries(v.values)) {
      if (raw === "") continue;
      filled += 1;
      if (!MEASUREMENT_PATTERN.test(raw) || Number(raw) <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["values", fieldId],
          message: "Use a number between 0.1 and 999.9 (one decimal place)",
        });
      }
    }
    if (filled === 0) {
      ctx.addIssue({ code: "custom", path: ["values"], message: "Enter at least one measurement" });
    }
  });

export type MeasurementSetFormValues = z.input<typeof measurementSetSchema>;
export type MeasurementSetValues = z.output<typeof measurementSetSchema>;

/** Only the filled-in values, as the database function expects them. */
export function toMeasurementPayload(values: Record<string, string>) {
  return Object.entries(values)
    .filter(([, raw]) => raw.trim() !== "")
    .map(([templateId, raw]) => ({ template_id: templateId, value: raw.trim() }));
}

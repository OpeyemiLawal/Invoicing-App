import { z } from "zod";

import { parseValueKey } from "@/lib/measurements/layout";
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

/** A new field: which garment it belongs to, and whether it has a value per style. */
export const newMeasurementFieldSchema = z.object({
  name: measurementFieldNameSchema,
  garmentId: z.string().uuid().nullable(),
  variesByStyle: z.boolean(),
}).refine((v) => !v.variesByStyle || v.garmentId !== null, {
  path: ["variesByStyle"],
  message: "Only a garment's fields can vary by style",
});
export type NewMeasurementFieldValues = z.input<typeof newMeasurementFieldSchema>;

/** Garment and style names. */
export const garmentNameSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(40, "Name must be 40 characters or fewer"),
});
export type GarmentNameValues = z.input<typeof garmentNameSchema>;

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

/**
 * Only the filled-in values, as the database function expects them.
 * Keys are "<templateId>" or "<templateId>__<styleId>" (see valueKey).
 */
export function toMeasurementPayload(values: Record<string, string>) {
  return Object.entries(values)
    .filter(([, raw]) => raw.trim() !== "")
    .map(([key, raw]) => {
      const { templateId, styleId } = parseValueKey(key);
      return styleId
        ? { template_id: templateId, style_id: styleId, value: raw.trim() }
        : { template_id: templateId, value: raw.trim() };
    });
}

import { describe, expect, it } from "vitest";

import {
  buildFormSections,
  formKeys,
  groupRecorded,
  parseValueKey,
  valueKey,
  valueLabel,
  valuesForStyle,
  type RecordedValue,
} from "@/lib/measurements/layout";
import { previewValues } from "@/lib/measurements/overview";
import { measurementSetSchema, newMeasurementFieldSchema, toMeasurementPayload } from "@/lib/validation/measurements";
import { orderItemSchema, toOrderItemsPayload } from "@/lib/validation/order";

const T1 = "11111111-1111-4111-8111-111111111111";
const S1 = "22222222-2222-4222-8222-222222222222";

const garments = [
  { id: "g-trousers", name: "Trousers", sort_order: 20 },
  { id: "g-shirt", name: "Shirt / top", sort_order: 10 },
  { id: "g-hidden", name: "Cape", sort_order: 30, archived_at: "2026-01-01" },
];
const styles = [
  { id: "s-short", garment_id: "g-shirt", name: "Short sleeve", sort_order: 20 },
  { id: "s-long", garment_id: "g-shirt", name: "Long sleeve", sort_order: 10 },
  { id: "s-old", garment_id: "g-shirt", name: "Old", sort_order: 5, archived_at: "2026-01-01" },
  { id: "s-bootcut", garment_id: "g-trousers", name: "Bootcut", sort_order: 10 },
];
const fields = [
  { id: "f-chest", name: "Chest", sort_order: 10, garment_id: "g-shirt", varies_by_style: false },
  { id: "f-sleeve", name: "Sleeve length", sort_order: 60, garment_id: "g-shirt", varies_by_style: true },
  { id: "f-waist", name: "Waist", sort_order: 110, garment_id: "g-trousers", varies_by_style: false },
  { id: "f-cape", name: "Cape length", sort_order: 200, garment_id: "g-hidden", varies_by_style: false },
  { id: "f-hidden", name: "Neck", sort_order: 30, garment_id: "g-shirt", varies_by_style: false, archived_at: "x" },
  { id: "f-agbada", name: "Agbada length", sort_order: 300, garment_id: null, varies_by_style: false },
];

describe("value keys", () => {
  it("round-trips plain and per-style keys", () => {
    expect(valueKey(T1)).toBe(T1);
    expect(parseValueKey(valueKey(T1))).toEqual({ templateId: T1, styleId: null });
    expect(parseValueKey(valueKey(T1, S1))).toEqual({ templateId: T1, styleId: S1 });
  });
});

describe("buildFormSections", () => {
  const sections = buildFormSections(garments, styles, fields);

  it("orders garments, drops hidden garments, styles and fields, and puts Other last", () => {
    expect(sections.map((s) => s.garment?.name ?? "Other")).toEqual(["Shirt / top", "Trousers", "Other"]);
    expect(sections[0].styles.map((s) => s.name)).toEqual(["Long sleeve", "Short sleeve"]);
    expect(sections[0].fields.map((f) => f.name)).toEqual(["Chest", "Sleeve length"]);
  });

  it("gives a per-style field one key per active style", () => {
    expect(formKeys(sections)).toEqual([
      "f-chest",
      "f-sleeve__s-long",
      "f-sleeve__s-short",
      "f-waist",
      "f-agbada",
    ]);
  });

  it("skips a per-style field when its garment has no styles", () => {
    const s = buildFormSections(
      [{ id: "g", name: "G", sort_order: 1 }],
      [],
      [{ id: "f", name: "Len", sort_order: 1, garment_id: "g", varies_by_style: true }],
    );
    expect(s).toEqual([]);
  });
});

const recorded: RecordedValue[] = [
  { template_id: "f-waist", field_name: "Waist", unit: "cm", sort_order: 110, value: "86.0", garment_id: "g-trousers", garment_name: "Trousers" },
  { template_id: "f-sleeve", field_name: "Sleeve length", unit: "cm", sort_order: 60, value: "25.0", garment_id: "g-shirt", garment_name: "Shirt / top", style_id: "s-short", style_name: "Short sleeve", style_sort: 20 },
  { template_id: "f-sleeve", field_name: "Sleeve length", unit: "cm", sort_order: 60, value: "62.5", garment_id: "g-shirt", garment_name: "Shirt / top", style_id: "s-long", style_name: "Long sleeve", style_sort: 10 },
  { template_id: "f-chest", field_name: "Chest", unit: "cm", sort_order: 10, value: "102.5", garment_id: "g-shirt", garment_name: "Shirt / top" },
  { template_id: "f-old", field_name: "Agbada length", unit: "cm", sort_order: 5, value: "140.0" },
  { template_id: "f-len", field_name: "Trouser length", unit: "cm", sort_order: 160, value: "104.0", garment_id: "g-trousers", garment_name: "Trousers", style_id: "s-bootcut", style_name: "Bootcut", style_sort: 10 },
];

describe("groupRecorded", () => {
  const groups = groupRecorded(recorded);

  it("groups by garment in field order, with garment-less values last", () => {
    expect(groups.map((g) => g.garment)).toEqual(["Shirt / top", "Trousers", null]);
  });

  it("gathers per-style values under one field in style order", () => {
    const sleeve = groups[0].fields.find((f) => f.name === "Sleeve length")!;
    expect(sleeve.value).toBeNull();
    expect(sleeve.styles.map((s) => [s.name, s.value])).toEqual([
      ["Long sleeve", "62.5"],
      ["Short sleeve", "25.0"],
    ]);
    expect(groups[0].fields.map((f) => f.name)).toEqual(["Chest", "Sleeve length"]);
  });

  it("shows sets recorded before garments as one plain list", () => {
    const old = groupRecorded([recorded[4]]);
    expect(old).toHaveLength(1);
    expect(old[0].garment).toBeNull();
    expect(old[0].fields[0].value).toBe("140.0");
  });
});

describe("valuesForStyle", () => {
  it("keeps the garment's plain fields and only the chosen style's values", () => {
    const v = valuesForStyle(recorded, "g-shirt", "s-long");
    expect(v.map(valueLabel)).toEqual(["Chest", "Sleeve length (Long sleeve)"]);
  });
});

describe("previewValues", () => {
  it("prefers plain fields over per-style ones", () => {
    expect(previewValues(recorded, 3).map(valueLabel)).toEqual(["Agbada length", "Chest", "Waist"]);
  });
});

describe("measurement payload", () => {
  it("sends style_id only for per-style keys and skips blanks", () => {
    expect(toMeasurementPayload({ [T1]: "102.5", [valueKey(T1, S1)]: " 62.5 ", other: "" })).toEqual([
      { template_id: T1, value: "102.5" },
      { template_id: T1, style_id: S1, value: "62.5" },
    ]);
  });

  it("validates per-style values like any other", () => {
    const r = measurementSetSchema.safeParse({ measuredOn: "2026-12-01", notes: "", values: { [valueKey(T1, S1)]: "62.55" } });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["values", valueKey(T1, S1)]);
  });
});

describe("new field", () => {
  it("only lets a garment's field vary by style", () => {
    expect(newMeasurementFieldSchema.safeParse({ name: "Cuff", garmentId: T1, variesByStyle: true }).success).toBe(true);
    expect(newMeasurementFieldSchema.safeParse({ name: "Cuff", garmentId: null, variesByStyle: true }).success).toBe(false);
    expect(newMeasurementFieldSchema.safeParse({ name: " ", garmentId: null, variesByStyle: false }).success).toBe(false);
  });
});

describe("order item style", () => {
  const item = { category: "Trousers", description: "", quantity: "1", unitPrice: "15000" };

  it("is optional and becomes null when blank or missing", () => {
    expect(orderItemSchema.parse(item).styleId).toBeNull();
    expect(orderItemSchema.parse({ ...item, styleId: "" }).styleId).toBeNull();
  });

  it("must be a style id when given, and is sent to the database", () => {
    expect(orderItemSchema.safeParse({ ...item, styleId: "bootcut" }).success).toBe(false);
    const parsed = orderItemSchema.parse({ ...item, styleId: S1 });
    expect(toOrderItemsPayload([parsed])[0]).toMatchObject({ category: "Trousers", style_id: S1, unit_price: "15000.00" });
  });
});

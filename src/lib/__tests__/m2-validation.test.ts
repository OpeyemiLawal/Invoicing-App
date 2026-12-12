import { describe, expect, it } from "vitest";

import { customerSchema, escapeLike, phoneDigits } from "@/lib/validation/customer";
import { measurementSetSchema, toMeasurementPayload } from "@/lib/validation/measurements";
import { orderSchema, toOrderItemsPayload } from "@/lib/validation/order";

const CUSTOMER_ID = "0b5c7a1e-1234-4abc-8def-0123456789ab";
const FIELD_ID = "1b5c7a1e-1234-4abc-8def-0123456789ab";

describe("customerSchema", () => {
  const base = { fullName: " Ade ", gender: "male", phone: "", email: "", address: "", notes: "" };

  it("requires name and gender; phone and other fields are optional", () => {
    const v = customerSchema.parse(base);
    expect(v).toMatchObject({ fullName: "Ade", gender: "male", phone: null, email: null, address: null, notes: null });
    expect(customerSchema.safeParse({ ...base, fullName: "" }).success).toBe(false);
  });

  it("requires gender to be male or female", () => {
    expect(customerSchema.safeParse({ ...base, gender: "" }).success).toBe(false);
    expect(customerSchema.safeParse({ ...base, gender: "other" }).success).toBe(false);
    expect(customerSchema.safeParse({ ...base, gender: "female" }).success).toBe(true);
  });

  it("validates a phone number only when one is given", () => {
    expect(customerSchema.parse({ ...base, phone: " 0801 234 5678 " }).phone).toBe("0801 234 5678");
    expect(customerSchema.safeParse({ ...base, phone: "call me" }).success).toBe(false);
  });

  it("escapes LIKE wildcards in names used for duplicate checks", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });

  it("normalises phone digits for duplicate checks", () => {
    expect(phoneDigits("+234 (801) 234-5678")).toBe("2348012345678");
  });
});

describe("measurementSetSchema", () => {
  const base = { measuredOn: "2026-12-10", notes: "" };

  it("accepts values with one decimal place and skips empty fields", () => {
    const v = measurementSetSchema.parse({ ...base, values: { [FIELD_ID]: "102.5", other: "" } });
    expect(toMeasurementPayload(v.values)).toEqual([{ template_id: FIELD_ID, value: "102.5" }]);
  });

  it("requires at least one value", () => {
    expect(measurementSetSchema.safeParse({ ...base, values: { [FIELD_ID]: "" } }).success).toBe(false);
  });

  it.each(["0", "-5", "1000", "10.25", "abc"])("rejects %s", (value) => {
    expect(measurementSetSchema.safeParse({ ...base, values: { [FIELD_ID]: value } }).success).toBe(false);
  });
});

describe("orderSchema", () => {
  const item = { category: "Agbada", description: "", quantity: "2", unitPrice: "15,000.50" };
  const base = {
    customerId: CUSTOMER_ID,
    measurementProfileId: "",
    orderDate: "2026-12-10",
    expectedDeliveryDate: "2026-12-24",
    notes: "",
    items: [item],
  };

  it("accepts a valid order and sends exact price strings", () => {
    const v = orderSchema.parse(base);
    expect(v.measurementProfileId).toBeNull();
    expect(toOrderItemsPayload(v.items)).toEqual([
      { category: "Agbada", description: null, style_id: null, quantity: 2, unit_price: "15000.50" },
    ]);
  });

  it("rejects a delivery date before the order date", () => {
    expect(orderSchema.safeParse({ ...base, expectedDeliveryDate: "2026-12-09" }).success).toBe(false);
  });

  it("allows no delivery date", () => {
    expect(orderSchema.parse({ ...base, expectedDeliveryDate: "" }).expectedDeliveryDate).toBeNull();
  });

  it("requires at least one item", () => {
    expect(orderSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });

  it.each([
    ["quantity", "0"],
    ["quantity", "1.5"],
    ["unitPrice", "-100"],
    ["unitPrice", "10.555"],
    ["category", ""],
  ])("rejects item %s = %s", (field, value) => {
    expect(orderSchema.safeParse({ ...base, items: [{ ...item, [field]: value }] }).success).toBe(false);
  });

  it("rejects impossible dates", () => {
    expect(orderSchema.safeParse({ ...base, orderDate: "2026-02-30" }).success).toBe(false);
  });
});

describe("newRequestId", () => {
  it("returns a valid UUID v4 even without crypto.randomUUID", async () => {
    const { newRequestId } = await import("@/lib/request-id");
    const original = crypto.randomUUID;
    // simulate a non-secure (plain HTTP) page
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const id = newRequestId();
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(newRequestId()).not.toBe(id);
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
    }
  });
});

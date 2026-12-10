import { describe, expect, it } from "vitest";

import { isZeroAmount, percentOfKobo } from "@/lib/money";
import { isLocalDateTime, lagosLocalToIso, nowInLagosLocal } from "@/lib/dates";
import { invoiceDraftSchema, paymentSchema, reasonSchema, toInvoiceItemsPayload } from "@/lib/validation/invoice";
import { toWhatsAppNumber } from "@/components/documents/document-actions";

const CUSTOMER = "1b5c7a1e-1234-4abc-8def-0123456789ab";
const draft = {
  customerId: CUSTOMER,
  issueDate: "2026-12-10",
  dueDate: "",
  discount: "",
  notes: "",
  items: [{ description: "Agbada", quantity: "2", unitPrice: "35,000" }],
};

describe("percentOfKobo (discount helper, exact)", () => {
  it("10% of ₦100,000.00 is ₦10,000.00", () => {
    expect(percentOfKobo(BigInt(10_000_000), "10")).toBe(BigInt(1_000_000));
  });
  it("rounds half-up to the nearest kobo", () => {
    // 12.5% of ₦0.05 = 0.625 kobo -> 1 kobo
    expect(percentOfKobo(BigInt(5), "12.5")).toBe(BigInt(1));
    // 33.33% of ₦100.00 = ₦33.33
    expect(percentOfKobo(BigInt(10_000), "33.33")).toBe(BigInt(3_333));
  });
  it("rejects invalid or over-100 percentages", () => {
    expect(percentOfKobo(BigInt(100), "abc")).toBeNull();
    expect(percentOfKobo(BigInt(100), "100.01")).toBeNull();
    expect(percentOfKobo(BigInt(100), "1.234")).toBeNull();
  });
});

describe("isZeroAmount", () => {
  it.each(["0", "0.00", "00.0"])("%s is zero", (v) => expect(isZeroAmount(v)).toBe(true));
  it.each(["0.01", "10", "", null])("%s is not zero", (v) => expect(isZeroAmount(v)).toBe(false));
});

describe("payment date/time (Lagos)", () => {
  it("converts a Lagos wall-clock time to an exact instant", () => {
    expect(lagosLocalToIso("2026-12-10T14:05")).toBe("2026-12-10T14:05:00+01:00");
    expect(new Date(lagosLocalToIso("2026-12-10T00:30")).toISOString()).toBe("2026-12-09T23:30:00.000Z");
  });
  it("formats 'now' in Lagos time", () => {
    expect(nowInLagosLocal(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01T00:30");
  });
  it("validates datetime-local values", () => {
    expect(isLocalDateTime("2026-12-10T14:05")).toBe(true);
    expect(isLocalDateTime("2026-02-30T10:00")).toBe(false);
    expect(isLocalDateTime("2026-12-10T24:00")).toBe(false);
  });
});

describe("invoiceDraftSchema", () => {
  it("accepts a valid draft and sends exact price strings", () => {
    const v = invoiceDraftSchema.parse(draft);
    expect(v.discount).toBe("0");
    expect(toInvoiceItemsPayload(v.items)).toEqual([{ description: "Agbada", quantity: "2", unit_price: "35000.00" }]);
  });
  it("rejects a discount larger than the subtotal", () => {
    const r = invoiceDraftSchema.safeParse({ ...draft, discount: "70000.01" });
    expect(r.success).toBe(false);
    expect(invoiceDraftSchema.safeParse({ ...draft, discount: "70000" }).success).toBe(true);
  });
  it("rejects prices or discounts with more than 2 decimals", () => {
    expect(invoiceDraftSchema.safeParse({ ...draft, discount: "1.005" }).success).toBe(false);
    expect(invoiceDraftSchema.safeParse({ ...draft, items: [{ description: "X", quantity: "1", unitPrice: "1.005" }] }).success).toBe(false);
  });
  it("rejects a due date before the issue date", () => {
    expect(invoiceDraftSchema.safeParse({ ...draft, dueDate: "2026-12-09" }).success).toBe(false);
  });
  it("requires at least one item", () => {
    expect(invoiceDraftSchema.safeParse({ ...draft, items: [] }).success).toBe(false);
  });
});

describe("paymentSchema", () => {
  const base = { amount: "40000", method: "bank_transfer", paidAt: "2026-12-10T10:00", reference: "", notes: "" };
  it("accepts a valid payment", () => {
    expect(paymentSchema.parse(base)).toMatchObject({ amount: "40000", method: "bank_transfer", reference: null });
  });
  it.each(["0", "-5", "abc", "1.001"])("rejects amount %s", (amount) => {
    expect(paymentSchema.safeParse({ ...base, amount }).success).toBe(false);
  });
  it("requires a known method", () => {
    expect(paymentSchema.safeParse({ ...base, method: "" }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...base, method: "card" }).success).toBe(false);
  });
  it("requires a reason of at least 3 characters for reversals", () => {
    expect(reasonSchema.safeParse("no").success).toBe(false);
    expect(reasonSchema.safeParse("Bank reversed it").success).toBe(true);
  });
});

describe("toWhatsAppNumber", () => {
  it.each([
    ["0803 123 4567", "2348031234567"],
    ["+234 803 123 4567", "2348031234567"],
    [null, null],
    ["123", null],
  ])("%s -> %s", (input, out) => expect(toWhatsAppNumber(input)).toBe(out));
});

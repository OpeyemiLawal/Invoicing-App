import { describe, expect, it } from "vitest";

import { resetPasswordSchema, signInSchema } from "@/lib/validation/auth";
import { businessSettingsSchema, setupBusinessSchema } from "@/lib/validation/business";

const validSettings = {
  businessName: "  Ade Couture  ",
  phone: "0801 234 5678",
  email: "hello@adecouture.ng",
  address: "12 Allen Avenue, Ikeja, Lagos",
  invoiceFooter: "",
  receiptFooter: "Thank you!",
};

describe("businessSettingsSchema", () => {
  it("trims text and turns empty optional fields into null", () => {
    const result = businessSettingsSchema.parse(validSettings);
    expect(result.businessName).toBe("Ade Couture");
    expect(result.invoiceFooter).toBeNull();
    expect(result.receiptFooter).toBe("Thank you!");
  });

  it("requires a business name", () => {
    expect(businessSettingsSchema.safeParse({ ...validSettings, businessName: "   " }).success).toBe(
      false,
    );
  });

  it.each(["+234 801 234 5678", "08012345678", "(01) 234-5678"])("accepts phone %s", (phone) => {
    expect(businessSettingsSchema.safeParse({ ...validSettings, phone }).success).toBe(true);
  });

  it.each(["call me", "12", "<script>"])("rejects phone %s", (phone) => {
    expect(businessSettingsSchema.safeParse({ ...validSettings, phone }).success).toBe(false);
  });

  it("rejects an invalid email", () => {
    expect(businessSettingsSchema.safeParse({ ...validSettings, email: "nope" }).success).toBe(
      false,
    );
  });

  it("enforces length limits that match the database", () => {
    const long = { ...validSettings, businessName: "x".repeat(121) };
    expect(businessSettingsSchema.safeParse(long).success).toBe(false);
  });
});

describe("setupBusinessSchema", () => {
  it("accepts a trimmed name", () => {
    expect(setupBusinessSchema.parse({ businessName: " Atelier " })).toEqual({
      businessName: "Atelier",
    });
  });
});

describe("auth schemas", () => {
  it("normalises the sign-in email", () => {
    expect(signInSchema.parse({ email: " owner@shop.ng ", password: "x" }).email).toBe(
      "owner@shop.ng",
    );
  });

  it("requires matching new passwords of at least 8 characters", () => {
    expect(
      resetPasswordSchema.safeParse({ password: "short", confirmPassword: "short" }).success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ password: "longenough1", confirmPassword: "different1" })
        .success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ password: "longenough1", confirmPassword: "longenough1" })
        .success,
    ).toBe(true);
  });
});

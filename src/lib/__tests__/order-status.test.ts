import { describe, expect, it } from "vitest";

import { ORDER_STATUSES, canTransition, isOpenOrder } from "@/lib/orders/status";

describe("order status workflow (mirrors the database rule)", () => {
  it("moves forward one step at a time", () => {
    expect(canTransition("pending", "in_progress")).toBe(true);
    expect(canTransition("in_progress", "completed")).toBe(true);
    expect(canTransition("completed", "delivered")).toBe(true);
  });

  it("allows one step back to fix mistakes", () => {
    expect(canTransition("in_progress", "pending")).toBe(true);
    expect(canTransition("completed", "in_progress")).toBe(true);
  });

  it("does not skip steps", () => {
    expect(canTransition("pending", "completed")).toBe(false);
    expect(canTransition("pending", "delivered")).toBe(false);
  });

  it("can cancel until delivered", () => {
    expect(canTransition("pending", "cancelled")).toBe(true);
    expect(canTransition("completed", "cancelled")).toBe(true);
  });

  it("treats Delivered and Cancelled as final", () => {
    for (const to of ORDER_STATUSES) {
      expect(canTransition("delivered", to)).toBe(false);
      expect(canTransition("cancelled", to)).toBe(false);
    }
    expect(isOpenOrder("delivered")).toBe(false);
    expect(isOpenOrder("completed")).toBe(true);
  });
});

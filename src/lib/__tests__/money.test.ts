import { describe, expect, it } from "vitest";

import { formatKobo, normaliseNairaInput, parseNairaToKobo } from "@/lib/money";
import { formatNaira } from "@/lib/format";

describe("money is handled as exact kobo, never floats", () => {
  it("parses naira input to kobo", () => {
    expect(parseNairaToKobo("15000.50")).toBe(BigInt(1500050));
    expect(parseNairaToKobo("1,500")).toBe(BigInt(150000));
    expect(parseNairaToKobo("0.1")).toBe(BigInt(10));
  });

  it("rejects invalid amounts", () => {
    for (const bad of ["", "abc", "-5", "1.234", "1e5", "₦100"]) {
      expect(parseNairaToKobo(bad)).toBeNull();
    }
  });

  it("avoids floating-point errors (0.1 x 3)", () => {
    const total = BigInt(3) * (parseNairaToKobo("0.10") as bigint);
    expect(formatKobo(total)).toBe("₦0.30");
  });

  it("README example: 40,000 + 30,000 + 30,000 = 100,000", () => {
    const parts = ["40000", "30000", "30000"].map((v) => parseNairaToKobo(v) as bigint);
    expect(formatKobo(parts.reduce((a, b) => a + b, BigInt(0)))).toBe("₦100,000.00");
  });

  it("normalises input for the database", () => {
    expect(normaliseNairaInput("1,500.5")).toBe("1500.50");
    expect(normaliseNairaInput("bad")).toBeNull();
  });

  it("formats large Postgres numeric strings exactly", () => {
    expect(formatNaira("999999999999.99")).toBe("₦999,999,999,999.99");
    expect(formatNaira("75001.00")).toBe("₦75,001.00");
  });
});

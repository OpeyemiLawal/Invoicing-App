import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime, formatNaira } from "@/lib/format";

describe("formatDate / formatDateTime (Africa/Lagos)", () => {
  it("shows the Lagos calendar date, not the UTC one", () => {
    // 23:30 UTC on 31 Dec is 00:30 on 1 Jan in Lagos (UTC+1)
    expect(formatDate("2026-12-31T23:30:00Z")).toBe("1 Jan 2027");
  });

  it("shows Lagos clock time", () => {
    const text = formatDateTime("2026-12-10T13:05:00Z");
    expect(text).toContain("10 Dec 2026");
    expect(text).toMatch(/2:05\s?pm/i);
  });

  it("rejects invalid dates instead of printing 'Invalid Date'", () => {
    expect(() => formatDate("not a date")).toThrow(RangeError);
  });
});

describe("formatNaira", () => {
  it("formats with the ₦ symbol and grouping", () => {
    expect(formatNaira(100000)).toBe("₦100,000.00");
  });

  it("accepts Postgres numeric strings", () => {
    expect(formatNaira("40000.50")).toBe("₦40,000.50");
  });

  it("rejects non-numeric input", () => {
    expect(() => formatNaira("abc")).toThrow(RangeError);
  });
});

describe("formatMeasurement", async () => {
  const { formatMeasurement } = await import("@/lib/format");
  it.each([
    ["86", "86.0"],
    ["102.5", "102.5"],
    ["150.0", "150.0"],
    ["99.50", "99.5"],
  ])("%s -> %s", (input, out) => {
    expect(formatMeasurement(input)).toBe(out);
  });
});

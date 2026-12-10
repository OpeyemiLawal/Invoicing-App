import { describe, expect, it } from "vitest";

import { addDays, daysBetween, formatDateOnly, isDateOnly, todayInLagos } from "@/lib/dates";

describe("date-only values never shift", () => {
  it("formats a calendar date exactly as stored", () => {
    expect(formatDateOnly("2026-12-31")).toBe("31 Dec 2026");
    expect(formatDateOnly("2027-01-01")).toBe("1 Jan 2027");
  });

  it("rejects impossible dates", () => {
    expect(isDateOnly("2026-02-30")).toBe(false);
    expect(isDateOnly("2026-13-01")).toBe(false);
    expect(isDateOnly("10/12/2026")).toBe(false);
    expect(isDateOnly("2028-02-29")).toBe(true);
  });

  it("uses the Lagos calendar day for 'today'", () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Lagos (UTC+1)
    expect(todayInLagos(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(todayInLagos(new Date("2026-12-31T22:59:00Z"))).toBe("2026-12-31");
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("counts days between dates", () => {
    expect(daysBetween("2026-12-10", "2026-12-17")).toBe(7);
    expect(daysBetween("2026-12-10", "2026-12-09")).toBe(-1);
  });
});

import { describe, expect, it } from "vitest";

import { plural, sortActivity } from "@/lib/dashboard/activity";
import { parseDateRange } from "@/lib/dates";
import { firstName, greetingFor, lagosHour, workSummary } from "@/lib/dashboard/greeting";
import { percentCollected } from "@/lib/money";
import { isInvoiceFilter } from "@/lib/invoices/status";
import { filterByMeasured, latestByCustomer, parseMeasuredFilter, previewValues } from "@/lib/measurements/overview";
import { baseSecurityHeaders, contentSecurityPolicy, supabaseOrigin } from "@/lib/security-headers";

describe("sortActivity", () => {
  it("puts the newest first across mixed time zones", () => {
    const items = [
      { id: "a", at: "2026-12-10T09:00:00+01:00" }, // 08:00Z
      { id: "b", at: "2026-12-10T08:30:00Z" }, // newest
      { id: "c", at: "2026-12-09T23:59:00Z" },
    ];
    expect(sortActivity(items).map((i) => i.id)).toEqual(["b", "a", "c"]);
  });

  it("keeps the original order for equal timestamps", () => {
    const at = "2026-12-10T08:00:00Z";
    expect(sortActivity([{ id: "x", at }, { id: "y", at }]).map((i) => i.id)).toEqual(["x", "y"]);
  });

  it("does not mutate its input", () => {
    const items = [{ at: "2026-01-01T00:00:00Z" }, { at: "2026-02-01T00:00:00Z" }];
    sortActivity(items);
    expect(items[0].at).toBe("2026-01-01T00:00:00Z");
  });
});

describe("plural", () => {
  it.each([
    [0, "0 invoices"],
    [1, "1 invoice"],
    [2, "2 invoices"],
    [1200, "1,200 invoices"],
  ])("%i → %s", (n, expected) => {
    expect(plural(n, "invoice")).toBe(expected);
  });
});

describe("parseDateRange (payments date filter)", () => {
  it("keeps valid dates", () => {
    expect(parseDateRange("2026-12-01", "2026-12-10")).toEqual({ from: "2026-12-01", to: "2026-12-10" });
  });

  it("swaps a reversed range", () => {
    expect(parseDateRange("2026-12-10", "2026-12-01")).toEqual({ from: "2026-12-01", to: "2026-12-10" });
  });

  it.each(["", "2026-02-30", "10/12/2026", "2026-12-1", "x' or 1=1"])("drops invalid %s", (bad) => {
    expect(parseDateRange(bad, "2026-12-10")).toEqual({ from: "", to: "2026-12-10" });
    expect(parseDateRange("2026-12-01", bad)).toEqual({ from: "2026-12-01", to: "" });
  });
});

describe("invoice list filters", () => {
  it.each(["outstanding", "unpaid", "partially_paid", "overdue", "paid", "draft", "void"])("accepts %s", (f) => {
    expect(isInvoiceFilter(f)).toBe(true);
  });

  it.each(["", "issued", "OUTSTANDING", "paid,unpaid", "constructor"])("rejects %s", (f) => {
    expect(isInvoiceFilter(f)).toBe(false);
  });
});

describe("security headers", () => {
  it("allows only the project's Supabase origin for images", () => {
    const csp = contentSecurityPolicy({ supabaseUrl: "https://abcxyz.supabase.co/", isDev: false });
    expect(csp).toContain("img-src 'self' data: blob: https://abcxyz.supabase.co;");
    expect(csp).not.toContain("*.supabase.co");
  });

  it("falls back to Supabase projects when the URL is missing or invalid", () => {
    expect(contentSecurityPolicy({ supabaseUrl: undefined, isDev: false })).toContain("https://*.supabase.co");
    expect(supabaseOrigin("javascript:alert(1)")).toBeNull();
    expect(supabaseOrigin("not a url")).toBeNull();
  });

  it("blocks framing, plugins, foreign form posts and third-party scripts in production", () => {
    const csp = contentSecurityPolicy({ supabaseUrl: "https://a.supabase.co", isDev: false });
    for (const d of [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline';",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "connect-src 'self'",
      "upgrade-insecure-requests",
    ]) {
      expect(csp).toContain(d);
    }
    expect(csp).not.toContain("unsafe-eval");
  });

  it("only allows eval in development", () => {
    expect(contentSecurityPolicy({ supabaseUrl: "https://a.supabase.co", isDev: true })).toContain("'unsafe-eval'");
  });

  it("sends HSTS only in production", () => {
    const keys = (isDev: boolean) => baseSecurityHeaders({ isDev }).map((h) => h.key);
    expect(keys(false)).toContain("Strict-Transport-Security");
    expect(keys(true)).not.toContain("Strict-Transport-Security");
    expect(keys(false)).toEqual(expect.arrayContaining(["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"]));
  });
});

describe("measurements overview helpers", () => {
  const rows = [
    // already ordered newest first, as the query returns them
    { id: "p3", customer_id: "a", measured_on: "2026-12-10", created_at: "2026-12-10T10:00:00Z" },
    { id: "p2", customer_id: "b", measured_on: "2026-12-09", created_at: "2026-12-09T10:00:00Z" },
    { id: "p1", customer_id: "a", measured_on: "2026-11-01", created_at: "2026-11-01T10:00:00Z" },
  ];
  const customers = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("keeps only each customer's newest set", () => {
    const latest = latestByCustomer(rows);
    expect(latest.get("a")?.id).toBe("p3");
    expect(latest.get("b")?.id).toBe("p2");
    expect(latest.has("c")).toBe(false);
  });

  it("filters measured and not-measured customers, keeping order", () => {
    const latest = latestByCustomer(rows);
    expect(filterByMeasured(customers, latest, "").map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(filterByMeasured(customers, latest, "measured").map((c) => c.id)).toEqual(["a", "b"]);
    expect(filterByMeasured(customers, latest, "not_measured").map((c) => c.id)).toEqual(["c"]);
  });

  it("accepts only known filters", () => {
    expect(parseMeasuredFilter("measured")).toBe("measured");
    expect(parseMeasuredFilter("not_measured")).toBe("not_measured");
    expect(parseMeasuredFilter("constructor")).toBe("");
    expect(parseMeasuredFilter("")).toBe("");
  });

  it("previews the first fields in field order", () => {
    const values = [
      { field_name: "Waist", sort_order: 2 },
      { field_name: "Chest", sort_order: 1 },
      { field_name: "Hip", sort_order: 3 },
      { field_name: "Length", sort_order: 5 },
      { field_name: "Sleeve", sort_order: 4 },
    ];
    expect(previewValues(values).map((v) => v.field_name)).toEqual(["Chest", "Waist", "Hip", "Sleeve"]);
    expect(values[0].field_name).toBe("Waist"); // input untouched
  });
});

describe("design helpers", () => {
  it("percentCollected uses exact kobo and never shows 100% while money is owed", () => {
    expect(percentCollected("40000", "100000")).toBe(40);
    expect(percentCollected("99999.99", "100000")).toBe(99);
    expect(percentCollected("100000.00", "100000")).toBe(100);
    expect(percentCollected("0", "100000")).toBe(0);
    expect(percentCollected("5", "0")).toBe(0);
    expect(percentCollected("bad", "100")).toBe(0);
    expect(percentCollected("150", "100")).toBe(100);
  });

  it("greets by Lagos time of day", () => {
    expect(greetingFor(3)).toBe("Working late");
    expect(greetingFor(9)).toBe("Good morning");
    expect(greetingFor(13)).toBe("Good afternoon");
    expect(greetingFor(19)).toBe("Good evening");
    // 23:30 UTC is 00:30 in Lagos
    expect(lagosHour(new Date("2026-12-11T23:30:00Z"))).toBe(0);
    expect(lagosHour(new Date("2026-12-11T08:00:00Z"))).toBe(9);
  });

  it("uses the first name only", () => {
    expect(firstName("Adebayo  Ogunleye")).toBe("Adebayo");
    expect(firstName("  ")).toBeNull();
    expect(firstName(null)).toBeNull();
  });

  it("summarises the week in one sentence", () => {
    expect(workSummary({ deliveries_next_7_days: 2, deliveries_overdue: 1, orders_active: 4 })).toBe(
      "2 deliveries due this week, 1 overdue.",
    );
    expect(workSummary({ deliveries_next_7_days: 0, deliveries_overdue: 3, orders_active: 4 })).toBe("3 deliveries overdue.");
    expect(workSummary({ deliveries_next_7_days: 1, deliveries_overdue: 0, orders_active: 1 })).toBe("1 delivery due this week.");
    expect(workSummary({ deliveries_next_7_days: 0, deliveries_overdue: 0, orders_active: 2 })).toBe(
      "2 orders in progress, nothing due this week.",
    );
    expect(workSummary({ deliveries_next_7_days: 0, deliveries_overdue: 0, orders_active: 0 })).toBe("Nothing due this week.");
  });
});

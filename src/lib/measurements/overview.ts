/** Pure helpers for the Measurements overview page (unit-tested). */

export type MeasuredFilter = "" | "measured" | "not_measured";

export function parseMeasuredFilter(value: string): MeasuredFilter {
  return value === "measured" || value === "not_measured" ? value : "";
}

export type ProfileSummary = { id: string; customer_id: string; measured_on: string; created_at: string };

/**
 * Latest measurement set per customer. Rows must already be ordered newest
 * first (measured_on desc, created_at desc); the first row per customer wins.
 */
export function latestByCustomer<T extends ProfileSummary>(rows: T[]): Map<string, T> {
  const latest = new Map<string, T>();
  for (const row of rows) if (!latest.has(row.customer_id)) latest.set(row.customer_id, row);
  return latest;
}

/** Keeps customers that match the measured / not-measured filter (order kept). */
export function filterByMeasured<C extends { id: string }>(
  customers: C[],
  latest: Map<string, unknown>,
  filter: MeasuredFilter,
): C[] {
  if (filter === "measured") return customers.filter((c) => latest.has(c.id));
  if (filter === "not_measured") return customers.filter((c) => !latest.has(c.id));
  return customers;
}

/**
 * First `count` measurements in field order, e.g. "Chest 102.5 · Waist 86.0".
 * Plain fields come before per-style ones, so the preview isn't three sleeve
 * lengths in a row.
 */
export function previewValues<V extends { sort_order: number; style_name?: string | null }>(values: V[], count = 4): V[] {
  return [...values]
    .sort((a, b) => Number(Boolean(a.style_name)) - Number(Boolean(b.style_name)) || a.sort_order - b.sort_order)
    .slice(0, count);
}

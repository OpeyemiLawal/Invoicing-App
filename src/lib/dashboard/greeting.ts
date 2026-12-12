/** Time-of-day greeting for an hour in Lagos (0–23). */
export function greetingFor(hour: number): string {
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The current hour in Africa/Lagos. */
export function lagosHour(now: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Africa/Lagos" }).format(now);
  return Number(h);
}

/** First name from a full name, or null. */
export function firstName(fullName: string | null | undefined): string | null {
  const first = fullName?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/** One plain sentence about the day's work, e.g. "2 deliveries this week, 1 overdue." */
export function workSummary(s: { deliveries_next_7_days: number; deliveries_overdue: number; orders_active: number }): string {
  const parts: string[] = [];
  if (s.deliveries_next_7_days > 0) {
    parts.push(`${s.deliveries_next_7_days} ${s.deliveries_next_7_days === 1 ? "delivery" : "deliveries"} due this week`);
  }
  if (s.deliveries_overdue > 0) {
    parts.push(
      parts.length
        ? `${s.deliveries_overdue} overdue`
        : `${s.deliveries_overdue} ${s.deliveries_overdue === 1 ? "delivery" : "deliveries"} overdue`,
    );
  }
  if (parts.length === 0) {
    return s.orders_active > 0
      ? `${s.orders_active} ${s.orders_active === 1 ? "order" : "orders"} in progress, nothing due this week.`
      : "Nothing due this week.";
  }
  return `${parts.join(", ")}.`.replace(/^./, (c) => c.toUpperCase());
}

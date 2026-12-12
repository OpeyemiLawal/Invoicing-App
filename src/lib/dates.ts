/**
 * Date-only helpers. Order, delivery and measurement dates are DATE values
 * ("YYYY-MM-DD") with no time or time zone, so they never shift by a day.
 * Never pass them through `new Date(string)` for logic.
 */
import { APP_LOCALE, APP_TIME_ZONE } from "@/lib/format";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function isDateOnly(value: string): boolean {
  const m = DATE_ONLY.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Today's date in Lagos as YYYY-MM-DD. */
export function todayInLagos(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Validates an optional from/to pair of YYYY-MM-DD dates from the URL.
 * Invalid values are dropped; a reversed range is swapped.
 */
export function parseDateRange(rawFrom: string, rawTo: string): { from: string; to: string } {
  let from = isDateOnly(rawFrom) ? rawFrom : "";
  let to = isDateOnly(rawTo) ? rawTo : "";
  if (from && to && from > to) [from, to] = [to, from];
  return { from, to };
}

/** Adds whole days to a YYYY-MM-DD date (calendar arithmetic in UTC, no DST issues). */
export function addDays(dateOnly: string, days: number): string {
  if (!isDateOnly(dateOnly)) throw new RangeError(`Invalid date: ${dateOnly}`);
  const [y, m, d] = dateOnly.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

const dateOnlyFormatter = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: "UTC", // the value is already a calendar date; don't shift it
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "2026-12-10" -> "10 Dec 2026". */
export function formatDateOnly(dateOnly: string): string {
  if (!isDateOnly(dateOnly)) throw new RangeError(`Invalid date: ${dateOnly}`);
  const [y, m, d] = dateOnly.split("-").map(Number);
  return dateOnlyFormatter.format(new Date(Date.UTC(y, m - 1, d)));
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Negative if `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Lagos is UTC+1 all year (no daylight saving). */
export const LAGOS_OFFSET = "+01:00";

/** Current Lagos wall-clock time as "YYYY-MM-DDTHH:mm" (for datetime-local inputs). */
export function nowInLagosLocal(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** True for a real "YYYY-MM-DDTHH:mm" value. */
export function isLocalDateTime(value: string): boolean {
  const m = LOCAL_DATETIME.exec(value);
  if (!m) return false;
  const [, , , , hh, mm] = m;
  return isDateOnly(value.slice(0, 10)) && Number(hh) < 24 && Number(mm) < 60;
}

/** "2026-12-10T14:05" (Lagos wall clock) -> "2026-12-10T14:05:00+01:00" (exact instant). */
export function lagosLocalToIso(value: string): string {
  if (!isLocalDateTime(value)) throw new RangeError(`Invalid date and time: ${value}`);
  return `${value}:00${LAGOS_OFFSET}`;
}

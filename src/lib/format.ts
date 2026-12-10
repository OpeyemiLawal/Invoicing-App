/** App-wide display settings (README section 5). */
export const APP_TIME_ZONE = "Africa/Lagos";
export const APP_LOCALE = "en-NG";

const dateFormatter = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: APP_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: APP_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const nairaFormatter = new Intl.NumberFormat(APP_LOCALE, {
  style: "currency",
  currency: "NGN",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function toDate(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid date: ${String(value)}`);
  return date;
}

/** e.g. "10 Dec 2026", always in Lagos time. */
export function formatDate(value: string | Date) {
  return dateFormatter.format(toDate(value));
}

/** e.g. "10 Dec 2026, 2:05 pm", always in Lagos time. */
export function formatDateTime(value: string | Date) {
  return dateTimeFormatter.format(toDate(value));
}

/**
 * Formats an NGN amount for display, e.g. "₦100,000.00".
 * Display only: money arithmetic must happen in the database (numeric), never
 * with JavaScript floats. Accepts the string Postgres returns for numeric.
 */
export function formatNaira(amount: string | number) {
  const value = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(value)) throw new RangeError(`Invalid amount: ${String(amount)}`);
  return nairaFormatter.format(value);
}

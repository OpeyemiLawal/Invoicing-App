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
  if (typeof amount === "string") {
    // Exact path for Postgres numeric strings: format the whole naira part as a
    // BigInt so large amounts never lose precision.
    const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
    if (!m) throw new RangeError(`Invalid amount: ${amount}`);
    const [, sign, whole, frac = ""] = m;
    const grouped = BigInt(whole).toLocaleString("en-NG");
    return `${sign}₦${grouped}.${frac.padEnd(2, "0")}`;
  }
  if (!Number.isFinite(amount)) throw new RangeError(`Invalid amount: ${String(amount)}`);
  return nairaFormatter.format(amount);
}

/**
 * Measurement values always show one decimal place ("86" -> "86.0").
 * String-based, so no floating-point rounding is involved.
 */
export function formatMeasurement(value: string) {
  const v = value.trim();
  if (/^\d+$/.test(v)) return `${v}.0`;
  if (/^\d+\.\d$/.test(v)) return v;
  if (/^\d+\.\d0+$/.test(v)) return v.replace(/0+$/, "");
  return v;
}

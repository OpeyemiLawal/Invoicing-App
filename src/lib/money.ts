/**
 * Money helpers for DISPLAY and form previews only.
 * Stored amounts and totals are always calculated by Postgres (numeric).
 * Here amounts are handled as whole kobo in BigInt, never as floats.
 */
import { formatNaira } from "@/lib/format";

/** "1,500.5" / "1500.50" / "1500" -> 150050n kobo. Returns null if not a valid amount. */
export function parseNairaToKobo(input: string): bigint | null {
  const cleaned = input.replace(/,/g, "").trim();
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!m) return null;
  const naira = BigInt(m[1]);
  const kobo = BigInt((m[2] ?? "").padEnd(2, "0") || "0");
  return naira * 100n + kobo;
}

/** 150050n -> "1500.50" (exact). */
export function koboToDecimalString(kobo: bigint): string {
  const negative = kobo < 0n;
  const abs = negative ? -kobo : kobo;
  const naira = abs / 100n;
  const rest = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${naira}.${rest}`;
}

/** Formats a kobo amount as "₦1,500.50". */
export function formatKobo(kobo: bigint): string {
  return formatNaira(koboToDecimalString(kobo));
}

/** Normalises user input to the exact decimal string sent to the database ("1,500.5" -> "1500.50"). */
export function normaliseNairaInput(input: string): string | null {
  const kobo = parseNairaToKobo(input);
  return kobo === null ? null : koboToDecimalString(kobo);
}

/**
 * Percentage helper for discounts: subtotal x pct / 100, rounded half-up to
 * the nearest kobo, in exact integer arithmetic. The result is what gets
 * saved (a fixed naira amount); the percentage itself is never stored.
 * pct accepts up to 2 decimal places ("12.5"). Returns null if invalid.
 */
export function percentOfKobo(subtotalKobo: bigint, pct: string): bigint | null {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(pct.trim());
  if (!m) return null;
  const hundredths = BigInt(m[1]) * BigInt(100) + BigInt((m[2] ?? "").padEnd(2, "0") || "0");
  if (hundredths > BigInt(10000)) return null; // more than 100%
  const numerator = subtotalKobo * hundredths;
  const denominator = BigInt(10000);
  return (numerator + denominator / BigInt(2)) / denominator;
}

/** True for "0", "0.00", "000.0" etc. (exact, string-based). */
export function isZeroAmount(value: string | null | undefined): boolean {
  return /^0*(\.0*)?$/.test((value ?? "").trim()) && (value ?? "").trim() !== "";
}

/**
 * Share of `part` in `whole`, as a whole-number percentage for display
 * (exact kobo arithmetic, clamped to 0–100, rounded down so 99.6% never
 * shows as "100%" while money is still owed).
 */
export function percentCollected(part: string, whole: string): number {
  const p = parseNairaToKobo(part);
  const w = parseNairaToKobo(whole);
  if (p === null || w === null || w <= 0n) return 0;
  if (p <= 0n) return 0;
  if (p >= w) return 100;
  return Number((p * 100n) / w);
}

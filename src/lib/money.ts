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

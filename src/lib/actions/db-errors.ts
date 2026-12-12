/**
 * Turns a Postgres/PostgREST error into a message the tailor can act on.
 * Our own database functions raise user-friendly messages with these codes.
 */
type DbError = { code?: string; message?: string; details?: string | null; hint?: string | null } | null | undefined;

const FRIENDLY_CODES = new Set(["22023", "P0002"]);

export function dbErrorMessage(error: DbError, fallback: string): string {
  if (!error) return fallback;
  // The person sees a plain message; the real cause goes to the server log
  // (terminal in development, Vercel logs in production), never to the browser.
  if (!(error.code && FRIENDLY_CODES.has(error.code))) {
    console.error("[database error]", {
      code: error.code,
      message: error.message,
      details: error.details ?? undefined,
      hint: error.hint ?? undefined,
    });
  }
  if (error.code && FRIENDLY_CODES.has(error.code) && error.message) return error.message;
  switch (error.code) {
    case "23503":
      return "That selection is no longer valid. Refresh the page and try again.";
    case "23514":
      return "Some values are out of range. Check the form and try again.";
    case "42501":
      return "You don't have permission to do that.";
    default:
      return fallback;
  }
}

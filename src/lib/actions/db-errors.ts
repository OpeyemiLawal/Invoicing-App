/**
 * Turns a Postgres/PostgREST error into a message the tailor can act on.
 * Our own database functions raise user-friendly messages with these codes.
 */
type DbError = { code?: string; message?: string } | null | undefined;

const FRIENDLY_CODES = new Set(["22023", "P0002"]);

export function dbErrorMessage(error: DbError, fallback: string): string {
  if (!error) return fallback;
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

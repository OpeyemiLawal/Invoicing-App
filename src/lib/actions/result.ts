import type { z } from "zod";

/** Standard shape returned by every Server Action. */
export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

export function fieldErrorsFrom(error: z.ZodError): Record<string, string[] | undefined> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export function invalidInput(error: z.ZodError): ActionResult<never> {
  return {
    ok: false,
    error: "Please check the highlighted fields.",
    fieldErrors: fieldErrorsFrom(error),
  };
}

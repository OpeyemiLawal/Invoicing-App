"use server";

import { redirect } from "next/navigation";

import { getEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { HOME_ROUTE, SIGN_IN_ROUTE, safeRedirectPath } from "@/lib/routes";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  type ForgotPasswordInput,
  type ResetPasswordInput,
  type SignInInput,
} from "@/lib/validation/auth";

export async function signIn(input: SignInInput, next?: string): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    if (error.status === 429) {
      return { ok: false, error: "Too many attempts. Please wait a few minutes and try again." };
    }
    if (error.code === "email_not_confirmed") {
      return { ok: false, error: "This email address has not been confirmed yet." };
    }
    if (!error.status || error.status >= 500) {
      // No status = network failure; 5xx = Supabase is having problems.
      return { ok: false, error: "Sign-in is unavailable right now. Please try again shortly." };
    }
    // Same message for unknown email and wrong password (don't reveal which).
    return { ok: false, error: "Email or password is incorrect." };
  }

  redirect(safeRedirectPath(next, HOME_ROUTE));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(SIGN_IN_ROUTE);
}

export async function requestPasswordReset(input: ForgotPasswordInput): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${getEnv().NEXT_PUBLIC_SITE_URL}/reset-password`,
  });

  if (error?.status === 429) {
    return {
      ok: false,
      error: "Too many reset requests. Please wait a while before trying again.",
    };
  }
  if (error && (!error.status || error.status >= 500)) {
    return { ok: false, error: "We couldn't send the email right now. Please try again shortly." };
  }

  // Same response whether or not the email belongs to an account.
  return {
    ok: true,
    message: "If that email belongs to an account, a reset link is on its way. Check your inbox.",
  };
}

export async function updatePassword(input: ResetPasswordInput): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) {
    return {
      ok: false,
      error: "Your reset link has expired. Request a new one from the sign-in page.",
    };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") {
      return { ok: false, error: "Choose a password you haven't used before." };
    }
    if (error.code === "weak_password") {
      return { ok: false, error: "That password is too weak. Try a longer one." };
    }
    return { ok: false, error: "We couldn't update your password. Please try again." };
  }

  redirect(HOME_ROUTE);
}

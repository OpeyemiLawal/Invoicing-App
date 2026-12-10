import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import { HOME_ROUTE, safeRedirectPath } from "@/lib/routes";

const ALLOWED_TYPES: EmailOtpType[] = ["recovery", "invite", "email", "email_change"];

/**
 * Handles links from Supabase Auth emails (password reset, invite).
 * Verifies the one-time token server-side, which signs the user in, then
 * redirects to `next` (same-site paths only).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeRedirectPath(searchParams.get("next"), HOME_ROUTE);

  if (tokenHash && type && ALLOWED_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      return NextResponse.redirect(new URL(next, request.url));
    }
  }

  const failure = new URL("/sign-in", request.url);
  failure.searchParams.set("error", "link");
  return NextResponse.redirect(failure);
}

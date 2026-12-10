import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { SIGN_IN_ROUTE } from "@/lib/routes";

export type CurrentOwner = {
  userId: string;
  email: string | null;
  fullName: string | null;
  businessId: string | null;
};

/**
 * Data Access Layer: the single place that decides who the current user is.
 * Verifies the session server-side (getClaims validates the JWT) and loads the
 * profile through RLS. Returns null when signed out.
 * Wrapped in React cache() so it runs once per request.
 */
export const getCurrentOwner = cache(async (): Promise<CurrentOwner | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("business_id, full_name")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    throw new Error("Could not load your profile. Please try again.");
  }

  return {
    userId,
    email: typeof data.claims.email === "string" ? data.claims.email : null,
    fullName: profile?.full_name ?? null,
    businessId: profile?.business_id ?? null,
  };
});

/** For pages and actions that need a signed-in user. Redirects otherwise. */
export async function requireOwner(): Promise<CurrentOwner> {
  const owner = await getCurrentOwner();
  if (!owner) redirect(SIGN_IN_ROUTE);
  return owner;
}

/** For pages and actions that need a signed-in user WITH a business set up. */
export async function requireBusiness(): Promise<CurrentOwner & { businessId: string }> {
  const owner = await requireOwner();
  if (!owner.businessId) redirect("/setup");
  return { ...owner, businessId: owner.businessId };
}

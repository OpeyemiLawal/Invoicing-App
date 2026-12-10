import "server-only";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { BusinessSettings } from "@/lib/supabase/types";

export const BUSINESS_ASSETS_BUCKET = "business-assets";
const LOGO_URL_TTL_SECONDS = 60 * 60; // signed links last 1 hour

/** Loads the signed-in owner's business settings (RLS-scoped). */
export async function getBusinessSettings(): Promise<BusinessSettings> {
  const { businessId } = await requireBusiness();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("business_settings")
    .select("*")
    .eq("id", businessId)
    .single();

  if (error || !data) {
    throw new Error("Could not load your business settings. Please refresh the page.");
  }
  return data;
}

/** Short-lived signed URL for the private logo, or null if none/unavailable. */
export async function getLogoUrl(logoPath: string | null): Promise<string | null> {
  if (!logoPath) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(BUSINESS_ASSETS_BUCKET)
    .createSignedUrl(logoPath, LOGO_URL_TTL_SECONDS);
  if (error) return null;
  return data.signedUrl;
}

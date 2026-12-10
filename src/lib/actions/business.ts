"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBusiness, requireOwner } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { BUSINESS_ASSETS_BUCKET } from "@/lib/data/business";
import { HOME_ROUTE } from "@/lib/routes";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import {
  businessSettingsSchema,
  setupBusinessSchema,
  type BusinessSettingsFormValues,
  type SetupBusinessInput,
} from "@/lib/validation/business";
import { checkLogo } from "@/lib/validation/logo";

/** First-run setup: create the business and link it to the owner (atomic, DB-side). */
export async function createBusiness(input: SetupBusinessInput): Promise<ActionResult> {
  const owner = await requireOwner();
  if (owner.businessId) redirect(HOME_ROUTE);

  const parsed = setupBusinessSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_business", {
    p_business_name: parsed.data.businessName,
  });

  if (error) {
    if (error.code === "23505") redirect(HOME_ROUTE); // already set up
    return { ok: false, error: "We couldn't create your business. Please try again." };
  }

  revalidatePath("/", "layout");
  redirect(HOME_ROUTE);
}

export async function updateBusinessSettings(
  input: BusinessSettingsFormValues,
): Promise<ActionResult> {
  const { businessId } = await requireBusiness();

  const parsed = businessSettingsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_settings")
    .update({
      business_name: v.businessName,
      phone: v.phone,
      email: v.email,
      address: v.address,
      invoice_footer: v.invoiceFooter,
      receipt_footer: v.receiptFooter,
    })
    .eq("id", businessId)
    .select("id");

  if (error) {
    return { ok: false, error: "We couldn't save your settings. Please try again." };
  }
  if (!data || data.length !== 1) {
    // RLS hid the row: the session no longer has access to this business.
    return { ok: false, error: "You don't have permission to change these settings." };
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved." };
}

export async function uploadLogo(formData: FormData): Promise<ActionResult> {
  const { businessId } = await requireBusiness();

  const file = formData.get("logo");
  if (!(file instanceof File)) {
    return { ok: false, error: "Choose an image to upload." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkLogo({ size: file.size, bytes });
  if (!check.ok) return { ok: false, error: check.error };

  const supabase = await createClient();

  const { data: current, error: loadError } = await supabase
    .from("business_settings")
    .select("logo_path")
    .eq("id", businessId)
    .single();
  if (loadError) {
    return { ok: false, error: "We couldn't load your settings. Please try again." };
  }

  // New file name each time, so browsers never show a stale cached logo.
  const newPath = `${businessId}/logo-${randomUUID()}.${check.extension}`;
  const storage = supabase.storage.from(BUSINESS_ASSETS_BUCKET);

  const { error: uploadError } = await storage.upload(newPath, bytes, {
    contentType: check.mimeType,
    upsert: false,
  });
  if (uploadError) {
    return { ok: false, error: "The logo upload failed. Please try again." };
  }

  const { error: saveError } = await supabase
    .from("business_settings")
    .update({ logo_path: newPath })
    .eq("id", businessId);

  if (saveError) {
    await storage.remove([newPath]); // don't leave an orphaned file
    return { ok: false, error: "We couldn't save the new logo. Please try again." };
  }

  if (current.logo_path && current.logo_path !== newPath) {
    await storage.remove([current.logo_path]); // best effort clean-up
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Logo updated." };
}

export async function removeLogo(): Promise<ActionResult> {
  const { businessId } = await requireBusiness();
  const supabase = await createClient();

  const { data: current, error: loadError } = await supabase
    .from("business_settings")
    .select("logo_path")
    .eq("id", businessId)
    .single();
  if (loadError) {
    return { ok: false, error: "We couldn't load your settings. Please try again." };
  }
  if (!current.logo_path) return { ok: true, message: "No logo to remove." };

  const { error: saveError } = await supabase
    .from("business_settings")
    .update({ logo_path: null })
    .eq("id", businessId);
  if (saveError) {
    return { ok: false, error: "We couldn't remove the logo. Please try again." };
  }

  await supabase.storage.from(BUSINESS_ASSETS_BUCKET).remove([current.logo_path]);

  revalidatePath("/", "layout");
  return { ok: true, message: "Logo removed." };
}

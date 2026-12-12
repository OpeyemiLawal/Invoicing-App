"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { todayInLagos } from "@/lib/dates";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import { dbErrorMessage } from "@/lib/actions/db-errors";
import {
  garmentNameSchema,
  measurementFieldSchema,
  measurementSetSchema,
  newMeasurementFieldSchema,
  toMeasurementPayload,
  type GarmentNameValues,
  type MeasurementFieldValues,
  type MeasurementSetFormValues,
  type NewMeasurementFieldValues,
} from "@/lib/validation/measurements";
import { uuid } from "@/lib/validation/shared";

// ---------------------------------------------------------------------------
// Measurement sets (immutable history)
// ---------------------------------------------------------------------------

export async function createMeasurementSet(
  customerId: string,
  input: MeasurementSetFormValues,
  basedOnProfileId?: string,
): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(customerId).success) return { ok: false, error: "Customer not found." };

  const parsed = measurementSetSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  if (parsed.data.measuredOn > todayInLagos()) {
    return {
      ok: false,
      error: "Please check the highlighted fields.",
      fieldErrors: { measuredOn: ["Measurement date cannot be in the future"] },
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_measurement_profile", {
    p_customer_id: customerId,
    p_measured_on: parsed.data.measuredOn,
    p_notes: parsed.data.notes,
    p_values: toMeasurementPayload(parsed.data.values),
    p_based_on_profile_id:
      basedOnProfileId && uuid.safeParse(basedOnProfileId).success ? basedOnProfileId : null,
  });
  if (error) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't save these measurements. Please try again.") };
  }

  revalidatePath(`/customers/${customerId}`);
  redirect(`/customers/${customerId}?measured=1#measurements`);
}

// ---------------------------------------------------------------------------
// Measurement fields (Settings)
// ---------------------------------------------------------------------------

function fieldNameTaken(error: { code?: string } | null) {
  return error?.code === "23505";
}

export async function addMeasurementField(input: NewMeasurementFieldValues): Promise<ActionResult> {
  await requireBusiness();
  const parsed = newMeasurementFieldSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { name, garmentId, variesByStyle } = parsed.data;

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("measurement_templates")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("measurement_templates").insert({
    name,
    garment_id: garmentId,
    varies_by_style: variesByStyle,
    sort_order: Math.min((last?.sort_order ?? 0) + 10, 100000),
  });
  if (fieldNameTaken(error)) {
    return { ok: false, error: "This garment already has a field with that name.", fieldErrors: { name: ["Already in use"] } };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't add this field. Please try again.") };

  revalidatePath("/settings/measurements");
  return { ok: true, message: `"${name}" added.` };
}

export async function renameMeasurementField(id: string, input: MeasurementFieldValues): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Field not found." };
  const parsed = measurementFieldSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("measurement_templates")
    .update({ name: parsed.data.name })
    .eq("id", id)
    .select("id");
  if (fieldNameTaken(error)) {
    return { ok: false, error: "A field with this name already exists.", fieldErrors: { name: ["Already in use"] } };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't rename this field. Please try again.") };
  if (!data?.length) return { ok: false, error: "Field not found." };

  revalidatePath("/settings/measurements");
  return { ok: true, message: "Field renamed. Past measurements keep their original name." };
}

export async function setMeasurementFieldHidden(id: string, hidden: boolean): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Field not found." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("measurement_templates")
    .update({ archived_at: hidden ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (fieldNameTaken(error)) {
    return { ok: false, error: "An active field already has this name. Rename one of them first." };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't update this field. Please try again.") };
  if (!data?.length) return { ok: false, error: "Field not found." };

  revalidatePath("/settings/measurements");
  return {
    ok: true,
    message: hidden ? "Field hidden. Past measurements still show it." : "Field restored.",
  };
}

// ---------------------------------------------------------------------------
// Garments and styles (Settings)
// ---------------------------------------------------------------------------

export async function addGarment(input: GarmentNameValues): Promise<ActionResult> {
  await requireBusiness();
  const parsed = garmentNameSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("measurement_garments")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("measurement_garments")
    .insert({ name: parsed.data.name, sort_order: Math.min((last?.sort_order ?? 0) + 10, 100000) });
  if (fieldNameTaken(error)) {
    return { ok: false, error: "A garment with this name already exists.", fieldErrors: { name: ["Already in use"] } };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't add this garment. Please try again.") };

  revalidatePath("/settings/measurements");
  return { ok: true, message: `"${parsed.data.name}" added. Now add its styles and fields.` };
}

export async function renameGarment(id: string, input: GarmentNameValues): Promise<ActionResult> {
  return renameRow("measurement_garments", id, input, "garment");
}

export async function setGarmentHidden(id: string, hidden: boolean): Promise<ActionResult> {
  return setRowHidden("measurement_garments", id, hidden, "Garment");
}

export async function addStyle(garmentId: string, input: GarmentNameValues): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(garmentId).success) return { ok: false, error: "Garment not found." };
  const parsed = garmentNameSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("measurement_styles")
    .select("sort_order")
    .eq("garment_id", garmentId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("measurement_styles").insert({
    garment_id: garmentId,
    name: parsed.data.name,
    sort_order: Math.min((last?.sort_order ?? 0) + 10, 100000),
  });
  if (fieldNameTaken(error)) {
    return { ok: false, error: "This garment already has a style with that name.", fieldErrors: { name: ["Already in use"] } };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't add this style. Please try again.") };

  revalidatePath("/settings/measurements");
  return { ok: true, message: `"${parsed.data.name}" added.` };
}

export async function renameStyle(id: string, input: GarmentNameValues): Promise<ActionResult> {
  return renameRow("measurement_styles", id, input, "style");
}

export async function setStyleHidden(id: string, hidden: boolean): Promise<ActionResult> {
  return setRowHidden("measurement_styles", id, hidden, "Style");
}

async function renameRow(
  table: "measurement_garments" | "measurement_styles",
  id: string,
  input: GarmentNameValues,
  noun: "garment" | "style",
): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(id).success) return { ok: false, error: `That ${noun} wasn't found.` };
  const parsed = garmentNameSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.from(table).update({ name: parsed.data.name }).eq("id", id).select("id");
  if (fieldNameTaken(error)) {
    return { ok: false, error: `Another ${noun} already has this name.`, fieldErrors: { name: ["Already in use"] } };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, `We couldn't rename this ${noun}. Please try again.`) };
  if (!data?.length) return { ok: false, error: `That ${noun} wasn't found.` };

  revalidatePath("/settings/measurements");
  return { ok: true, message: "Renamed. Past measurements and orders keep the old name." };
}

async function setRowHidden(
  table: "measurement_garments" | "measurement_styles",
  id: string,
  hidden: boolean,
  noun: "Garment" | "Style",
): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(id).success) return { ok: false, error: `${noun} not found.` };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from(table)
    .update({ archived_at: hidden ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (fieldNameTaken(error)) {
    return { ok: false, error: `An active ${noun.toLowerCase()} already has this name. Rename one of them first.` };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, `We couldn't update this ${noun.toLowerCase()}. Please try again.`) };
  if (!data?.length) return { ok: false, error: `${noun} not found.` };

  revalidatePath("/settings/measurements");
  return {
    ok: true,
    message: hidden ? `${noun} hidden. Past measurements still show it.` : `${noun} restored.`,
  };
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { todayInLagos } from "@/lib/dates";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import { dbErrorMessage } from "@/lib/actions/db-errors";
import {
  measurementFieldSchema,
  measurementSetSchema,
  toMeasurementPayload,
  type MeasurementFieldValues,
  type MeasurementSetFormValues,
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

export async function addMeasurementField(input: MeasurementFieldValues): Promise<ActionResult> {
  await requireBusiness();
  const parsed = measurementFieldSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("measurement_templates")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("measurement_templates").insert({
    name: parsed.data.name,
    sort_order: Math.min((last?.sort_order ?? 0) + 10, 100000),
  });
  if (fieldNameTaken(error)) {
    return { ok: false, error: "A field with this name already exists.", fieldErrors: { name: ["Already in use"] } };
  }
  if (error) return { ok: false, error: dbErrorMessage(error, "We couldn't add this field. Please try again.") };

  revalidatePath("/settings/measurements");
  return { ok: true, message: `"${parsed.data.name}" added.` };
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

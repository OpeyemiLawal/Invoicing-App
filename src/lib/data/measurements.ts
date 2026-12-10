import "server-only";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export type MeasurementField = {
  id: string;
  name: string;
  unit: string;
  sort_order: number;
  is_default: boolean;
  archived_at: string | null;
};

export type MeasurementValue = {
  template_id: string;
  field_name: string;
  unit: string;
  sort_order: number;
  value: string;
};

export type MeasurementProfile = {
  id: string;
  customer_id: string;
  measured_on: string;
  unit: string;
  notes: string | null;
  based_on_profile_id: string | null;
  created_at: string;
  values: MeasurementValue[];
};

export async function listMeasurementFields(opts: { includeHidden?: boolean } = {}) {
  await requireBusiness();
  const supabase = await createClient();
  let query = supabase
    .from("measurement_templates")
    .select("id, name, unit, sort_order, is_default, archived_at")
    .order("sort_order")
    .order("created_at");
  if (!opts.includeHidden) query = query.is("archived_at", null);
  const { data, error } = await query;
  if (error) throw new Error("Could not load measurement fields. Please try again.");
  return data as MeasurementField[];
}

const PROFILE_SELECT =
  "id, customer_id, measured_on, unit, notes, based_on_profile_id, created_at, values:measurement_values(template_id, field_name, unit, sort_order, value::text)";

function sortValues(profile: MeasurementProfile): MeasurementProfile {
  return { ...profile, values: [...profile.values].sort((a, b) => a.sort_order - b.sort_order) };
}

/** All measurement sets for a customer, newest first. History is never edited. */
export async function listMeasurementProfiles(customerId: string): Promise<MeasurementProfile[]> {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("measurement_profiles")
    .select(PROFILE_SELECT)
    .eq("customer_id", customerId)
    .order("measured_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load measurements. Please try again.");
  return (data as unknown as MeasurementProfile[]).map(sortValues);
}

export async function getMeasurementProfile(id: string): Promise<MeasurementProfile | null> {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("measurement_profiles")
    .select(PROFILE_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Could not load measurements. Please try again.");
  return data ? sortValues(data as unknown as MeasurementProfile) : null;
}

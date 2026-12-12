import "server-only";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { pageRange } from "@/lib/data/pagination";
import { sortRecorded } from "@/lib/measurements/layout";
import { filterByMeasured, latestByCustomer, type MeasuredFilter, type ProfileSummary } from "@/lib/measurements/overview";
import { escapeLike, phoneDigits } from "@/lib/validation/customer";

export type MeasurementField = {
  id: string;
  name: string;
  unit: string;
  sort_order: number;
  is_default: boolean;
  archived_at: string | null;
  garment_id: string | null;
  varies_by_style: boolean;
};

export type MeasurementGarment = {
  id: string;
  name: string;
  sort_order: number;
  is_default: boolean;
  archived_at: string | null;
};

export type MeasurementStyle = {
  id: string;
  garment_id: string;
  name: string;
  sort_order: number;
  archived_at: string | null;
};

export type MeasurementValue = {
  template_id: string;
  field_name: string;
  unit: string;
  sort_order: number;
  value: string;
  garment_id: string | null;
  garment_name: string | null;
  style_id: string | null;
  style_name: string | null;
  style_sort: number | null;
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
    .select("id, name, unit, sort_order, is_default, archived_at, garment_id, varies_by_style")
    .order("sort_order")
    .order("created_at");
  if (!opts.includeHidden) query = query.is("archived_at", null);
  const { data, error } = await query;
  if (error) throw new Error("Could not load measurement fields. Please try again.");
  return data as MeasurementField[];
}

/** Garments, styles and fields, for the measurement form and Settings. */
export async function listMeasurementLayout(opts: { includeHidden?: boolean } = {}) {
  await requireBusiness();
  const supabase = await createClient();
  let garmentsQuery = supabase
    .from("measurement_garments")
    .select("id, name, sort_order, is_default, archived_at")
    .order("sort_order")
    .order("created_at");
  let stylesQuery = supabase
    .from("measurement_styles")
    .select("id, garment_id, name, sort_order, archived_at")
    .order("sort_order")
    .order("created_at");
  if (!opts.includeHidden) {
    garmentsQuery = garmentsQuery.is("archived_at", null);
    stylesQuery = stylesQuery.is("archived_at", null);
  }
  const [garments, styles, fields] = await Promise.all([garmentsQuery, stylesQuery, listMeasurementFields(opts)]);
  if (garments.error || styles.error) throw new Error("Could not load measurement settings. Please try again.");
  return {
    garments: garments.data as MeasurementGarment[],
    styles: styles.data as MeasurementStyle[],
    fields,
  };
}

/** Every style of the business (including hidden ones), for order items. */
export async function listStylesForOrders() {
  const { garments, styles } = await listMeasurementLayout({ includeHidden: true });
  const garmentById = new Map(garments.map((g) => [g.id, g]));
  return styles
    .map((s) => ({ ...s, garment: garmentById.get(s.garment_id) }))
    .filter((s): s is MeasurementStyle & { garment: MeasurementGarment } => Boolean(s.garment))
    .sort((a, b) => a.garment.sort_order - b.garment.sort_order || a.sort_order - b.sort_order);
}

const PROFILE_SELECT =
  "id, customer_id, measured_on, unit, notes, based_on_profile_id, created_at, values:measurement_values(template_id, field_name, unit, sort_order, value::text, garment_id, garment_name, style_id, style_name, style_sort)";

function sortValues(profile: MeasurementProfile): MeasurementProfile {
  return { ...profile, values: sortRecorded(profile.values) };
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

// -----------------------------------------------------------------------------
// Measurements overview (/measurements): every active customer with their
// latest measurement set. Reads only; RLS limits everything to this business.
// -----------------------------------------------------------------------------

/** Supabase returns at most 1,000 rows per request, so long lists are read in batches. */
const BATCH = 1000;

async function readAll<T>(fetchBatch: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await fetchBatch(from, from + BATCH - 1);
    if (error) throw new Error("Could not load measurements. Please try again.");
    rows.push(...(data ?? []));
    if (!data || data.length < BATCH) return rows;
  }
}

export type MeasurementOverviewRow = {
  customer: { id: string; full_name: string; phone: string | null };
  latest: { id: string; measured_on: string; unit: string; values: MeasurementValue[]; setCount: number } | null;
};

export async function listMeasurementOverview(opts: { q: string; filter: MeasuredFilter; page: number }) {
  await requireBusiness();
  const supabase = await createClient();

  const customers = await readAll<{ id: string; full_name: string; phone: string | null }>((from, to) => {
    let query = supabase
      .from("customers")
      .select("id, full_name, phone")
      .is("archived_at", null)
      .order("full_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
    if (opts.q) {
      const digits = phoneDigits(opts.q);
      query =
        digits.length >= 3
          ? query.or(`full_name.ilike.%${escapeLike(opts.q)}%,phone_digits.like.%${digits}%`)
          : query.ilike("full_name", `%${escapeLike(opts.q)}%`);
    }
    return query;
  });

  const profiles = await readAll<ProfileSummary>((from, to) =>
    supabase
      .from("measurement_profiles")
      .select("id, customer_id, measured_on, created_at")
      .order("measured_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );

  const latest = latestByCustomer(profiles);
  const setCounts = new Map<string, number>();
  for (const p of profiles) setCounts.set(p.customer_id, (setCounts.get(p.customer_id) ?? 0) + 1);

  const matching = filterByMeasured(customers, latest, opts.filter);
  const { from, to, page } = pageRange(opts.page);
  const pageCustomers = matching.slice(from, to + 1);

  // Values only for the latest sets shown on this page (at most 20)
  const ids = pageCustomers.map((c) => latest.get(c.id)?.id).filter((id): id is string => Boolean(id));
  const details = new Map<string, MeasurementProfile>();
  if (ids.length) {
    const { data, error } = await supabase.from("measurement_profiles").select(PROFILE_SELECT).in("id", ids);
    if (error) throw new Error("Could not load measurements. Please try again.");
    for (const p of data as unknown as MeasurementProfile[]) details.set(p.id, sortValues(p));
  }

  const rows: MeasurementOverviewRow[] = pageCustomers.map((customer) => {
    const summary = latest.get(customer.id);
    const profile = summary ? details.get(summary.id) : undefined;
    return {
      customer,
      latest: profile
        ? {
            id: profile.id,
            measured_on: profile.measured_on,
            unit: profile.unit,
            values: profile.values,
            setCount: setCounts.get(customer.id) ?? 1,
          }
        : null,
    };
  });

  return { rows, total: matching.length, page, measuredCount: customers.filter((c) => latest.has(c.id)).length };
}

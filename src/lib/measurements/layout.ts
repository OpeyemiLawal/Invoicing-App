/**
 * Pure helpers for garment-based measurements (unit-tested).
 *
 * Form values are keyed by field, or by field and style for fields that vary
 * by style: "<templateId>" or "<templateId>__<styleId>".
 */

const SEP = "__";

export function valueKey(templateId: string, styleId?: string | null): string {
  return styleId ? `${templateId}${SEP}${styleId}` : templateId;
}

export function parseValueKey(key: string): { templateId: string; styleId: string | null } {
  const at = key.indexOf(SEP);
  return at === -1
    ? { templateId: key, styleId: null }
    : { templateId: key.slice(0, at), styleId: key.slice(at + SEP.length) };
}

// -----------------------------------------------------------------------------
// Form layout: garments (with their active styles and fields), then "Other"
// -----------------------------------------------------------------------------

export type LayoutStyle = { id: string; name: string; sort_order: number; archived_at?: string | null; garment_id: string };
export type LayoutGarment = { id: string; name: string; sort_order: number; archived_at?: string | null };
export type LayoutField = {
  id: string;
  name: string;
  sort_order: number;
  garment_id: string | null;
  varies_by_style: boolean;
  archived_at?: string | null;
};

export type FormSection = {
  /** null = fields that don't belong to a garment ("Other") */
  garment: { id: string; name: string } | null;
  styles: { id: string; name: string }[];
  fields: { id: string; name: string; variesByStyle: boolean }[];
};

const bySort = <T extends { sort_order: number; name: string }>(a: T, b: T) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name);

/**
 * Active garments in order, each with its active styles and fields; fields of
 * hidden garments are left out. Garments without fields are skipped; a field
 * that varies by style is skipped when its garment has no active style.
 */
export function buildFormSections(garments: LayoutGarment[], styles: LayoutStyle[], fields: LayoutField[]): FormSection[] {
  const active = <T extends { archived_at?: string | null }>(x: T) => !x.archived_at;
  const sections: FormSection[] = [];

  for (const g of garments.filter(active).sort(bySort)) {
    const gStyles = styles.filter((s) => s.garment_id === g.id && active(s)).sort(bySort);
    const gFields = fields
      .filter((f) => f.garment_id === g.id && active(f) && (!f.varies_by_style || gStyles.length > 0))
      .sort(bySort);
    if (gFields.length === 0) continue;
    sections.push({
      garment: { id: g.id, name: g.name },
      styles: gStyles.map((s) => ({ id: s.id, name: s.name })),
      fields: gFields.map((f) => ({ id: f.id, name: f.name, variesByStyle: f.varies_by_style })),
    });
  }

  const other = fields.filter((f) => f.garment_id === null && active(f)).sort(bySort);
  if (other.length) {
    sections.push({
      garment: null,
      styles: [],
      fields: other.map((f) => ({ id: f.id, name: f.name, variesByStyle: false })),
    });
  }
  return sections;
}

/** Every input key a form with these sections has. */
export function formKeys(sections: FormSection[]): string[] {
  return sections.flatMap((s) =>
    s.fields.flatMap((f) => (f.variesByStyle ? s.styles.map((st) => valueKey(f.id, st.id)) : [valueKey(f.id)])),
  );
}

// -----------------------------------------------------------------------------
// Displaying a recorded set: grouped by garment, styles under their field
// -----------------------------------------------------------------------------

export type RecordedValue = {
  template_id: string;
  field_name: string;
  unit: string;
  sort_order: number;
  value: string;
  garment_id?: string | null;
  garment_name?: string | null;
  style_id?: string | null;
  style_name?: string | null;
  style_sort?: number | null;
};

export type DisplayField = {
  templateId: string;
  name: string;
  unit: string;
  /** set for plain fields */
  value: string | null;
  /** set for fields recorded per style, in style order */
  styles: { styleId: string | null; name: string; value: string }[];
};

export type DisplayGroup = { garmentId: string | null; garment: string | null; fields: DisplayField[] };

export function sortRecorded<T extends RecordedValue>(values: T[]): T[] {
  return [...values].sort(
    (a, b) => a.sort_order - b.sort_order || (a.style_sort ?? -1) - (b.style_sort ?? -1),
  );
}

/**
 * Groups a set's values by garment (in the order the garments' fields come),
 * and gathers per-style values under one field. Sets recorded before garments
 * existed come back as a single group with garment = null.
 */
export function groupRecorded(values: RecordedValue[]): DisplayGroup[] {
  const groups: DisplayGroup[] = [];
  const groupIndex = new Map<string, DisplayGroup>();
  for (const v of sortRecorded(values)) {
    const gKey = v.garment_id ?? "";
    let group = groupIndex.get(gKey);
    if (!group) {
      group = { garmentId: v.garment_id ?? null, garment: v.garment_name ?? null, fields: [] };
      groupIndex.set(gKey, group);
      groups.push(group);
    }
    let field = group.fields.find((f) => f.templateId === v.template_id);
    if (!field) {
      field = { templateId: v.template_id, name: v.field_name, unit: v.unit, value: null, styles: [] };
      group.fields.push(field);
    }
    if (v.style_name) field.styles.push({ styleId: v.style_id ?? null, name: v.style_name, value: v.value });
    else field.value = v.value;
  }
  // "Other" (no garment) last, garment groups in first-seen order
  return [...groups.filter((g) => g.garmentId), ...groups.filter((g) => !g.garmentId)];
}

/**
 * The values that matter for one order item: everything recorded for the
 * item's garment, with per-style fields narrowed to the item's style.
 */
export function valuesForStyle(values: RecordedValue[], garmentId: string, styleId: string): RecordedValue[] {
  return sortRecorded(values).filter(
    (v) => v.garment_id === garmentId && (v.style_id == null || v.style_id === styleId),
  );
}

/** Short label for a value, e.g. "Sleeve length (Long sleeve)". */
export function valueLabel(v: Pick<RecordedValue, "field_name" | "style_name">): string {
  return v.style_name ? `${v.field_name} (${v.style_name})` : v.field_name;
}

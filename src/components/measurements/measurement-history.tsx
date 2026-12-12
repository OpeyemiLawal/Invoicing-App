import { Ruler } from "lucide-react";

import type { MeasurementProfile } from "@/lib/data/measurements";
import { formatDateOnly } from "@/lib/dates";
import { formatDateTime, formatMeasurement } from "@/lib/format";
import { groupRecorded, type RecordedValue } from "@/lib/measurements/layout";
import { Badge } from "@/components/ui/badge";

function Figure({ value, unit }: { value: string; unit: string }) {
  return (
    <span className="text-sm font-medium tabular-nums">
      {formatMeasurement(value)} <span className="text-xs font-normal text-muted-foreground">{unit}</span>
    </span>
  );
}

/**
 * One measurement set, grouped by garment. A field measured per style lists
 * each style's value under it. Sets recorded before garments existed show as
 * a single plain list.
 */
export function MeasurementValues({
  values,
}: {
  values: RecordedValue[];
}) {
  const groups = groupRecorded(values);
  const showHeadings = groups.some((g) => g.garment);

  return (
    <div className="grid gap-5">
      {groups.map((group) => (
        <section key={group.garmentId ?? "other"} className="grid gap-2">
          {showHeadings && (
            <h4 className="text-sm font-semibold">{group.garment ?? "Other"}</h4>
          )}
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
            {group.fields.map((f) =>
              f.styles.length ? (
                <div key={f.templateId} className="grid gap-1 border-b border-dashed pb-1 min-[420px]:col-span-2 lg:col-span-3">
                  <dt className="text-sm text-muted-foreground">{f.name}</dt>
                  <dd className="flex flex-wrap gap-x-5 gap-y-1">
                    {f.styles.map((st) => (
                      <span key={st.styleId ?? st.name} className="inline-flex items-baseline gap-1.5">
                        <span className="text-xs text-muted-foreground">{st.name}</span>
                        <Figure value={st.value} unit={f.unit} />
                      </span>
                    ))}
                    {f.value !== null && <Figure value={f.value} unit={f.unit} />}
                  </dd>
                </div>
              ) : (
                <div key={f.templateId} className="flex items-baseline justify-between gap-2 border-b border-dashed pb-1">
                  <dt className="truncate text-sm text-muted-foreground">{f.name}</dt>
                  <dd>{f.value !== null && <Figure value={f.value} unit={f.unit} />}</dd>
                </div>
              ),
            )}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** All measurement sets for a customer, newest first. Older sets are kept forever. */
export function MeasurementHistory({
  profiles,
  usage,
}: {
  profiles: MeasurementProfile[];
  /** profile id -> order numbers that use it */
  usage: Record<string, string[]>;
}) {
  if (profiles.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        <Ruler className="size-4 shrink-0" aria-hidden />
        No measurements recorded yet.
      </div>
    );
  }

  return (
    <ol className="grid gap-3">
      {profiles.map((profile, index) => {
        const orders = usage[profile.id] ?? [];
        return (
          <li key={profile.id}>
            <details className="group rounded-lg border bg-card" open={index === 0}>
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                <span className="font-medium">{formatDateOnly(profile.measured_on)}</span>
                {index === 0 && <Badge variant="brand">Latest</Badge>}
                <span className="text-sm text-muted-foreground">
                  {profile.values.length} measurement{profile.values.length === 1 ? "" : "s"} · {profile.unit}
                </span>
                {orders.length > 0 && (
                  <Badge variant="outline">Used by {orders.join(", ")}</Badge>
                )}
                <span className="ml-auto text-xs text-muted-foreground group-open:hidden">Show</span>
                <span className="ml-auto hidden text-xs text-muted-foreground group-open:inline">Hide</span>
              </summary>
              <div className="grid gap-3 border-t px-4 py-4">
                <MeasurementValues values={profile.values} />
                {profile.notes && <p className="text-sm text-muted-foreground">Notes: {profile.notes}</p>}
                <p className="text-xs text-muted-foreground">Recorded {formatDateTime(profile.created_at)}</p>
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}

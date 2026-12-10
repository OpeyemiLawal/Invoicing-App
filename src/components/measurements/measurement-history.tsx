import { Ruler } from "lucide-react";

import type { MeasurementProfile } from "@/lib/data/measurements";
import { formatDateOnly } from "@/lib/dates";
import { formatDateTime, formatMeasurement } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

/** One measurement set: values in a compact grid. */
export function MeasurementValues({ profile }: { profile: MeasurementProfile }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
      {profile.values.map((v) => (
        <div key={v.template_id} className="flex items-baseline justify-between gap-2 border-b border-dashed pb-1">
          <dt className="truncate text-sm text-muted-foreground">{v.field_name}</dt>
          <dd className="text-sm font-medium tabular-nums">
            {formatMeasurement(v.value)} <span className="text-xs font-normal text-muted-foreground">{v.unit}</span>
          </dd>
        </div>
      ))}
    </dl>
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
                <MeasurementValues profile={profile} />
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

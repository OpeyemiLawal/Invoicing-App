import { valuesForStyle, type RecordedValue } from "@/lib/measurements/layout";
import { Badge } from "@/components/ui/badge";
import { MeasurementValues } from "@/components/measurements/measurement-history";

type Item = {
  id: string;
  category: string;
  style_id: string | null;
  garment_id: string | null;
  style_name: string | null;
  garment_name: string | null;
};

/**
 * The measurements linked to an order. Items with a style get their own
 * panel showing only what applies to that garment and style (e.g. trouser
 * length for Bootcut); the full set stays one click away.
 */
export function OrderMeasurements({ items, values }: { items: Item[]; values: RecordedValue[] }) {
  const seen = new Set<string>();
  const styled = items.filter((item) => {
    if (!item.style_id || !item.garment_id) return false;
    const key = `${item.garment_id}:${item.style_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const panels = styled
    .map((item) => ({ item, values: valuesForStyle(values, item.garment_id!, item.style_id!) }))
    .filter((p) => p.values.length > 0);

  if (panels.length === 0) return <MeasurementValues values={values} />;

  return (
    <div className="grid gap-4">
      {panels.map(({ item, values: v }) => (
        <section
          key={item.id}
          aria-label={`${item.garment_name}, ${item.style_name}`}
          className="grid gap-3 rounded-xl border bg-muted/40 p-4"
        >
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{item.garment_name}</span>
            <Badge variant="info">{item.style_name}</Badge>
            {item.category !== item.garment_name && <span className="text-muted-foreground">for {item.category}</span>}
          </p>
          {/* The panel names the style, so each value shows as a plain field */}
          <MeasurementValues
            values={v.map((x) => ({ ...x, garment_id: null, garment_name: null, style_id: null, style_name: null }))}
          />
        </section>
      ))}
      <details className="group" open={items.some((item) => !item.style_id)}>
        <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
          <span className="group-open:hidden">Show the full measurement set</span>
          <span className="hidden group-open:inline">Hide the full measurement set</span>
        </summary>
        <div className="mt-3">
          <MeasurementValues values={values} />
        </div>
      </details>
    </div>
  );
}

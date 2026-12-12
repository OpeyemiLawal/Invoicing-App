import type { Metadata } from "next";

import { listMeasurementLayout } from "@/lib/data/measurements";
import { PageHeader } from "@/components/page-header";
import { MeasurementSettings } from "@/components/settings/measurement-settings";

export const metadata: Metadata = { title: "Measurement settings" };

export default async function MeasurementSettingsPage() {
  const { garments, styles, fields } = await listMeasurementLayout({ includeHidden: true });

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader
        title="Measurements"
        description="Set up the garments you sew, their styles and the fields you measure. All values are in centimetres (cm). Renaming or hiding anything never changes measurements you've already recorded."
      />
      <MeasurementSettings garments={garments} styles={styles} fields={fields} />
    </div>
  );
}

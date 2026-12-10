import type { Metadata } from "next";

import { listMeasurementFields } from "@/lib/data/measurements";
import { PageHeader } from "@/components/page-header";
import { MeasurementFieldsManager } from "@/components/settings/measurement-fields-manager";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Measurement fields" };

export default async function MeasurementFieldsPage() {
  const fields = await listMeasurementFields({ includeHidden: true });

  return (
    <div className="grid grid-cols-1 max-w-2xl gap-6">
      <PageHeader
        title="Measurement fields"
        description="The fields shown when you record a customer's measurements. All values are in centimetres (cm)."
      />
      <Card>
        <CardHeader>
          <CardTitle>Fields</CardTitle>
          <CardDescription>
            Renaming or hiding a field never changes measurements you&apos;ve already recorded.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MeasurementFieldsManager fields={fields} />
        </CardContent>
      </Card>
    </div>
  );
}

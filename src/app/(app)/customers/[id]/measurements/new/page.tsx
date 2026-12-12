import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Settings2 } from "lucide-react";

import { getCustomer } from "@/lib/data/customers";
import { listMeasurementLayout, listMeasurementProfiles } from "@/lib/data/measurements";
import { buildFormSections, valueKey } from "@/lib/measurements/layout";
import { todayInLagos } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { MeasurementSetForm } from "@/components/measurements/measurement-set-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "New measurements" };

export default async function NewMeasurementsPage({ params }: PageProps<"/customers/[id]/measurements/new">) {
  const { id } = await params;
  const customer = await getCustomer(id);
  if (customer.archived_at) redirect(`/customers/${id}`);

  const [layout, profiles] = await Promise.all([listMeasurementLayout(), listMeasurementProfiles(id)]);
  const sections = buildFormSections(layout.garments, layout.styles, layout.fields);
  const latest = profiles[0] ?? null;

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="New measurements"
        description={customer.full_name}
        actions={
          <Link
            href="/settings/measurements"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <Settings2 className="size-4" aria-hidden />
            Garments & fields
          </Link>
        }
      />
      <Card>
        <CardContent>
          <MeasurementSetForm
            customerId={id}
            sections={sections}
            today={todayInLagos()}
            previous={
              latest
                ? {
                    id: latest.id,
                    measured_on: latest.measured_on,
                    values: Object.fromEntries(latest.values.map((v) => [valueKey(v.template_id, v.style_id), v.value])),
                  }
                : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}

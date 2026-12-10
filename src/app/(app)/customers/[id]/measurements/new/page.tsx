import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Settings2 } from "lucide-react";

import { getCustomer } from "@/lib/data/customers";
import { listMeasurementFields, listMeasurementProfiles } from "@/lib/data/measurements";
import { todayInLagos } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { MeasurementSetForm } from "@/components/measurements/measurement-set-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "New measurements" };

export default async function NewMeasurementsPage({ params }: PageProps<"/customers/[id]/measurements/new">) {
  const { id } = await params;
  const customer = await getCustomer(id);
  if (customer.archived_at) redirect(`/customers/${id}`);

  const [fields, profiles] = await Promise.all([listMeasurementFields(), listMeasurementProfiles(id)]);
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
            Manage fields
          </Link>
        }
      />
      <Card>
        <CardContent>
          <MeasurementSetForm
            customerId={id}
            fields={fields.map((f) => ({ id: f.id, name: f.name }))}
            today={todayInLagos()}
            previous={
              latest
                ? {
                    id: latest.id,
                    measured_on: latest.measured_on,
                    values: Object.fromEntries(latest.values.map((v) => [v.template_id, v.value])),
                  }
                : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}

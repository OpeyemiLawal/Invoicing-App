import Link from "next/link";
import type { Metadata } from "next";
import { History, Plus, Ruler, Settings2 } from "lucide-react";

import { listMeasurementOverview } from "@/lib/data/measurements";
import { firstParam, parsePage, sanitizeSearch } from "@/lib/data/pagination";
import { formatDateOnly } from "@/lib/dates";
import { valueLabel } from "@/lib/measurements/layout";
import { formatMeasurement } from "@/lib/format";
import { parseMeasuredFilter, previewValues, type MeasuredFilter } from "@/lib/measurements/overview";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { ListSearch } from "@/components/list-search";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Measurements" };

const FILTERS: { value: MeasuredFilter; label: string }[] = [
  { value: "", label: "All" },
  { value: "measured", label: "Measured" },
  { value: "not_measured", label: "Not measured yet" },
];

export default async function MeasurementsPage({ searchParams }: PageProps<"/measurements">) {
  const params = await searchParams;
  const q = sanitizeSearch(params.q);
  const filter = parseMeasuredFilter(firstParam(params.filter));
  const { rows, total, page } = await listMeasurementOverview({ q, filter, page: parsePage(params.page) });

  const tabHref = (value: MeasuredFilter) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (value) sp.set("filter", value);
    const s = sp.toString();
    return s ? `/measurements?${s}` : "/measurements";
  };

  const emptyTitle = q
    ? "No customers match your search"
    : filter === "measured"
      ? "No measurements yet"
      : filter === "not_measured"
        ? "Everyone has been measured"
        : "No customers yet";
  const emptyDescription = q
    ? "Check the spelling, or search by phone number instead."
    : filter === "not_measured"
      ? "Every active customer has at least one measurement set."
      : "Add a customer first, then record their measurements.";

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Measurements"
        description="Each customer's latest measurements. Every update is kept in their history."
        actions={
          <Button asChild variant="outline">
            <Link href="/settings/measurements">
              <Settings2 aria-hidden />
              Garments &amp; fields
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3">
        <nav aria-label="Filter customers" className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1">
          {FILTERS.map(({ value, label }) => (
            <Link
              key={value || "all"}
              href={tabHref(value)}
              aria-current={filter === value ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                filter === value ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <ListSearch action="/measurements" q={q} placeholder="Search by name or phone" hidden={{ filter }} />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Ruler}
          title={emptyTitle}
          description={emptyDescription}
          action={
            !q && filter === "" ? (
              <Button asChild>
                <Link href="/customers/new">
                  <Plus aria-hidden />
                  Add customer
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Customer</TableHead>
                <TableHead className="hidden sm:table-cell">Last measured</TableHead>
                <TableHead className="hidden lg:table-cell">Latest measurements</TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ customer, latest }) => {
                const preview = latest ? previewValues(latest.values) : [];
                return (
                  <TableRow key={customer.id}>
                    <TableCell className="align-top whitespace-normal">
                      <Link href={`/customers/${customer.id}#measurements`} className="font-medium hover:underline">
                        {customer.full_name}
                      </Link>
                      <p className="text-sm text-muted-foreground">{customer.phone ?? "No phone"}</p>
                      {/* Smaller screens: date and values under the name */}
                      <p className="mt-1 text-sm sm:hidden">
                        {latest ? `Measured ${formatDateOnly(latest.measured_on)} · ${latest.unit}` : <NotMeasured />}
                      </p>
                      {preview.length > 0 && (
                        <p className="mt-0.5 text-sm text-muted-foreground lg:hidden">
                          <ValuePreview values={preview} />
                        </p>
                      )}
                      <div className="mt-2 sm:hidden">
                        <RowActions customer={customer} measured={Boolean(latest)} />
                      </div>
                    </TableCell>
                    <TableCell className="hidden align-top whitespace-nowrap sm:table-cell">
                      {latest ? (
                        <>
                          <span>{formatDateOnly(latest.measured_on)}</span>
                          <span className="block text-xs text-muted-foreground">
                            {latest.setCount} {latest.setCount === 1 ? "set" : "sets"} · {latest.unit}
                          </span>
                        </>
                      ) : (
                        <NotMeasured />
                      )}
                    </TableCell>
                    <TableCell className="hidden align-top whitespace-normal lg:table-cell">
                      {preview.length > 0 ? (
                        <span className="text-sm">
                          <ValuePreview values={preview} />
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden align-top sm:table-cell">
                      <RowActions customer={customer} measured={Boolean(latest)} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <Pagination basePath="/measurements" params={{ q, filter }} page={page} total={total} />
    </div>
  );
}

function RowActions({ customer, measured }: { customer: { id: string; full_name: string }; measured: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5 sm:justify-end">
      {measured && (
        <Button asChild size="sm" variant="ghost" className="max-sm:px-2">
          <Link href={`/customers/${customer.id}#measurements`} aria-label={`Measurement history for ${customer.full_name}`}>
            <History aria-hidden />
            History
          </Link>
        </Button>
      )}
      <Button asChild size="sm" variant={measured ? "outline" : "default"}>
        <Link href={`/customers/${customer.id}/measurements/new`} aria-label={`New measurements for ${customer.full_name}`}>
          <Plus aria-hidden />
          New measurements
        </Link>
      </Button>
    </div>
  );
}

function NotMeasured() {
  return <span className="text-sm text-muted-foreground">Not measured yet</span>;
}

function ValuePreview({
  values,
}: {
  values: { field_name: string; style_name?: string | null; value: string; unit: string }[];
}) {
  return (
    <>
      {values.map((v, i) => (
        <span key={valueLabel(v)} className="whitespace-nowrap">
          {i > 0 && <span className="text-muted-foreground"> · </span>}
          {valueLabel(v)} <span className="font-medium tabular-nums">{formatMeasurement(v.value)}</span>
        </span>
      ))}
    </>
  );
}

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { createMeasurementSet } from "@/lib/actions/measurements";
import { applyServerErrors, isRedirectError } from "@/lib/forms";
import { formatDateOnly } from "@/lib/dates";
import {
  MEASUREMENT_UNIT,
  measurementSetSchema,
  type MeasurementSetFormValues,
  type MeasurementSetValues,
} from "@/lib/validation/measurements";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Field = { id: string; name: string };
type Previous = { id: string; measured_on: string; values: Record<string, string> };

export function MeasurementSetForm({
  customerId,
  fields,
  today,
  previous,
}: {
  customerId: string;
  fields: Field[];
  today: string;
  previous: Previous | null;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const [basedOn, setBasedOn] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  const form = useForm<MeasurementSetFormValues, unknown, MeasurementSetValues>({
    resolver: zodResolver(measurementSetSchema),
    defaultValues: {
      measuredOn: today,
      notes: "",
      values: Object.fromEntries(fields.map((f) => [f.id, ""])),
    },
  });
  const { errors } = form.formState;
  const valueErrors = (errors.values ?? {}) as Record<string, { message?: string } | undefined> & {
    message?: string;
    root?: { message?: string };
  };
  // "Enter at least one measurement" is reported on the group (values.root).
  const groupError = valueErrors.root?.message ?? valueErrors.message;

  function copyPrevious() {
    if (!previous) return;
    for (const f of fields) {
      form.setValue(`values.${f.id}`, previous.values[f.id] ?? "", { shouldDirty: true });
    }
    setBasedOn(previous.id);
  }

  const onSubmit = form.handleSubmit(() => {
    setFormError(null);
    const raw = form.getValues();
    startTransition(async () => {
      try {
        const result = await createMeasurementSet(customerId, raw, basedOn);
        if (!result.ok) {
          applyServerErrors(result, form.setError);
          setFormError(result.error);
        }
      } catch (error) {
        if (isRedirectError(error)) throw error;
        setFormError("Something went wrong. Check your connection and try again.");
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-6">
      {formError && <FormAlert>{formError}</FormAlert>}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <FormField id="measuredOn" label="Measured on" error={errors.measuredOn?.message} className="sm:w-56">
          {(aria) => <Input {...aria} type="date" max={today} {...form.register("measuredOn")} />}
        </FormField>
        {previous && (
          <Button type="button" variant="outline" onClick={copyPrevious}>
            <Copy aria-hidden />
            Start from {formatDateOnly(previous.measured_on)}
          </Button>
        )}
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">
          Measurements <span className="font-normal text-muted-foreground">(in {MEASUREMENT_UNIT}, leave blank to skip)</span>
        </legend>
        {groupError && <p role="alert" className="text-xs font-medium text-destructive">{groupError}</p>}
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
          {fields.map((f) => {
            const error = f.id === "root" ? undefined : valueErrors[f.id]?.message;
            const id = `value-${f.id}`;
            return (
              <div key={f.id} className="grid gap-1.5">
                <Label htmlFor={id} className="truncate">{f.name}</Label>
                <div className="relative">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${id}-error` : undefined}
                    className="pr-10 tabular-nums"
                    {...form.register(`values.${f.id}`)}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                    {MEASUREMENT_UNIT}
                  </span>
                </div>
                {error && (
                  <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      <FormField id="notes" label="Notes" optional error={errors.notes?.message}>
        {(aria) => <Textarea {...aria} rows={2} placeholder="e.g. Prefers a loose fit" {...form.register("notes")} />}
      </FormField>

      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pending={pending} pendingText="Saving…">Save measurements</SubmitButton>
        <Button asChild variant="ghost">
          <Link href={`/customers/${customerId}#measurements`}>Cancel</Link>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Saved measurements can&apos;t be edited. To change them later, record a new set. Older sets stay
        in the history and orders keep the set they were made with.
      </p>
    </form>
  );
}

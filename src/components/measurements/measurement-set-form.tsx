"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ChevronDown, Copy } from "lucide-react";
import { useForm, useWatch, type UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { createMeasurementSet } from "@/lib/actions/measurements";
import { applyServerErrors, isRedirectError } from "@/lib/forms";
import { formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { formKeys, valueKey, type FormSection } from "@/lib/measurements/layout";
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

/** values are keyed like the form: valueKey(templateId, styleId) */
type Previous = { id: string; measured_on: string; values: Record<string, string> };
type ValueErrors = Record<string, { message?: string } | undefined>;

function ValueInput({
  name,
  label,
  srLabel,
  error,
  labelHiddenOnWide,
  register,
}: {
  name: string;
  label: string;
  srLabel?: string;
  error?: string;
  /** in the style grid, the column header names the style on wider screens */
  labelHiddenOnWide?: boolean;
  register: UseFormRegister<MeasurementSetFormValues>;
}) {
  const id = `value-${name}`;
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label
        htmlFor={id}
        className={cn("truncate font-normal text-muted-foreground", labelHiddenOnWide && "md:sr-only")}
        title={label}
      >
        {srLabel ? (
          <>
            <span className="sr-only">{srLabel} </span>
            {label}
          </>
        ) : (
          label
        )}
      </Label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="pr-10 tabular-nums"
          {...register(`values.${name}`)}
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
          {MEASUREMENT_UNIT}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function GarmentSection({
  section,
  register,
  errors,
  filled,
}: {
  section: FormSection;
  register: UseFormRegister<MeasurementSetFormValues>;
  errors: ValueErrors;
  filled: number;
}) {
  const plain = section.fields.filter((f) => !f.variesByStyle);
  const perStyle = section.fields.filter((f) => f.variesByStyle);
  const title = section.garment?.name ?? "Other";
  const headingId = `section-${section.garment?.id ?? "other"}`;

  return (
    <details open className="group rounded-2xl border bg-background/60">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span id={headingId} className="flex-1 text-lg font-semibold tracking-tight">
          {title}
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">{filled ? `${filled} filled` : "Not measured"}</span>
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
      </summary>

      <div role="group" aria-labelledby={headingId} className="grid gap-5 border-t px-4 py-4 sm:px-5">
        {plain.length > 0 && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
            {plain.map((f) => (
              <ValueInput
                key={f.id}
                name={valueKey(f.id)}
                label={f.name}
                error={errors[valueKey(f.id)]?.message}
                register={register}
              />
            ))}
          </div>
        )}

        {perStyle.length > 0 && (
          <div
            className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-muted/60 p-3 sm:p-4 md:grid-cols-[minmax(7rem,10rem)_repeat(var(--styles),minmax(0,1fr))] md:items-center md:gap-y-2"
            style={{ "--styles": section.styles.length } as React.CSSProperties}
          >
            {/* Column headers on wider screens; each box keeps its own label for screen readers */}
            <div aria-hidden className="hidden text-xs font-medium text-muted-foreground md:block">
              By style
            </div>
            {section.styles.map((st) => (
              <div key={st.id} aria-hidden className="hidden truncate text-sm font-medium md:block" title={st.name}>
                {st.name}
              </div>
            ))}
            {perStyle.map((f) => (
              <div key={f.id} role="group" aria-label={f.name} className="contents">
                <div className="col-span-2 pt-1 text-sm font-medium md:col-span-1 md:pt-0">{f.name}</div>
                {section.styles.map((st) => {
                  const key = valueKey(f.id, st.id);
                  return (
                    <ValueInput
                      key={key}
                      name={key}
                      label={st.name}
                      srLabel={f.name}
                      error={errors[key]?.message}
                      labelHiddenOnWide
                      register={register}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

export function MeasurementSetForm({
  customerId,
  sections,
  today,
  previous,
}: {
  customerId: string;
  sections: FormSection[];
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
      values: Object.fromEntries(formKeys(sections).map((k) => [k, ""])),
    },
  });
  const { errors } = form.formState;
  const valueErrors = (errors.values ?? {}) as ValueErrors & {
    message?: string;
    root?: { message?: string };
  };
  // "Enter at least one measurement" is reported on the group (values.root).
  const groupError = valueErrors.root?.message ?? valueErrors.message;

  const watched = useWatch({ control: form.control, name: "values" }) ?? {};
  const filledIn = (section: FormSection) =>
    formKeys([section]).filter((k) => (watched[k] ?? "").trim() !== "").length;

  function copyPrevious() {
    if (!previous) return;
    for (const key of formKeys(sections)) {
      form.setValue(`values.${key}`, previous.values[key] ?? "", { shouldDirty: true });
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

      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          All values in {MEASUREMENT_UNIT}. Fill in only what you measured; blank boxes are skipped.
        </p>
        {groupError && <p role="alert" className="text-xs font-medium text-destructive">{groupError}</p>}
        {sections.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            There are no measurement fields yet.{" "}
            <Link href="/settings/measurements" className="font-medium text-foreground underline underline-offset-4">
              Set up garments and fields
            </Link>
            .
          </p>
        ) : (
          sections.map((section) => (
            <GarmentSection
              key={section.garment?.id ?? "other"}
              section={section}
              register={form.register}
              errors={valueErrors}
              filled={filledIn(section)}
            />
          ))
        )}
      </div>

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

"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { createOrder, getMeasurementOptions, updateOrder } from "@/lib/actions/orders";
import { applyServerErrors, isRedirectError } from "@/lib/forms";
import { newRequestId } from "@/lib/request-id";
import { formatDateOnly } from "@/lib/dates";
import { formatKobo, parseNairaToKobo } from "@/lib/money";
import {
  CLOTHING_CATEGORIES,
  orderSchema,
  type OrderFormValues,
  type OrderValues,
} from "@/lib/validation/order";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

export type CustomerOption = { id: string; full_name: string; phone: string | null };
export type StyleOption = { id: string; name: string; garmentId: string; garmentName: string; hidden: boolean };
export type MeasurementOption = { id: string; measured_on: string; notes: string | null; valueCount: number };

const EMPTY_ITEM = { category: "", styleId: "", description: "", quantity: "1", unitPrice: "" };

/** Display-only total of quantity x price in exact kobo; the database computes the stored total. */
function lineKobo(quantity: string, unitPrice: string) {
  const price = parseNairaToKobo(unitPrice ?? "");
  const qty = /^\d{1,4}$/.test(quantity ?? "") ? BigInt(quantity) : null;
  return price === null || qty === null ? null : price * qty;
}

export function OrderForm({
  orderId,
  customers,
  fixedCustomer,
  initialMeasurementOptions,
  styleOptions,
  defaultValues,
  cancelHref,
}: {
  orderId?: string;
  customers: CustomerOption[];
  /** When set, the customer can't be changed (editing, or started from a customer page). */
  fixedCustomer?: CustomerOption;
  initialMeasurementOptions: MeasurementOption[];
  styleOptions: StyleOption[];
  defaultValues: OrderFormValues;
  cancelHref: string;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const [measurementOptions, setMeasurementOptions] = useState(initialMeasurementOptions);
  const [loadingMeasurements, setLoadingMeasurements] = useState(false);
  const [pending, startTransition] = useTransition();
  // One id for this form: if the same order is submitted twice, the database
  // returns the first order instead of creating a duplicate.
  const [clientRequestId] = useState(newRequestId);

  const form = useForm<OrderFormValues, unknown, OrderValues>({
    resolver: zodResolver(orderSchema),
    defaultValues,
  });
  const { errors } = form.formState;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });

  const customerId = useWatch({ control: form.control, name: "customerId" });
  const items = useWatch({ control: form.control, name: "items" });
  const orderDate = useWatch({ control: form.control, name: "orderDate" });

  // Load the chosen customer's measurement sets when the customer changes.
  const requestRef = useRef(0);
  async function loadMeasurements(nextCustomerId: string) {
    const request = ++requestRef.current;
    form.setValue("measurementProfileId", "");
    setMeasurementOptions([]);
    if (!nextCustomerId) return;
    setLoadingMeasurements(true);
    try {
      const options = await getMeasurementOptions(nextCustomerId);
      if (request !== requestRef.current) return; // a newer choice won
      setMeasurementOptions(options);
      // Pre-select the latest set; the user can change it.
      if (options[0]) form.setValue("measurementProfileId", options[0].id);
    } catch {
      if (request === requestRef.current) setMeasurementOptions([]);
    } finally {
      if (request === requestRef.current) setLoadingMeasurements(false);
    }
  }

  const lines = useMemo(() => (items ?? []).map((i) => lineKobo(i.quantity, i.unitPrice)), [items]);
  const total = lines.every((l) => l !== null)
    ? lines.reduce<bigint>((sum, l) => sum + (l as bigint), BigInt(0))
    : null;

  const onSubmit = form.handleSubmit(() => {
    setFormError(null);
    const raw = form.getValues();
    startTransition(async () => {
      try {
        const result = orderId ? await updateOrder(orderId, raw) : await createOrder(raw, clientRequestId);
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

  const itemErrors = errors.items;

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-6">
      {formError && <FormAlert>{formError}</FormAlert>}

      <section className="grid gap-5 rounded-xl border bg-card p-5 sm:p-6">
        <h2 className="font-semibold">Customer and measurements</h2>
        {fixedCustomer ? (
          <div className="grid gap-1">
            <span className="text-sm font-medium">Customer</span>
            <p className="text-sm">
              {fixedCustomer.full_name}
              {fixedCustomer.phone && <span className="text-muted-foreground"> · {fixedCustomer.phone}</span>}
            </p>
          </div>
        ) : (
          <FormField id="customerId" label="Customer" error={errors.customerId?.message}>
            {(aria) => (
              <NativeSelect
                {...aria}
                {...form.register("customerId", { onChange: (e) => void loadMeasurements(e.target.value) })}
              >
                <option value="">Choose a customer…</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                    {c.phone ? ` · ${c.phone}` : ""}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>
        )}

        <FormField
          id="measurementProfileId"
          label="Measurements to use"
          optional
          description={
            customerId && !loadingMeasurements && measurementOptions.length === 0
              ? "This customer has no measurements yet. You can add them from their profile."
              : "This exact set stays linked to the order, even if new measurements are recorded later."
          }
          error={errors.measurementProfileId?.message}
        >
          {(aria) => (
            <NativeSelect {...aria} disabled={!customerId || loadingMeasurements} {...form.register("measurementProfileId")}>
              <option value="">{loadingMeasurements ? "Loading…" : "No measurements"}</option>
              {measurementOptions.map((m, i) => (
                <option key={m.id} value={m.id}>
                  {formatDateOnly(m.measured_on)}
                  {i === 0 ? " (latest)" : ""} · {m.valueCount} values
                  {m.notes ? ` · ${m.notes.slice(0, 40)}` : ""}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </section>

      <section className="grid gap-5 rounded-xl border bg-card p-5 sm:p-6">
        <h2 className="font-semibold">Dates</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="orderDate" label="Order date" error={errors.orderDate?.message}>
            {(aria) => <Input {...aria} type="date" {...form.register("orderDate")} />}
          </FormField>
          <FormField
            id="expectedDeliveryDate"
            label="Expected delivery"
            optional
            error={errors.expectedDeliveryDate?.message}
          >
            {(aria) => <Input {...aria} type="date" min={orderDate || undefined} {...form.register("expectedDeliveryDate")} />}
          </FormField>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Clothing items</h2>
          <span className="text-xs text-muted-foreground">Prices in ₦ (NGN)</span>
        </div>
        {(itemErrors?.root?.message ?? itemErrors?.message) && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {itemErrors?.root?.message ?? itemErrors?.message}
          </p>
        )}

        <datalist id="clothing-categories">
          {CLOTHING_CATEGORIES.map((c) => <option key={c} value={c} />)}
        </datalist>

        <ol className="grid gap-4">
          {fields.map((field, index) => {
            const e = itemErrors?.[index];
            // undefined for a just-added row until the watched values catch up
            const line: bigint | null | undefined = lines[index];
            const id = (name: string) => `items-${index}-${name}`;
            return (
              <li key={field.id} className="grid gap-3 rounded-lg border bg-background/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Item {index + 1}</span>
                  {fields.length > 1 && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)}>
                      <Trash2 aria-hidden />
                      Remove
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_13rem_5rem_8rem]">
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("category")}>Clothing type</Label>
                    <Input
                      id={id("category")}
                      list="clothing-categories"
                      placeholder="e.g. Agbada"
                      aria-invalid={Boolean(e?.category)}
                      {...form.register(`items.${index}.category`)}
                    />
                    {e?.category && <p role="alert" className="text-xs text-destructive">{e.category.message}</p>}
                  </div>
                  <StyleSelect
                    id={id("styleId")}
                    options={styleOptions}
                    selected={items?.[index]?.styleId ?? ""}
                    error={e?.styleId?.message}
                    {...form.register(`items.${index}.styleId`, {
                      onChange: (event: React.ChangeEvent<HTMLSelectElement>) => {
                        // Fill an empty clothing type from the garment, e.g. "Trousers".
                        const picked = styleOptions.find((o) => o.id === event.target.value);
                        if (picked && !form.getValues(`items.${index}.category`).trim()) {
                          form.setValue(`items.${index}.category`, picked.garmentName, { shouldDirty: true });
                        }
                      },
                    })}
                  />
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("quantity")}>Qty</Label>
                    <Input
                      id={id("quantity")}
                      inputMode="numeric"
                      aria-invalid={Boolean(e?.quantity)}
                      className="tabular-nums"
                      {...form.register(`items.${index}.quantity`)}
                    />
                    {e?.quantity && <p role="alert" className="text-xs text-destructive">{e.quantity.message}</p>}
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("unitPrice")}>Unit price (₦)</Label>
                    <Input
                      id={id("unitPrice")}
                      inputMode="decimal"
                      placeholder="0.00"
                      aria-invalid={Boolean(e?.unitPrice)}
                      className="tabular-nums"
                      {...form.register(`items.${index}.unitPrice`)}
                    />
                    {e?.unitPrice && <p role="alert" className="text-xs text-destructive">{e.unitPrice.message}</p>}
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={id("description")}>
                    Description <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Textarea
                    id={id("description")}
                    rows={2}
                    placeholder="Fabric, colour, style details…"
                    {...form.register(`items.${index}.description`)}
                  />
                </div>
                <p className="text-right text-sm text-muted-foreground">
                  Line total:{" "}
                  <span className="font-medium text-foreground tabular-nums">{line == null ? "—" : formatKobo(line)}</span>
                </p>
              </li>
            );
          })}
        </ol>

        <Button
          type="button"
          variant="outline"
          className="w-fit"
          onClick={() => append({ ...EMPTY_ITEM })}
          disabled={fields.length >= 50}
        >
          <Plus aria-hidden />
          Add another item
        </Button>

        <div className="flex items-center justify-between border-t pt-4">
          <span className="font-medium">Order total</span>
          <span className="text-lg font-semibold tabular-nums">{total === null ? "—" : formatKobo(total)}</span>
        </div>
      </section>

      <section className="grid gap-5 rounded-xl border bg-card p-5 sm:p-6">
        <FormField id="notes" label="Special instructions" optional error={errors.notes?.message}>
          {(aria) => <Textarea {...aria} rows={3} placeholder="e.g. Customer will bring own fabric" {...form.register("notes")} />}
        </FormField>
      </section>

      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={pending} pendingText="Saving…">
          {orderId ? "Save changes" : "Create order"}
        </SubmitButton>
        <Button asChild variant="ghost">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

/**
 * Optional garment style for an item, grouped by garment. Hidden styles are
 * left out, except the one an existing item already uses.
 */
function StyleSelect({
  id,
  options,
  selected,
  error,
  ...props
}: {
  id: string;
  options: StyleOption[];
  selected: string;
  error?: string;
} & React.ComponentProps<"select">) {
  const visible = options.filter((o) => !o.hidden || o.id === selected);
  const garments = [...new Map(visible.map((o) => [o.garmentId, o.garmentName])).entries()];
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        Style <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      <NativeSelect id={id} aria-invalid={Boolean(error)} disabled={visible.length === 0} {...props}>
        <option value="">No style</option>
        {garments.map(([garmentId, garmentName]) => (
          <optgroup key={garmentId} label={garmentName}>
            {visible
              .filter((o) => o.garmentId === garmentId)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {o.hidden ? " (hidden)" : ""}
                </option>
              ))}
          </optgroup>
        ))}
      </NativeSelect>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

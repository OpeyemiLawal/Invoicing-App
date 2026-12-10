"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Percent, Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { createInvoiceDraft, updateInvoiceDraft } from "@/lib/actions/invoices";
import { applyServerErrors, isRedirectError } from "@/lib/forms";
import { newRequestId } from "@/lib/request-id";
import { formatKobo, koboToDecimalString, parseNairaToKobo, percentOfKobo } from "@/lib/money";
import {
  invoiceDraftSchema,
  type InvoiceDraftFormValues,
  type InvoiceDraftValues,
} from "@/lib/validation/invoice";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

export type InvoiceCustomerOption = { id: string; full_name: string; phone: string | null };

const EMPTY_ITEM = { description: "", quantity: "1", unitPrice: "" };

/** Display-only line total in exact kobo; the database computes the real totals. */
function lineKobo(quantity: string | undefined, unitPrice: string | undefined) {
  const price = parseNairaToKobo(unitPrice ?? "");
  const qty = /^\d{1,4}$/.test(quantity ?? "") ? BigInt(quantity!) : null;
  return price === null || qty === null ? null : price * qty;
}

export function InvoiceForm({
  invoiceId,
  customers,
  fixedCustomer,
  defaultValues,
  cancelHref,
}: {
  invoiceId?: string;
  customers: InvoiceCustomerOption[];
  fixedCustomer?: InvoiceCustomerOption;
  defaultValues: InvoiceDraftFormValues;
  cancelHref: string;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const [percent, setPercent] = useState("");
  const [pending, startTransition] = useTransition();
  const [clientRequestId] = useState(newRequestId);

  const form = useForm<InvoiceDraftFormValues, unknown, InvoiceDraftValues>({
    resolver: zodResolver(invoiceDraftSchema),
    defaultValues,
  });
  const { errors } = form.formState;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
  const items = useWatch({ control: form.control, name: "items" });
  const discount = useWatch({ control: form.control, name: "discount" });
  const issueDate = useWatch({ control: form.control, name: "issueDate" });

  const lines = useMemo(() => (items ?? []).map((i) => lineKobo(i.quantity, i.unitPrice)), [items]);
  const subtotal = lines.every((l) => l != null) ? lines.reduce<bigint>((a, l) => a + (l as bigint), BigInt(0)) : null;
  const discountKobo = (discount ?? "").trim() === "" ? BigInt(0) : parseNairaToKobo(discount ?? "");
  const total = subtotal !== null && discountKobo !== null ? subtotal - discountKobo : null;

  function applyPercent() {
    if (subtotal === null) return;
    const kobo = percentOfKobo(subtotal, percent);
    if (kobo === null) {
      form.setError("discount", { type: "manual", message: "Enter a percentage between 0 and 100" });
      return;
    }
    form.setValue("discount", koboToDecimalString(kobo), { shouldDirty: true, shouldValidate: true });
  }

  const onSubmit = form.handleSubmit(() => {
    setFormError(null);
    const raw = form.getValues();
    startTransition(async () => {
      try {
        const result = invoiceId
          ? await updateInvoiceDraft(invoiceId, raw)
          : await createInvoiceDraft(raw, clientRequestId);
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
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      {formError && <FormAlert>{formError}</FormAlert>}

      <section className="grid gap-5 rounded-xl border bg-card p-5 sm:p-6">
        <h2 className="font-semibold">Customer and dates</h2>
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
              <NativeSelect {...aria} {...form.register("customerId")}>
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
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="issueDate" label="Issue date" error={errors.issueDate?.message}>
            {(aria) => <Input {...aria} type="date" {...form.register("issueDate")} />}
          </FormField>
          <FormField
            id="dueDate"
            label="Due date"
            optional
            description="If set, the invoice shows as Overdue after this date until it's paid."
            error={errors.dueDate?.message}
          >
            {(aria) => <Input {...aria} type="date" min={issueDate || undefined} {...form.register("dueDate")} />}
          </FormField>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Items</h2>
          <span className="text-xs text-muted-foreground">Prices in ₦ (NGN)</span>
        </div>
        {(itemErrors?.root?.message ?? itemErrors?.message) && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {itemErrors?.root?.message ?? itemErrors?.message}
          </p>
        )}

        <ol className="grid gap-4">
          {fields.map((field, index) => {
            const e = itemErrors?.[index];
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
                <div className="grid gap-1.5">
                  <Label htmlFor={id("description")}>Description</Label>
                  <Input
                    id={id("description")}
                    placeholder="e.g. Agbada – cream lace"
                    aria-invalid={Boolean(e?.description)}
                    {...form.register(`items.${index}.description`)}
                  />
                  {e?.description && <p role="alert" className="text-xs text-destructive">{e.description.message}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[6rem_10rem_1fr]">
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("quantity")}>Qty</Label>
                    <Input id={id("quantity")} inputMode="numeric" className="tabular-nums" aria-invalid={Boolean(e?.quantity)} {...form.register(`items.${index}.quantity`)} />
                    {e?.quantity && <p role="alert" className="text-xs text-destructive">{e.quantity.message}</p>}
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("unitPrice")}>Unit price (₦)</Label>
                    <Input id={id("unitPrice")} inputMode="decimal" placeholder="0.00" className="tabular-nums" aria-invalid={Boolean(e?.unitPrice)} {...form.register(`items.${index}.unitPrice`)} />
                    {e?.unitPrice && <p role="alert" className="text-xs text-destructive">{e.unitPrice.message}</p>}
                  </div>
                  <p className="col-span-2 self-end text-right text-sm text-muted-foreground sm:col-span-1">
                    Line total:{" "}
                    <span className="font-medium text-foreground tabular-nums">{line == null ? "—" : formatKobo(line)}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <Button type="button" variant="outline" className="w-fit" onClick={() => append({ ...EMPTY_ITEM })} disabled={fields.length >= 50}>
          <Plus aria-hidden />
          Add another item
        </Button>

        <div className="grid gap-3 border-t pt-4 sm:ml-auto sm:w-96">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{subtotal === null ? "—" : formatKobo(subtotal)}</span>
          </div>

          <FormField
            id="discount"
            label="Discount (₦)"
            optional
            description="A fixed naira amount. Use the % helper to work it out."
            error={errors.discount?.message}
          >
            {(aria) => <Input {...aria} inputMode="decimal" placeholder="0.00" className="tabular-nums" {...form.register("discount")} />}
          </FormField>
          <div className="flex items-end gap-2">
            <div className="grid flex-1 gap-1.5">
              <Label htmlFor="discount-percent" className="text-xs font-normal text-muted-foreground">
                Work out from a percentage
              </Label>
              <Input
                id="discount-percent"
                inputMode="decimal"
                placeholder="e.g. 10"
                value={percent}
                onChange={(e) => setPercent(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <Button type="button" variant="outline" onClick={applyPercent} disabled={subtotal === null || !percent}>
              <Percent aria-hidden />
              Apply
            </Button>
          </div>

          <div className="flex items-center justify-between border-t pt-3">
            <span className="font-medium">Total</span>
            <span className="text-lg font-semibold tabular-nums">
              {total === null ? "—" : total < BigInt(0) ? "Discount too large" : formatKobo(total)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">Final totals are calculated by the database when you issue.</p>
        </div>
      </section>

      <section className="grid gap-5 rounded-xl border bg-card p-5 sm:p-6">
        <FormField id="notes" label="Notes" optional description="Shown on the invoice." error={errors.notes?.message}>
          {(aria) => <Textarea {...aria} rows={3} {...form.register("notes")} />}
        </FormField>
      </section>

      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={pending} pendingText="Saving…">
          {invoiceId ? "Save draft" : "Save as draft"}
        </SubmitButton>
        <Button asChild variant="ghost">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

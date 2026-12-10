"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { updateBusinessSettings } from "@/lib/actions/business";
import { applyServerErrors } from "@/lib/forms";
import {
  businessSettingsSchema,
  type BusinessSettingsFormValues,
  type BusinessSettingsValues,
} from "@/lib/validation/business";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function BusinessSettingsForm({ defaultValues }: { defaultValues: BusinessSettingsFormValues }) {
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<BusinessSettingsFormValues, unknown, BusinessSettingsValues>({
    resolver: zodResolver(businessSettingsSchema),
    defaultValues,
  });
  const { errors, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(() => {
    setFormError(null);
    // Send the raw form values; the server validates them again.
    const raw = form.getValues();
    startTransition(async () => {
      try {
        const result = await updateBusinessSettings(raw);
        if (result.ok) {
          form.reset(raw);
          toast.success(result.message ?? "Saved.");
        } else {
          applyServerErrors(result, form.setError);
          setFormError(result.error);
        }
      } catch {
        setFormError("Something went wrong. Check your connection and try again.");
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField id="businessName" label="Business name" error={errors.businessName?.message}>
        {(aria) => <Input {...aria} autoComplete="organization" {...form.register("businessName")} />}
      </FormField>

      <div className="grid gap-5 sm:grid-cols-2">
        <FormField id="phone" label="Phone number" optional error={errors.phone?.message}>
          {(aria) => (
            <Input {...aria} type="tel" autoComplete="tel" inputMode="tel" {...form.register("phone")} />
          )}
        </FormField>
        <FormField id="email" label="Email" optional error={errors.email?.message}>
          {(aria) => (
            <Input {...aria} type="email" autoComplete="email" inputMode="email" {...form.register("email")} />
          )}
        </FormField>
      </div>

      <FormField id="address" label="Address" optional error={errors.address?.message}>
        {(aria) => <Textarea {...aria} rows={3} autoComplete="street-address" {...form.register("address")} />}
      </FormField>

      <FormField
        id="invoiceFooter"
        label="Invoice footer"
        optional
        description="Shown at the bottom of every new invoice, e.g. bank details or a thank-you note."
        error={errors.invoiceFooter?.message}
      >
        {(aria) => <Textarea {...aria} rows={3} {...form.register("invoiceFooter")} />}
      </FormField>

      <FormField
        id="receiptFooter"
        label="Receipt footer"
        optional
        description="Shown at the bottom of every new receipt."
        error={errors.receiptFooter?.message}
      >
        {(aria) => <Textarea {...aria} rows={3} {...form.register("receiptFooter")} />}
      </FormField>

      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} pendingText="Saving…" disabled={!isDirty}>
          Save changes
        </SubmitButton>
        {isDirty && !pending && (
          <span className="text-xs text-muted-foreground">You have unsaved changes.</span>
        )}
      </div>
    </form>
  );
}

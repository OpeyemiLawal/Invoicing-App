"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { createBusiness } from "@/lib/actions/business";
import { applyServerErrors, isRedirectError } from "@/lib/forms";
import { setupBusinessSchema, type SetupBusinessInput } from "@/lib/validation/business";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";

export function SetupBusinessForm() {
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<SetupBusinessInput>({
    resolver: zodResolver(setupBusinessSchema),
    defaultValues: { businessName: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      try {
        const result = await createBusiness(values);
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
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {formError && <FormAlert>{formError}</FormAlert>}
      <FormField
        id="businessName"
        label="Business name"
        description="You can change this later in Settings."
        error={form.formState.errors.businessName?.message}
      >
        {(aria) => (
          <Input {...aria} autoComplete="organization" autoFocus {...form.register("businessName")} />
        )}
      </FormField>
      <SubmitButton pending={pending} pendingText="Setting up…" className="w-full">
        Continue
      </SubmitButton>
    </form>
  );
}

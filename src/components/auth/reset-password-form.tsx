"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { updatePassword } from "@/lib/actions/auth";
import { applyServerErrors, isRedirectError } from "@/lib/forms";
import {
  PASSWORD_MIN_LENGTH,
  resetPasswordSchema,
  type ResetPasswordInput,
} from "@/lib/validation/auth";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";

export function ResetPasswordForm() {
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      try {
        const result = await updatePassword(values);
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
        id="password"
        label="New password"
        description={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        error={errors.password?.message}
      >
        {(aria) => (
          <Input
            {...aria}
            type="password"
            autoComplete="new-password"
            autoFocus
            {...form.register("password")}
          />
        )}
      </FormField>

      <FormField id="confirmPassword" label="Confirm new password" error={errors.confirmPassword?.message}>
        {(aria) => (
          <Input
            {...aria}
            type="password"
            autoComplete="new-password"
            {...form.register("confirmPassword")}
          />
        )}
      </FormField>

      <SubmitButton pending={pending} pendingText="Saving…" className="w-full">
        Save new password
      </SubmitButton>
    </form>
  );
}

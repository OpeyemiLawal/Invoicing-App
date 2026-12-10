"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { createCustomer, updateCustomer, type DuplicateCustomer } from "@/lib/actions/customers";
import { applyServerErrors, isRedirectError } from "@/lib/forms";
import {
  customerSchema,
  type CustomerFormValues,
  type CustomerValues,
} from "@/lib/validation/customer";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const EMPTY: CustomerFormValues = { fullName: "", phone: "", email: "", address: "", notes: "" };

export function CustomerForm({
  customerId,
  defaultValues = EMPTY,
  cancelHref,
}: {
  customerId?: string;
  defaultValues?: CustomerFormValues;
  cancelHref: string;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCustomer[] | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<CustomerFormValues, unknown, CustomerValues>({
    resolver: zodResolver(customerSchema),
    defaultValues,
  });
  const { errors } = form.formState;

  function save(confirmDuplicatePhone: boolean) {
    setFormError(null);
    const raw = form.getValues();
    startTransition(async () => {
      try {
        const result = customerId
          ? await updateCustomer(customerId, raw, { confirmDuplicatePhone })
          : await createCustomer(raw, { confirmDuplicatePhone });
        if (result.ok) return;
        if ("duplicates" in result) {
          setDuplicates(result.duplicates);
          return;
        }
        applyServerErrors(result, form.setError);
        setFormError(result.error);
      } catch (error) {
        if (isRedirectError(error)) throw error;
        setFormError("Something went wrong. Check your connection and try again.");
      }
    });
  }

  const onSubmit = form.handleSubmit(() => save(false));

  return (
    <>
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        {formError && <FormAlert>{formError}</FormAlert>}

        <FormField id="fullName" label="Full name" error={errors.fullName?.message}>
          {(aria) => <Input {...aria} autoComplete="off" autoFocus={!customerId} {...form.register("fullName")} />}
        </FormField>

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="phone" label="Phone number" error={errors.phone?.message}>
            {(aria) => <Input {...aria} type="tel" inputMode="tel" autoComplete="off" {...form.register("phone")} />}
          </FormField>
          <FormField id="email" label="Email" optional error={errors.email?.message}>
            {(aria) => <Input {...aria} type="email" inputMode="email" autoComplete="off" {...form.register("email")} />}
          </FormField>
        </div>

        <FormField id="address" label="Address" optional error={errors.address?.message}>
          {(aria) => <Textarea {...aria} rows={2} {...form.register("address")} />}
        </FormField>

        <FormField
          id="notes"
          label="Notes"
          optional
          description="Preferences, style notes or anything useful to remember."
          error={errors.notes?.message}
        >
          {(aria) => <Textarea {...aria} rows={3} {...form.register("notes")} />}
        </FormField>

        <div className="flex flex-wrap gap-2">
          <SubmitButton pending={pending} pendingText="Saving…">
            {customerId ? "Save changes" : "Add customer"}
          </SubmitButton>
          <Button asChild variant="ghost">
            <Link href={cancelHref}>Cancel</Link>
          </Button>
        </div>
      </form>

      <AlertDialog open={duplicates !== null} onOpenChange={(open) => !open && setDuplicates(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>This phone number is already used</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="grid gap-2">
                <p>Family members sometimes share a phone. Check this isn&apos;t the same person:</p>
                <ul className="list-disc pl-5">
                  {duplicates?.map((d) => (
                    <li key={d.id}>
                      <Link href={`/customers/${d.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
                        {d.full_name}
                      </Link>
                      {d.archived_at && " (archived)"}
                    </li>
                  ))}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setDuplicates(null);
                save(true);
              }}
            >
              Save anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

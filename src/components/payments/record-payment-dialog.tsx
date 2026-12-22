"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { recordPayment } from "@/lib/actions/payments";
import { applyServerErrors } from "@/lib/forms";
import { newRequestId } from "@/lib/request-id";
import { nowInLagosLocal } from "@/lib/dates";
import { formatNaira } from "@/lib/format";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/invoices/status";
import { paymentSchema, type PaymentFormValues, type PaymentValues } from "@/lib/validation/invoice";
import { FormField } from "@/components/forms/form-field";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function RecordPaymentDialog({
  invoiceId,
  balanceDue,
  emphasised = true,
}: {
  invoiceId: string;
  balanceDue: string;
  /** False when something else on the page is the main next step. */
  emphasised?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<{ paymentId: string; receiptId: string } | null>(null);
  const [pending, startTransition] = useTransition();
  // One id per opened dialog: a double click or retry can't record the payment twice.
  const [requestId, setRequestId] = useState(newRequestId);

  const defaults = (): PaymentFormValues => ({
    amount: balanceDue,
    method: "",
    paidAt: nowInLagosLocal(),
    reference: "",
    notes: "",
  });
  const form = useForm<PaymentFormValues, unknown, PaymentValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: defaults(),
  });
  const { errors } = form.formState;

  function onOpenChange(next: boolean) {
    if (pending) return;
    setOpen(next);
    if (next) {
      form.reset(defaults());
      setFormError(null);
      setDone(null);
      setRequestId(newRequestId());
    }
  }

  const onSubmit = form.handleSubmit(() => {
    setFormError(null);
    const raw = form.getValues();
    startTransition(async () => {
      try {
        const result = await recordPayment(invoiceId, raw, requestId);
        if (result.ok && result.data) {
          setDone(result.data);
          const { paymentId } = result.data;
          // The receipt link also lives in the toast: a final payment marks the
          // invoice Paid, which removes this dialog along with the Record button.
          toast.success(result.message ?? "Payment recorded.", {
            action: { label: "View receipt", onClick: () => router.push(`/payments/${paymentId}`) },
            duration: 10_000,
          });
        } else if (!result.ok) {
          applyServerErrors(result, form.setError);
          setFormError(result.error);
        }
      } catch {
        // Safe to retry: the same request id returns the same payment.
        setFormError("We couldn't confirm the payment. Check your connection and press Record again.");
      }
    });
  });

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogTrigger asChild>
        <Button variant={emphasised ? "default" : "outline"}>
          <Banknote aria-hidden />
          Record payment
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90svh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{done ? "Payment recorded" : "Record payment"}</AlertDialogTitle>
          <AlertDialogDescription>
            {done
              ? "The payment and its receipt have been saved."
              : `Balance due: ${formatNaira(balanceDue)}. Overpayments aren't accepted.`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {done ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={`/payments/${done.paymentId}`}>View receipt</Link>
            </Button>
            <AlertDialogCancel>Close</AlertDialogCancel>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="grid gap-4">
            {formError && <FormAlert>{formError}</FormAlert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="amount" label="Amount (₦)" error={errors.amount?.message}>
                {(aria) => <Input {...aria} inputMode="decimal" className="tabular-nums" autoFocus {...form.register("amount")} />}
              </FormField>
              <FormField id="method" label="Method" error={errors.method?.message}>
                {(aria) => (
                  <NativeSelect {...aria} {...form.register("method")}>
                    <option value="">Choose…</option>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
                    ))}
                  </NativeSelect>
                )}
              </FormField>
            </div>
            <FormField id="paidAt" label="Date and time paid" description="Lagos time. Can't be in the future." error={errors.paidAt?.message}>
              {(aria) => <Input {...aria} type="datetime-local" max={nowInLagosLocal()} {...form.register("paidAt")} />}
            </FormField>
            <FormField id="reference" label="Bank / POS reference" optional error={errors.reference?.message}>
              {(aria) => <Input {...aria} autoComplete="off" {...form.register("reference")} />}
            </FormField>
            <FormField id="notes" label="Notes" optional error={errors.notes?.message}>
              {(aria) => <Textarea {...aria} rows={2} {...form.register("notes")} />}
            </FormField>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialogCancel type="button" disabled={pending}>Cancel</AlertDialogCancel>
              <SubmitButton pending={pending} pendingText="Recording…">Record payment</SubmitButton>
            </div>
          </form>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

"use client";

import { Undo2 } from "lucide-react";

import { reversePayment } from "@/lib/actions/payments";
import { formatNaira } from "@/lib/format";
import { ConfirmActionDialog } from "@/components/invoices/confirm-dialog";
import { Button } from "@/components/ui/button";

export function ReversePaymentButton({ paymentId, amount, paymentNumber }: { paymentId: string; amount: string; paymentNumber: string }) {
  return (
    <ConfirmActionDialog
      trigger={
        <Button variant="ghost">
          <Undo2 aria-hidden />
          Reverse payment
        </Button>
      }
      title={`Reverse ${paymentNumber}?`}
      description={
        <>
          <p>
            {formatNaira(amount)} will no longer count towards the invoice, and its balance goes back up. The payment and
            its receipt are kept and marked Reversed.
          </p>
          <p>This can&apos;t be undone. To correct an amount, reverse it and record the right payment.</p>
        </>
      }
      confirmLabel="Reverse payment"
      destructive
      reasonLabel="Reason for the reversal"
      action={(reason) => reversePayment(paymentId, reason)}
    />
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { Ban, Copy, FileCheck2, Pencil, Trash2 } from "lucide-react";

import {
  createReplacementDraft,
  discardInvoiceDraft,
  issueInvoice,
  voidInvoice,
} from "@/lib/actions/invoices";
import { newRequestId } from "@/lib/request-id";
import { isZeroAmount } from "@/lib/money";
import { ConfirmActionDialog } from "@/components/invoices/confirm-dialog";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { Button } from "@/components/ui/button";

export function InvoiceActions({
  invoiceId,
  status,
  balanceDue,
  amountPaid,
  hasReplacement,
  compact = false,
  emphasised = true,
}: {
  invoiceId: string;
  status: "draft" | "issued" | "void";
  balanceDue: string | null;
  amountPaid: string;
  hasReplacement: boolean;
  /** Only the everyday next step (issue, record payment); used on the order page. */
  compact?: boolean;
  /** False when something else on the page is the main next step. */
  emphasised?: boolean;
}) {
  const [replacementRequestId] = useState(newRequestId);

  if (status === "draft") {
    return (
      <div className="flex flex-wrap gap-2">
        <ConfirmActionDialog
          trigger={
            <Button variant={emphasised ? "default" : "outline"}>
              <FileCheck2 aria-hidden />
              Issue invoice
            </Button>
          }
          title="Issue this invoice?"
          description={
            <>
              <p>It will get its invoice number and be locked: items, prices and dates can&apos;t be changed after this.</p>
              <p>The business and customer details are saved exactly as they are now.</p>
            </>
          }
          confirmLabel="Issue invoice"
          action={() => issueInvoice(invoiceId)}
        />
        <Button asChild variant="outline">
          <Link href={`/invoices/${invoiceId}/edit`}>
            <Pencil aria-hidden />
            Edit draft
          </Link>
        </Button>
        {!compact && (
          <ConfirmActionDialog
            trigger={
              <Button variant="ghost">
                <Trash2 aria-hidden />
                Discard draft
              </Button>
            }
            title="Discard this draft?"
            description={<p>Drafts aren&apos;t financial records yet, so it will be deleted.</p>}
            confirmLabel="Discard draft"
            destructive
            action={() => discardInvoiceDraft(invoiceId)}
          />
        )}
      </div>
    );
  }

  if (status === "issued" && compact) {
    return balanceDue && !isZeroAmount(balanceDue) ? (
      <RecordPaymentDialog invoiceId={invoiceId} balanceDue={balanceDue} emphasised={emphasised} />
    ) : null;
  }

  if (status === "issued") {
    const paidSomething = !isZeroAmount(amountPaid);
    return (
      <div className="flex flex-wrap gap-2">
        {balanceDue && !isZeroAmount(balanceDue) && <RecordPaymentDialog invoiceId={invoiceId} balanceDue={balanceDue} />}
        <ConfirmActionDialog
          trigger={
            <Button variant="ghost">
              <Ban aria-hidden />
              Void invoice
            </Button>
          }
          title="Void this invoice?"
          description={
            paidSomething ? (
              <p>This invoice has payments. Reverse each payment first (from the payment&apos;s page), then void it.</p>
            ) : (
              <>
                <p>The invoice stays in your records marked as Void and can&apos;t be paid.</p>
                <p>You can then create a corrected replacement.</p>
              </>
            )
          }
          confirmLabel="Void invoice"
          destructive
          reasonLabel="Reason for voiding"
          action={(reason) => voidInvoice(invoiceId, reason)}
        />
      </div>
    );
  }

  return hasReplacement ? null : (
    <ConfirmActionDialog
      trigger={
        <Button variant="outline">
          <Copy aria-hidden />
          Create replacement
        </Button>
      }
      title="Create a replacement invoice?"
      description={<p>A new draft is created with the same customer and items, ready to correct and issue.</p>}
      confirmLabel="Create draft"
      action={() => createReplacementDraft(invoiceId, replacementRequestId)}
    />
  );
}

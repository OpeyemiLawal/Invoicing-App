"use client";

import { useState, useTransition } from "react";
import { FilePlus2, LoaderCircle } from "lucide-react";
import { toast } from "sonner";

import { createInvoiceFromOrder } from "@/lib/actions/invoices";
import { isRedirectError } from "@/lib/forms";
import { newRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";

export function CreateInvoiceFromOrderButton({ orderId }: { orderId: string }) {
  const [pending, startTransition] = useTransition();
  const [requestId] = useState(newRequestId);
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const result = await createInvoiceFromOrder(orderId, requestId);
            if (!result.ok) toast.error(result.error);
          } catch (e) {
            if (isRedirectError(e)) throw e;
            toast.error("Something went wrong. Check your connection and try again.");
          }
        })
      }
    >
      {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <FilePlus2 aria-hidden />}
      Create invoice
    </Button>
  );
}

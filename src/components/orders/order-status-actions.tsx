"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { changeOrderStatus } from "@/lib/actions/orders";
import { ORDER_STATUS_LABELS, ORDER_TRANSITIONS, needsConfirmation } from "@/lib/orders/status";
import type { OrderStatus } from "@/lib/supabase/database.types";
import { Button } from "@/components/ui/button";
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

const ACTION_LABEL: Record<OrderStatus, (from: OrderStatus) => string> = {
  pending: () => "Move back to Pending",
  in_progress: (from) => (from === "pending" ? "Start work" : "Move back to In Progress"),
  completed: () => "Mark completed",
  delivered: () => "Mark delivered",
  cancelled: () => "Cancel order",
};

const CONFIRM_TEXT: Partial<Record<OrderStatus, string>> = {
  delivered: "Delivered is final. The order can't be edited or moved to another status afterwards.",
  cancelled:
    "Cancelling is final. The order and its items are kept in the history, but it can't be reopened or edited. Its draft invoice, if any, is discarded.",
};

export function OrderStatusActions({
  orderId,
  status,
  emphasised = true,
}: {
  orderId: string;
  status: OrderStatus;
  /** False when something else on the page is the main next step. */
  emphasised?: boolean;
}) {
  const [confirm, setConfirm] = useState<OrderStatus | null>(null);
  const [pending, startTransition] = useTransition();
  const next = ORDER_TRANSITIONS[status];
  if (next.length === 0) return null;

  function apply(to: OrderStatus) {
    startTransition(async () => {
      try {
        const result = await changeOrderStatus(orderId, to);
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
      } catch {
        toast.error("Something went wrong. Check your connection and try again.");
      }
    });
  }

  // Forward step first (primary), then step back, then cancel.
  const forward = next.find((s) => s !== "cancelled" && ORDER_FLOW.indexOf(s) > ORDER_FLOW.indexOf(status));
  const others = next.filter((s) => s !== forward);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {forward && (
        <Button
          variant={emphasised ? "default" : "outline"}
          disabled={pending}
          onClick={() => (needsConfirmation(forward) ? setConfirm(forward) : apply(forward))}
        >
          {ACTION_LABEL[forward](status)}
        </Button>
      )}
      {others.map((to) => (
        <Button
          key={to}
          variant="ghost"
          size="sm"
          className={to === "cancelled" ? "text-destructive hover:text-destructive" : undefined}
          disabled={pending}
          onClick={() => (needsConfirmation(to) ? setConfirm(to) : apply(to))}
        >
          {ACTION_LABEL[to](status)}
        </Button>
      ))}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm ? `Mark this order as ${ORDER_STATUS_LABELS[confirm]}?` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>{confirm ? CONFIRM_TEXT[confirm] : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              className={confirm === "cancelled" ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              onClick={() => {
                if (confirm) apply(confirm);
                setConfirm(null);
              }}
            >
              {confirm ? ACTION_LABEL[confirm](status) : ""}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const ORDER_FLOW: OrderStatus[] = ["pending", "in_progress", "completed", "delivered"];

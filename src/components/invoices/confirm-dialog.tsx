"use client";

import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";

import { isRedirectError } from "@/lib/forms";
import type { ActionResult } from "@/lib/actions/result";
import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";

/**
 * Confirmation dialog for consequential actions. With `reasonLabel`, a reason
 * (3-500 characters) is required and passed to the action.
 */
export function ConfirmActionDialog({
  trigger,
  title,
  description,
  confirmLabel,
  destructive,
  reasonLabel,
  action,
}: {
  trigger: React.ReactNode;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  reasonLabel?: string;
  action: (reason: string) => Promise<ActionResult<unknown>>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    setError(null);
    if (reasonLabel && reason.trim().length < 3) {
      setError("Give a short reason (at least 3 characters).");
      return;
    }
    startTransition(async () => {
      try {
        const result = await action(reason.trim());
        if (result.ok) {
          setOpen(false);
          setReason("");
          if (result.message) toast.success(result.message);
        } else {
          setError(result.error);
        }
      } catch (e) {
        if (isRedirectError(e)) throw e;
        setError("Something went wrong. Check your connection and try again.");
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="grid gap-2">{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {reasonLabel && (
          <div className="grid gap-2">
            <Label htmlFor="confirm-reason">{reasonLabel}</Label>
            <Textarea id="confirm-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </div>
        )}
        {error && <FormAlert>{error}</FormAlert>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Go back</AlertDialogCancel>
          <Button variant={destructive ? "destructive" : "default"} onClick={run} disabled={pending}>
            {pending && <LoaderCircle className="animate-spin" aria-hidden />}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

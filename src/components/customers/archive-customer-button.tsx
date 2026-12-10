"use client";

import { useTransition } from "react";
import { Archive, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";

import { setCustomerArchived } from "@/lib/actions/customers";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function ArchiveCustomerButton({
  customerId,
  name,
  archived,
}: {
  customerId: string;
  name: string;
  archived: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      try {
        const result = await setCustomerArchived(customerId, !archived);
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
      } catch {
        toast.error("Something went wrong. Check your connection and try again.");
      }
    });
  }

  if (archived) {
    return (
      <Button variant="outline" onClick={run} disabled={pending}>
        <ArchiveRestore aria-hidden />
        Restore customer
      </Button>
    );
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" disabled={pending}>
          <Archive aria-hidden />
          Archive
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They&apos;ll be hidden from your active customer list, and you won&apos;t be able to
            create new orders or measurements for them. Nothing is deleted: their measurements and
            orders stay intact, and you can restore them at any time from the Archived tab.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={run}>Archive customer</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

import Link from "next/link";
import { SearchX } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Shown inside the app layout when a record doesn't exist. Records that belong
 * to another business look exactly the same (RLS hides them), so nothing is
 * revealed about other owners' data.
 */
export default function AppNotFound() {
  return (
    <div className="flex min-h-[50svh] flex-col items-center justify-center gap-4 px-4 text-center">
      <SearchX className="size-8 text-muted-foreground" aria-hidden />
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Not found</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          This record doesn&apos;t exist, or the link is wrong. Check the address or find it from the list.
        </p>
      </div>
      <Button asChild variant="outline">
        <Link href="/dashboard">Go to dashboard</Link>
      </Button>
    </div>
  );
}

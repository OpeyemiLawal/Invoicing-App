"use client";

import { startTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Error screen shown inside the app layout, so the sidebar and navigation stay
 * usable. Messages are plain-language; technical details stay in the logs.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
  }, [error]);

  const retry = () =>
    startTransition(() => {
      router.refresh(); // re-fetch the server data
      reset(); // then re-render the page
    });

  return (
    <div role="alert" className="flex min-h-[50svh] flex-col items-center justify-center gap-4 px-4 text-center">
      <CircleAlert className="size-8 text-destructive" aria-hidden />
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">This page couldn&apos;t load</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Check your internet connection and try again. Your saved records are not affected.
        </p>
        {error.digest && <p className="text-xs text-muted-foreground">Reference: {error.digest}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={retry}>
          <RotateCw aria-hidden />
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}

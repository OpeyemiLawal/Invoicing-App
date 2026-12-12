import { Suspense } from "react";
import type { Metadata } from "next";

import { SignInForm } from "@/components/auth/sign-in-form";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <div className="grid gap-8">
      <div className="grid gap-2">
        <h1 className="type-display text-5xl">Welcome back</h1>
        <p className="text-muted-foreground">Sign in to the Body Amor workshop.</p>
      </div>
      <Suspense fallback={<FormSkeleton />}>
        <SignInForm />
      </Suspense>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-4" aria-hidden>
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
      <Skeleton className="h-10" />
    </div>
  );
}

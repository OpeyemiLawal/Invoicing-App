import { Suspense } from "react";
import type { Metadata } from "next";

import { requireOwner } from "@/lib/auth/dal";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <div className="grid gap-8">
      <div className="grid gap-2">
        <h1 className="type-display text-5xl">Choose a new password</h1>
        <p className="text-muted-foreground">You&apos;ll stay signed in after saving it.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-40" />}>
        <AuthorizedForm />
      </Suspense>
    </div>
  );
}

/** Only reachable with a session (the reset link signs the user in). */
async function AuthorizedForm() {
  await requireOwner();
  return <ResetPasswordForm />;
}

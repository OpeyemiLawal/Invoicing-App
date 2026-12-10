import { Suspense } from "react";
import type { Metadata } from "next";

import { requireOwner } from "@/lib/auth/dal";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
        <CardDescription>You&apos;ll stay signed in after saving it.</CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<Skeleton className="h-40" />}>
          <AuthorizedForm />
        </Suspense>
      </CardContent>
    </Card>
  );
}

/** Only reachable with a session (the reset link signs the user in). */
async function AuthorizedForm() {
  await requireOwner();
  return <ResetPasswordForm />;
}

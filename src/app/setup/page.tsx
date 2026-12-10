import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { requireOwner } from "@/lib/auth/dal";
import { HOME_ROUTE } from "@/lib/routes";
import { APP_NAME, BrandMark } from "@/components/brand";
import { SetupBusinessForm } from "@/components/settings/setup-business-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Set up your business" };

export default function SetupPage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-4 py-10">
      <div className="mb-8 flex items-center gap-2.5">
        <BrandMark />
        <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Set up your business</CardTitle>
          <CardDescription>One quick step before you start.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-24" />}>
            <SetupGate />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}

async function SetupGate() {
  const owner = await requireOwner();
  if (owner.businessId) redirect(HOME_ROUTE);
  return <SetupBusinessForm />;
}

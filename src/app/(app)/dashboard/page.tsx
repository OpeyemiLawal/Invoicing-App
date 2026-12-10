import Link from "next/link";
import type { Metadata } from "next";
import { Settings } from "lucide-react";

import { getBusinessSettings } from "@/lib/data/business";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const settings = await getBusinessSettings();

  const missing = [
    !settings.logo_path && "logo",
    !settings.phone && "phone number",
    !settings.email && "email",
    !settings.address && "address",
  ].filter(Boolean) as string[];

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Dashboard" description={`Welcome back to ${settings.business_name}.`} />

      {missing.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Finish your business profile</CardTitle>
            <CardDescription>
              These details appear on your invoices and receipts. Still missing:{" "}
              {missing.join(", ")}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/settings">
                <Settings aria-hidden />
                Open settings
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

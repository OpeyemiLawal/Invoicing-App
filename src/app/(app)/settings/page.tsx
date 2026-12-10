import type { Metadata } from "next";

import { getBusinessSettings, getLogoUrl } from "@/lib/data/business";
import { PageHeader } from "@/components/page-header";
import { BusinessSettingsForm } from "@/components/settings/business-settings-form";
import { LogoUploader } from "@/components/settings/logo-uploader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const settings = await getBusinessSettings();
  const logoUrl = await getLogoUrl(settings.logo_path);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Settings"
        description="Your business details. They fill in automatically on new invoices and receipts."
      />

      <Card>
        <CardHeader>
          <CardTitle>Logo</CardTitle>
          <CardDescription>Shown in the app and on your documents.</CardDescription>
        </CardHeader>
        <CardContent>
          <LogoUploader logoUrl={logoUrl} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Business details</CardTitle>
          <CardDescription>
            Changes apply to new documents only. Documents already issued keep their original
            details.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BusinessSettingsForm
            defaultValues={{
              businessName: settings.business_name,
              phone: settings.phone ?? "",
              email: settings.email ?? "",
              address: settings.address ?? "",
              invoiceFooter: settings.invoice_footer ?? "",
              receiptFooter: settings.receipt_footer ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/standard.css";

import { Toaster } from "@/components/ui/sonner";
import { APP_NAME } from "@/components/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Body Amor: customers, measurements, orders, invoices and payments.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#f3f4f7",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG" className="h-full antialiased">
      <body className="min-h-full">
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}

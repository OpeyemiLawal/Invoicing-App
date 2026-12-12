import type { NextConfig } from "next";

import { baseSecurityHeaders, contentSecurityPolicy } from "./src/lib/security-headers";

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    const csp = contentSecurityPolicy({ supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL, isDev });
    return [
      { source: "/:path*", headers: baseSecurityHeaders({ isDev }) },
      // HTML pages get the CSP. PDF documents are excluded: a strict CSP on a
      // PDF response can stop the browser's built-in PDF viewer from opening it.
      {
        source: "/((?!(?:invoices|receipts)/[^/]+/pdf$).*)",
        headers: [{ key: "Content-Security-Policy", value: csp }],
      },
    ];
  },
  // PDF generation runs on the server with Node APIs (fonts from disk, sharp for logos).
  serverExternalPackages: ["@react-pdf/renderer", "sharp"],
  // Make sure the PDF fonts (with the ₦ glyph) are deployed with the PDF routes.
  outputFileTracingIncludes: {
    "/invoices/*/pdf": ["./src/assets/fonts/**/*"],
    "/receipts/*/pdf": ["./src/assets/fonts/**/*"],
  },
  experimental: {
    serverActions: {
      // Logo uploads are up to 2 MB; allow some headroom for form encoding.
      bodySizeLimit: "3mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

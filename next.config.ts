import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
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

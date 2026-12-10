import type { NextRequest } from "next/server";

import { pdfResponse, renderInvoicePdf } from "@/lib/pdf/render";

/** Invoice PDF (inline for viewing/printing, ?download=1 to save). Session + RLS protected. */
export async function GET(request: NextRequest, ctx: RouteContext<"/invoices/[id]/pdf">) {
  const { id } = await ctx.params;
  const { buffer, filename } = await renderInvoicePdf(id);
  return pdfResponse(buffer, filename, request.nextUrl.searchParams.get("download") === "1");
}

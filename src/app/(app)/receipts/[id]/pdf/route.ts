import type { NextRequest } from "next/server";

import { pdfResponse, renderReceiptPdf } from "@/lib/pdf/render";

/** Receipt PDF (inline for viewing/printing, ?download=1 to save). Session + RLS protected. */
export async function GET(request: NextRequest, ctx: RouteContext<"/receipts/[id]/pdf">) {
  const { id } = await ctx.params;
  const { buffer, filename } = await renderReceiptPdf(id);
  return pdfResponse(buffer, filename, request.nextUrl.searchParams.get("download") === "1");
}

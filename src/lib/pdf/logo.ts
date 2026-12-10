import "server-only";
import sharp from "sharp";

import { createClient } from "@/lib/supabase/server";
import { BUSINESS_ASSETS_BUCKET } from "@/lib/data/business";

/**
 * Loads the exact logo file a document was issued with (its snapshot path) and
 * returns it as a PNG/JPEG data URI for the PDF. WebP is converted to PNG
 * (the PDF library only supports PNG and JPEG). Returns null if there is no
 * logo or it can't be loaded, so the document still renders.
 */
export async function loadLogoDataUri(logoPath: string | null | undefined): Promise<string | null> {
  if (!logoPath) return null;
  try {
    const supabase = await createClient(); // the user's session: storage RLS applies
    const { data, error } = await supabase.storage.from(BUSINESS_ASSETS_BUCKET).download(logoPath);
    if (error || !data) return null;
    const input = Buffer.from(await data.arrayBuffer());
    const png = await sharp(input)
      .resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

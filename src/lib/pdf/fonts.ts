import "server-only";
import path from "node:path";
import { Font } from "@react-pdf/renderer";

/**
 * Noto Sans (SIL Open Font License, see src/assets/fonts/OFL-NotoSans.txt),
 * merged from the latin + latin-ext subsets so it contains the naira sign (₦).
 * The app's UI font (Geist) has no ₦ glyph, so PDFs use this font instead.
 */
export const PDF_FONT = "NotoSans";

let registered = false;

export function registerPdfFonts() {
  if (registered) return;
  const dir = path.join(process.cwd(), "src", "assets", "fonts");
  Font.register({
    family: PDF_FONT,
    fonts: [
      { src: path.join(dir, "NotoSans-Regular.ttf"), fontWeight: 400 },
      { src: path.join(dir, "NotoSans-Bold.ttf"), fontWeight: 700 },
    ],
  });
  // Don't split words with hyphens in names and descriptions.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

import "server-only";
import path from "node:path";
import { Font } from "@react-pdf/renderer";

/**
 * Bricolage Grotesque, the app's typeface (SIL Open Font License, see
 * src/assets/fonts/OFL-BricolageGrotesque.txt). react-pdf needs static fonts,
 * so three fixed cuts were made from the variable font, each merged from the
 * latin + latin-ext subsets so it contains the naira sign (₦):
 *   - Regular:  weight 400, text optical size
 *   - SemiBold: weight 620, text optical size
 *   - Display:  weight 720, display optical size, 78% width (titles, big amounts)
 */
export const PDF_FONT = "Bricolage";
export const PDF_DISPLAY_FONT = "BricolageDisplay";

let registered = false;

export function registerPdfFonts() {
  if (registered) return;
  const dir = path.join(process.cwd(), "src", "assets", "fonts");
  Font.register({
    family: PDF_FONT,
    fonts: [
      { src: path.join(dir, "BricolageGrotesque-Regular.ttf"), fontWeight: 400 },
      { src: path.join(dir, "BricolageGrotesque-SemiBold.ttf"), fontWeight: 700 },
    ],
  });
  Font.register({
    family: PDF_DISPLAY_FONT,
    fonts: [{ src: path.join(dir, "BricolageGrotesque-Display.ttf"), fontWeight: 700 }],
  });
  // Don't split words with hyphens in names and descriptions.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

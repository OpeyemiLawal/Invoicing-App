export const LOGO_MAX_BYTES = 2 * 1024 * 1024; // 2 MB, also enforced by the storage bucket

export const LOGO_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;

export type LogoMimeType = keyof typeof LOGO_TYPES;

export const LOGO_ACCEPT = Object.keys(LOGO_TYPES).join(",");

/**
 * Detects the real image type from the file's first bytes, so a renamed file
 * (e.g. an .html saved as .png) is rejected. SVG is intentionally not allowed.
 */
export function detectImageType(bytes: Uint8Array): LogoMimeType | null {
  const startsWith = (sig: number[], offset = 0) =>
    sig.every((b, i) => bytes[offset + i] === b);

  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  // "RIFF" .... "WEBP"
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}

export type LogoCheck =
  | { ok: true; mimeType: LogoMimeType; extension: string }
  | { ok: false; error: string };

export function checkLogo(file: { size: number; bytes: Uint8Array }): LogoCheck {
  if (file.size === 0) return { ok: false, error: "The selected file is empty." };
  if (file.size > LOGO_MAX_BYTES) {
    return { ok: false, error: "The logo must be 2 MB or smaller." };
  }
  const mimeType = detectImageType(file.bytes);
  if (!mimeType) {
    return { ok: false, error: "Upload a PNG, JPEG or WebP image." };
  }
  return { ok: true, mimeType, extension: LOGO_TYPES[mimeType] };
}

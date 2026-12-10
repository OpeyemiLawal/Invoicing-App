import { describe, expect, it } from "vitest";

import { LOGO_MAX_BYTES, checkLogo, detectImageType } from "@/lib/validation/logo";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");

describe("detectImageType", () => {
  it("recognises PNG, JPEG and WebP from their bytes", () => {
    expect(detectImageType(png)).toBe("image/png");
    expect(detectImageType(jpeg)).toBe("image/jpeg");
    expect(detectImageType(webp)).toBe("image/webp");
  });

  it("rejects SVG and HTML even if renamed", () => {
    expect(detectImageType(svg)).toBeNull();
    expect(detectImageType(html)).toBeNull();
  });
});

describe("checkLogo", () => {
  it("accepts a valid PNG", () => {
    expect(checkLogo({ size: png.length, bytes: png })).toEqual({
      ok: true,
      mimeType: "image/png",
      extension: "png",
    });
  });

  it("rejects empty files", () => {
    expect(checkLogo({ size: 0, bytes: new Uint8Array() }).ok).toBe(false);
  });

  it("rejects files over 2 MB", () => {
    const result = checkLogo({ size: LOGO_MAX_BYTES + 1, bytes: png });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("2 MB") });
  });

  it("rejects non-images", () => {
    expect(checkLogo({ size: html.length, bytes: html }).ok).toBe(false);
  });
});

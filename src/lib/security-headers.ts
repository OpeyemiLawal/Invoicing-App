/**
 * HTTP security headers, applied in next.config.ts.
 *
 * Content Security Policy notes:
 * - Cache Components / partial prerendering serve a static shell, which can't
 *   carry a per-request nonce, so Next.js' own inline scripts need
 *   'unsafe-inline' (the documented "without nonces" setup). Everything else is
 *   locked down: no third-party scripts, no plugins, no framing by other sites,
 *   forms may only post to this app.
 * - The browser never talks to Supabase directly (all data goes through the
 *   server), but logos are shown from short-lived signed Supabase Storage URLs,
 *   so the Supabase origin is allowed for images only.
 */

export type HeaderEntry = { key: string; value: string };

/** The Supabase project origin from its URL, or null if it isn't a valid http(s) URL. */
export function supabaseOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy({
  supabaseUrl,
  isDev,
}: {
  supabaseUrl: string | undefined;
  isDev: boolean;
}): string {
  // Fall back to any Supabase project if the URL isn't known at build time.
  const storage = supabaseOrigin(supabaseUrl) ?? "https://*.supabase.co";
  const directives: string[] = [
    "default-src 'self'",
    // 'unsafe-eval' only in development (React dev tooling needs it)
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${storage}`,
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/** Headers for every response (pages, PDFs and route handlers). */
export function baseSecurityHeaders({ isDev }: { isDev: boolean }): HeaderEntry[] {
  const headers: HeaderEntry[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  // HTTPS only. Browsers ignore HSTS over plain http, but keep local dev clean.
  if (!isDev) {
    headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  }
  return headers;
}

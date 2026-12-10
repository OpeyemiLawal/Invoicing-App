/** Routes reachable without signing in. Everything else requires a session. */
export const PUBLIC_ROUTES = ["/sign-in", "/forgot-password", "/auth/confirm"] as const;

/** Routes a signed-in user should be sent away from (back into the app). */
export const SIGNED_OUT_ONLY_ROUTES = ["/sign-in", "/forgot-password"] as const;

export const HOME_ROUTE = "/dashboard";
export const SIGN_IN_ROUTE = "/sign-in";

function matches(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function isPublicRoute(pathname: string) {
  return PUBLIC_ROUTES.some((route) => matches(pathname, route));
}

export function isSignedOutOnlyRoute(pathname: string) {
  return SIGNED_OUT_ONLY_ROUTES.some((route) => matches(pathname, route));
}

/**
 * Only allow same-site relative redirects ("/settings"), never "//evil.com"
 * or absolute URLs. Prevents open-redirect attacks via ?next=.
 */
export function safeRedirectPath(next: string | null | undefined, fallback = HOME_ROUTE) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}

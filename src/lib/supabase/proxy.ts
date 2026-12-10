import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

import { getEnv } from "@/lib/env";
import {
  HOME_ROUTE,
  SIGN_IN_ROUTE,
  isPublicRoute,
  isSignedOutOnlyRoute,
} from "@/lib/routes";

/**
 * Runs before every matched request:
 * 1. Refreshes the Supabase session and writes updated auth cookies.
 * 2. Redirects signed-out visitors away from protected routes.
 * 3. Redirects signed-in users away from the sign-in pages.
 *
 * This is a first line of defence only. Pages and Server Actions re-check the
 * session (src/lib/auth/dal.ts), and RLS protects the data itself.
 */
export async function updateSession(request: NextRequest) {
  const env = getEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          // Cache headers stop CDNs from caching responses that carry auth cookies.
          Object.entries(headers ?? {}).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims():
  // getClaims() validates the JWT and triggers the token refresh.
  const { data } = await supabase.auth.getClaims();
  const isSignedIn = Boolean(data?.claims?.sub);
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string, keepNext = false) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    if (keepNext && pathname !== "/") url.searchParams.set("next", `${pathname}${search}`);
    const redirect = NextResponse.redirect(url);
    // Carry refreshed auth cookies across the redirect.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  if (!isSignedIn && !isPublicRoute(pathname)) {
    return redirectTo(SIGN_IN_ROUTE, true);
  }

  if (isSignedIn && (pathname === "/" || isSignedOutOnlyRoute(pathname))) {
    return redirectTo(HOME_ROUTE);
  }

  return response;
}

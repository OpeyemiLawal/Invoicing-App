import { describe, expect, it } from "vitest";

import { isPublicRoute, isSignedOutOnlyRoute, safeRedirectPath } from "@/lib/routes";

describe("route protection", () => {
  it.each(["/sign-in", "/forgot-password", "/auth/confirm"])("%s is public", (path) => {
    expect(isPublicRoute(path)).toBe(true);
  });

  it.each(["/", "/dashboard", "/settings", "/setup", "/reset-password", "/sign-in-evil", "/api/x"])(
    "%s requires sign-in",
    (path) => {
      expect(isPublicRoute(path)).toBe(false);
    },
  );

  it("sends signed-in users away from sign-in pages only", () => {
    expect(isSignedOutOnlyRoute("/sign-in")).toBe(true);
    expect(isSignedOutOnlyRoute("/auth/confirm")).toBe(false);
  });
});

describe("safeRedirectPath (open-redirect protection)", () => {
  it("keeps same-site paths", () => {
    expect(safeRedirectPath("/settings?tab=logo")).toBe("/settings?tab=logo");
  });

  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "evil.com", "", null, undefined])(
    "rejects %s",
    (next) => {
      expect(safeRedirectPath(next)).toBe("/dashboard");
    },
  );
});

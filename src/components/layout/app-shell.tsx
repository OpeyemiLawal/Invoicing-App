import { Suspense } from "react";
import { cache } from "react";

import { getBusinessSettings, getLogoUrl } from "@/lib/data/business";
import { requireBusiness } from "@/lib/auth/dal";
import { BusinessBadge } from "@/components/layout/business-badge";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NavLinks } from "@/components/layout/nav-links";
import { UserMenu } from "@/components/layout/user-menu";
import { Skeleton } from "@/components/ui/skeleton";

/** Session + business details for the shell, loaded once per request. */
const getShellData = cache(async () => {
  const owner = await requireBusiness(); // redirects to sign-in or setup
  const settings = await getBusinessSettings();
  const logoUrl = await getLogoUrl(settings.logo_path);
  return { owner, settings, logoUrl };
});

async function ShellBadge() {
  const { settings, logoUrl } = await getShellData();
  return <BusinessBadge name={settings.business_name} logoUrl={logoUrl} />;
}

async function ShellUserMenu() {
  const { owner } = await getShellData();
  return <UserMenu email={owner.email} fullName={owner.fullName} />;
}

function BadgeFallback() {
  return <Skeleton className="h-8 w-40" />;
}

function UserMenuFallback() {
  return <Skeleton className="h-9" />;
}

/**
 * Responsive application shell: fixed sidebar on desktop, slide-out menu on
 * mobile/tablet. The frame and navigation render immediately; the business
 * name/logo and user menu stream in. Pages render inside <main> under the
 * (app) loading boundary, so navigating between pages is instant.
 *
 * Access control does not depend on this shell: src/proxy.ts sends signed-out
 * visitors to sign-in, every page loads its data through the data layer
 * (requireBusiness), and RLS protects every table.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const badge = (
    <Suspense fallback={<BadgeFallback />}>
      <ShellBadge />
    </Suspense>
  );
  const userMenu = (
    <Suspense fallback={<UserMenuFallback />}>
      <ShellUserMenu />
    </Suspense>
  );

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[16rem_1fr]">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-card px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <aside className="hidden border-r bg-sidebar lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:gap-6 lg:p-4">
        <div className="px-1 pt-1">{badge}</div>
        <Suspense fallback={<NavFallback />}>
          <NavLinks />
        </Suspense>
        <div className="mt-auto border-t pt-3">{userMenu}</div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur lg:hidden">
          <Suspense fallback={<Skeleton className="size-9" />}>
            <MobileNav header={badge} footer={userMenu} />
          </Suspense>
          {badge}
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function NavFallback() {
  return (
    <div className="grid gap-1" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-9" />
      ))}
    </div>
  );
}

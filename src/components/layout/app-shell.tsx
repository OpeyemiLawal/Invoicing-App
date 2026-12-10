import { getBusinessSettings, getLogoUrl } from "@/lib/data/business";
import { requireBusiness } from "@/lib/auth/dal";
import { BusinessBadge } from "@/components/layout/business-badge";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NavLinks } from "@/components/layout/nav-links";
import { UserMenu } from "@/components/layout/user-menu";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Responsive application shell: fixed sidebar on desktop, slide-out menu on
 * mobile/tablet. Verifies the session and business before rendering anything.
 */
export async function AppShell({ children }: { children: React.ReactNode }) {
  const owner = await requireBusiness();
  const settings = await getBusinessSettings();
  const logoUrl = await getLogoUrl(settings.logo_path);

  const badge = <BusinessBadge name={settings.business_name} logoUrl={logoUrl} />;
  const userMenu = <UserMenu email={owner.email} fullName={owner.fullName} />;

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="hidden border-r bg-sidebar lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:gap-6 lg:p-4">
        <div className="px-1 pt-1">{badge}</div>
        <NavLinks />
        <div className="mt-auto border-t pt-3">{userMenu}</div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur lg:hidden">
          <MobileNav header={badge} footer={userMenu} />
          {badge}
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

export function AppShellSkeleton() {
  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[16rem_1fr]" aria-busy="true">
      <aside className="hidden border-r bg-sidebar p-4 lg:flex lg:flex-col lg:gap-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid gap-2">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      </aside>
      <div>
        <div className="flex h-14 items-center border-b px-3 lg:hidden">
          <Skeleton className="h-8 w-40" />
        </div>
        <div className="mx-auto grid max-w-5xl gap-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-40" />
        </div>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

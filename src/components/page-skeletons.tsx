import { Skeleton } from "@/components/ui/skeleton";

/**
 * Loading placeholders shaped like the page that is coming, so the layout
 * doesn't jump when content arrives. Deterministic (no dates or randomness).
 */
function Frame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="grid grid-cols-1 gap-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

function Header({ action = true }: { action?: boolean }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between" aria-hidden>
      <div className="space-y-2">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      {action && <Skeleton className="h-9 w-32" />}
    </div>
  );
}

export function ListPageSkeleton({ label = "Loading list…" }: { label?: string }) {
  return (
    <Frame label={label}>
      <Header />
      <Skeleton className="h-9 w-full" aria-hidden />
      <div className="overflow-hidden rounded-xl border bg-card" aria-hidden>
        <Skeleton className="h-10 rounded-none" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-t px-4 py-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="hidden h-4 w-20 sm:block" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function DetailPageSkeleton({ label = "Loading details…" }: { label?: string }) {
  return (
    <Frame label={label}>
      <Header />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3" aria-hidden>
        <Skeleton className="h-64 lg:col-span-2" />
        <Skeleton className="h-64" />
      </div>
      <Skeleton className="h-40" aria-hidden />
    </Frame>
  );
}

export function FormPageSkeleton({ label = "Loading form…" }: { label?: string }) {
  return (
    <Frame label={label}>
      <Header action={false} />
      <div className="grid max-w-3xl gap-5 rounded-xl border bg-card p-6" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="grid gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-9" />
          </div>
        ))}
        <Skeleton className="h-9 w-32" />
      </div>
    </Frame>
  );
}

export function DashboardSkeleton() {
  return (
    <Frame label="Loading dashboard…">
      <Header action={false} />
      <div className="grid grid-cols-2 gap-2 sm:flex" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-9 sm:w-36" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-hidden>
        <div className="grid gap-6">
          <Skeleton className="h-56" />
          <Skeleton className="h-64" />
        </div>
        <Skeleton className="h-[30rem]" />
      </div>
    </Frame>
  );
}

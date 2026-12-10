import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="grid grid-cols-1 gap-6" aria-busy="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-48" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { PAGE_SIZE } from "@/lib/data/pagination";
import { Button } from "@/components/ui/button";

/** Previous / next links that keep the current filters. */
export function Pagination({
  basePath,
  params,
  page,
  total,
}: {
  basePath: string;
  params: Record<string, string>;
  page: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages <= 1) return null;

  const href = (p: number) => {
    const search = new URLSearchParams({ ...params, page: String(p) });
    for (const [k, v] of [...search.entries()]) if (!v) search.delete(k);
    return `${basePath}?${search.toString()}`;
  };

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-2 pt-2">
      <p className="text-sm text-muted-foreground">
        Page {page} of {pages}
      </p>
      <div className="flex gap-2">
        <Button asChild variant="outline" size="sm" aria-disabled={page <= 1} className={page <= 1 ? "pointer-events-none opacity-50" : undefined}>
          <Link href={href(Math.max(1, page - 1))} tabIndex={page <= 1 ? -1 : undefined}>
            <ChevronLeft aria-hidden />
            Previous
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm" aria-disabled={page >= pages} className={page >= pages ? "pointer-events-none opacity-50" : undefined}>
          <Link href={href(Math.min(pages, page + 1))} tabIndex={page >= pages ? -1 : undefined}>
            Next
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      </div>
    </nav>
  );
}

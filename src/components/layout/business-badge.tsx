/* eslint-disable @next/next/no-img-element -- signed, short-lived Supabase URL */
import { BrandMark } from "@/components/brand";

export function BusinessBadge({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt=""
          className="size-8 shrink-0 rounded-md border bg-card object-contain"
        />
      ) : (
        <BrandMark className="shrink-0" />
      )}
      <span className="truncate text-[15px] font-semibold tracking-tight">{name}</span>
    </div>
  );
}

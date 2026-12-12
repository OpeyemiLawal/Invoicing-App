import { cn } from "@/lib/utils";

/** The brand this app is made for. */
export const APP_NAME = "Body Amor";

/** "BA" monogram on indigo, with a strip of tape along the bottom edge. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex size-8 items-center justify-center overflow-hidden rounded-lg bg-primary pb-0.5 text-primary-foreground",
        className,
      )}
      aria-hidden
    >
      <span className="type-display text-[15px] leading-none tracking-tight">BA</span>
      <span className="absolute inset-x-0 bottom-0 h-1 bg-tape" />
    </span>
  );
}

import { cn } from "@/lib/utils";

/**
 * The tape measure: how much of an amount has been collected.
 * The yellow tape is pulled out as far as the money that has come in; the
 * rest of the length is the pale, still-coiled part. Pure CSS, no images.
 *
 * Accessibility: exposed as a meter with a plain-language label.
 */
export function TapeMeasure({
  percent,
  label,
  size = "md",
  animate = false,
  className,
}: {
  /** 0–100, already rounded */
  percent: number;
  /** e.g. "₦40,000 of ₦100,000 collected" */
  label: string;
  size?: "sm" | "md" | "lg";
  /** unroll once on first paint (respects reduced motion) */
  animate?: boolean;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const height = size === "lg" ? "h-10" : size === "md" ? "h-7" : "h-4";
  const showNumbers = size !== "sm";

  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className={cn("relative w-full select-none", height, className)}
    >
      {/* still-coiled remainder */}
      <div className="absolute inset-0 rounded-[3px] bg-[#e7e9f3]" />
      {/* pulled-out tape */}
      <div
        className={cn("absolute inset-y-0 left-0 overflow-hidden rounded-[3px] bg-tape", animate && "tape-unroll")}
        style={{ width: `${pct}%` }}
      >
        {/* metal end tab */}
        {pct > 0 && <div className="absolute inset-y-0 left-0 w-1.5 bg-[#16173a]/85" />}
      </div>
      {/* graduations: every 2%, longer every 10%, with numbers on 10s */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[35%] opacity-70"
        style={{
          backgroundImage: "linear-gradient(to right, #16173a 1px, transparent 1px)",
          backgroundSize: "2% 100%",
          backgroundPosition: "-0.5px 0",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] opacity-80"
        style={{
          backgroundImage: "linear-gradient(to right, #16173a 1.25px, transparent 1.25px)",
          backgroundSize: "10% 100%",
          backgroundPosition: "-0.5px 0",
        }}
      />
      {showNumbers && (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) => (
            <span
              key={n}
              className={cn(
                "absolute top-0.5 -translate-x-[calc(100%+3px)] font-medium tabular-nums leading-none",
                size === "lg" ? "text-[11px]" : "text-[9px]",
                n <= pct ? "text-tape-ink" : "text-[#8a8eab]",
              )}
              style={{ left: `${n}%` }}
            >
              {n}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** A decorative length of tape with centimetre numbers (sign-in screens). */
export function TapeStrip({ className, count = 24 }: { className?: string; count?: number }) {
  return (
    <div aria-hidden className={cn("relative overflow-hidden bg-tape", className)}>
      <div
        className="absolute inset-x-0 bottom-0 h-[38%]"
        style={{ backgroundImage: "linear-gradient(to right, #16173a 1px, transparent 1px)", backgroundSize: "12px 100%" }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-[64%]"
        style={{ backgroundImage: "linear-gradient(to right, #16173a 1.5px, transparent 1.5px)", backgroundSize: "60px 100%" }}
      />
      <div className="absolute inset-0 flex">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className="w-[60px] shrink-0 pt-0.5 pl-1.5 text-[11px] font-semibold tabular-nums text-tape-ink">
            {i + 1}
          </span>
        ))}
      </div>
    </div>
  );
}

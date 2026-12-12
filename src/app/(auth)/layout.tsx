import { APP_NAME, BrandMark } from "@/components/brand";
import { TapeStrip } from "@/components/tape-measure";

/**
 * Sign-in, forgot and reset password. On large screens the left half is an
 * indigo cloth panel with the name set large and a tape measure laid across it.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1.1fr_1fr]">
      <aside
        aria-hidden
        className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-12"
      >
        <BrandMark className="bg-white/10" />
        <div className="relative z-10 grid gap-6">
          <p className="type-display text-[clamp(4rem,8vw,7.5rem)] leading-[0.85]">
            Body
            <br />
            Amor
          </p>
          <p className="max-w-sm text-lg text-white/70">
            Every client, every measurement, every naira, in one place.
          </p>
        </div>
        {/* A tape measure laid across the cloth */}
        <TapeStrip className="absolute -right-24 bottom-28 left-12 h-12 -rotate-6 rounded-sm shadow-[0_18px_40px_-12px_rgb(0_0_0/0.5)]" />
        <p className="relative z-10 text-sm text-white/50">Body Amor workshop, Lagos.</p>
      </aside>

      <main className="relative flex flex-col items-center justify-center px-5 py-16">
        <TapeStrip className="absolute inset-x-0 top-0 h-7 lg:hidden" count={12} />
        <div className="mb-10 flex items-center gap-2.5 lg:hidden">
          <BrandMark />
          <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
        </div>
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}

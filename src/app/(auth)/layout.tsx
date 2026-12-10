import { APP_NAME, BrandMark } from "@/components/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-4 py-10">
      <div className="mb-8 flex items-center gap-2.5">
        <BrandMark />
        <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
      </div>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}

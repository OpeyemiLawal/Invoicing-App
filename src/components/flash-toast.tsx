"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

/**
 * Shows a success toast after a redirect (e.g. ?created=1), then removes the
 * flag from the URL so a refresh doesn't show it again.
 */
export function FlashToast({ messages }: { messages: Record<string, string> }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const hits = Object.keys(messages).filter((key) => searchParams.get(key) === "1");
    if (!hits.length) return;
    hits.forEach((key) => toast.success(messages[key]));
    const next = new URLSearchParams(searchParams.toString());
    hits.forEach((key) => next.delete(key));
    const query = next.toString();
    router.replace(`${pathname}${query ? `?${query}` : ""}${window.location.hash}`, { scroll: false });
  }, [messages, pathname, router, searchParams]);

  return null;
}

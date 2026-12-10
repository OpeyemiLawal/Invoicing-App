import { daysBetween, formatDateOnly } from "@/lib/dates";
import { isOpenOrder } from "@/lib/orders/status";
import type { OrderStatus } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

/** Delivery date with a plain-language hint (overdue, today, in 3 days). */
export function DeliveryDate({
  date,
  status,
  today,
  className,
}: {
  date: string | null;
  status: OrderStatus;
  today: string;
  className?: string;
}) {
  if (!date) return <span className={cn("text-muted-foreground", className)}>Not set</span>;
  const days = daysBetween(today, date);
  const open = isOpenOrder(status);
  let hint: string | null = null;
  let tone = "text-muted-foreground";
  if (open) {
    if (days < 0) {
      hint = `${-days} day${days === -1 ? "" : "s"} overdue`;
      tone = "text-destructive font-medium";
    } else if (days === 0) {
      hint = "Due today";
      tone = "text-amber-700 font-medium";
    } else if (days <= 7) {
      hint = `In ${days} day${days === 1 ? "" : "s"}`;
      tone = "text-amber-700";
    }
  }
  return (
    <span className={cn("inline-flex flex-col", className)}>
      <span>{formatDateOnly(date)}</span>
      {hint && <span className={cn("text-xs", tone)}>{hint}</span>}
    </span>
  );
}

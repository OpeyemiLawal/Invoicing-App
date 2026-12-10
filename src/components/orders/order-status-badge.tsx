import { Badge } from "@/components/ui/badge";
import { ORDER_STATUS_LABELS } from "@/lib/orders/status";
import type { OrderStatus } from "@/lib/supabase/database.types";

const VARIANT: Record<OrderStatus, React.ComponentProps<typeof Badge>["variant"]> = {
  pending: "muted",
  in_progress: "info",
  completed: "brand",
  delivered: "success",
  cancelled: "destructive",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={VARIANT[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

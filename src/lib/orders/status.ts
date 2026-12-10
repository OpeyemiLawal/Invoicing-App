import type { OrderStatus } from "@/lib/supabase/database.types";

export const ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "in_progress",
  "completed",
  "delivered",
  "cancelled",
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/**
 * Allowed moves. Mirrors public.is_valid_order_transition() in the database,
 * which is the real guard; this copy only decides which buttons to show.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["in_progress", "cancelled"],
  in_progress: ["completed", "pending", "cancelled"],
  completed: ["delivered", "in_progress", "cancelled"],
  delivered: [],
  cancelled: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus) {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function isOpenOrder(status: OrderStatus) {
  return status !== "delivered" && status !== "cancelled";
}

/** Moves that need a confirmation dialog because they are final or consequential. */
export function needsConfirmation(to: OrderStatus) {
  return to === "delivered" || to === "cancelled";
}

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as string[]).includes(value);
}

import { Badge } from "@/components/ui/badge";
import { PAYMENT_STATUS_LABELS } from "@/lib/invoices/status";
import type { PaymentStatus } from "@/lib/supabase/database.types";

const VARIANT: Record<PaymentStatus, React.ComponentProps<typeof Badge>["variant"]> = {
  draft: "muted",
  void: "destructive",
  unpaid: "warning",
  partially_paid: "info",
  paid: "success",
  overdue: "destructive",
};

export function InvoiceStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge variant={VARIANT[status]}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}

export function ReversedBadge() {
  return <Badge variant="destructive">Reversed</Badge>;
}

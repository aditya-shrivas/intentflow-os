import { Badge } from "@/components/ui/badge";

const SUCCESS_STATUSES = new Set([
  "FULFILLED",
  "SUCCEEDED",
  "HEALTHY",
  "APPROVED",
  "SUBMITTED",
  "RECEIVED",
  "RESOLVED",
  "COMPLETED",
  "VERIFIED",
]);

const WARNING_STATUSES = new Set([
  "PROCESSING",
  "PENDING_PAYMENT",
  "PENDING PAYMENT",
  "LOW_STOCK",
  "LOW STOCK",
  "PENDING_APPROVAL",
  "PENDING APPROVAL",
  "AWAITING_APPROVAL",
  "AWAITING APPROVAL",
  "PENDING",
  "IN_PROGRESS",
  "IN PROGRESS",
  "MEDIUM",
  "HIGH",
  "RECOVERED",
  "INTERRUPTED",
  "AT_RISK",
  "AT RISK",
]);

const ERROR_STATUSES = new Set([
  "FAILED",
  "CRITICAL",
  "BLOCKED",
  "REJECTED",
  "CANCELLED",
]);

function formatStatusLabel(status: string): string {
  return status
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const variant = SUCCESS_STATUSES.has(normalized)
    ? "success"
    : ERROR_STATUSES.has(normalized)
    ? "error"
    : WARNING_STATUSES.has(normalized)
    ? "warning"
    : "secondary";

  return (
    <Badge variant={variant} className="whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {formatStatusLabel(status)}
    </Badge>
  );
}

import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string;
  delta?: string;
  trend?: "up" | "down" | "neutral";
  tone?: "default" | "success" | "warning" | "error";
  subtext?: string;
  icon: LucideIcon;
}

export function MetricCard({
  label,
  value,
  delta,
  trend = "neutral",
  tone = "default",
  subtext,
  icon: Icon,
}: MetricCardProps) {
  const toneBorder =
    tone === "error"
      ? "border-red-500/25"
      : tone === "warning"
      ? "border-amber-500/25"
      : tone === "success"
      ? "border-emerald-500/25"
      : "";

  return (
    <Card className={cn("p-4 transition-colors hover:border-indigo-500/40", toneBorder)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {label}
        </span>
        <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
          {value}
        </span>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums",
              trend === "up" && "text-emerald-500",
              trend === "down" && "text-red-500",
              trend === "neutral" && "text-[var(--text-secondary)]"
            )}
          >
            {trend === "up" && <ArrowUpRight className="h-3 w-3" />}
            {trend === "down" && <ArrowDownRight className="h-3 w-3" />}
            {delta}
          </span>
        )}
      </div>
      {subtext && (
        <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{subtext}</p>
      )}
    </Card>
  );
}

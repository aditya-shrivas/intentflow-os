import { Badge } from "@/components/ui/badge";

interface PageHeaderProps {
  title: string;
  description: string;
  phaseBadge?: string;
  actions?: React.ReactNode;
}

export function PageHeader({
  title,
  description,
  phaseBadge = "IntentFlow OS · Live Workspace",
  actions,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            {title}
          </h1>
          <Badge variant="secondary" className="text-[10px] font-mono">
            {phaseBadge}
          </Badge>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

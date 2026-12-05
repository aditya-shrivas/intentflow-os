"use client";

import { useRouter } from "next/navigation";
import { Play, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/state-blocks";
import { Button } from "@/components/ui/button";
import { useApiQuery } from "@/hooks/use-api-query";
import { formatDateTime } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";

interface WorkflowHistoryRow {
  id: string;
  code: string;
  title: string;
  status: string;
  originalSteps: number;
  optimizedSteps: number;
  durationMs: number;
  verified: boolean;
  createdAt: string;
}

export default function IntentHistoryPage() {
  const router = useRouter();
  const setActiveWorkflowId = useAppStore((s) => s.setActiveWorkflowId);

  const { data, loading, error, refetch } = useApiQuery<{
    workflows: WorkflowHistoryRow[];
    dataSource: string;
  }>("/api/workflows?limit=30");

  const workflows = data?.workflows ?? [];

  const openInStudio = (id: string, tab?: "replay" | "explainability") => {
    setActiveWorkflowId(id);
    const suffix = tab ? `&tab=${tab}` : "";
    router.push(`/workflow-studio?workflowId=${encodeURIComponent(id)}${suffix}`);
  };

  const columns: ColumnDef<WorkflowHistoryRow>[] = [
    {
      key: "code",
      header: "Workflow",
      render: (r) => (
        <span className="font-mono font-medium text-[var(--accent-primary)]">
          {r.code}
        </span>
      ),
    },
    {
      key: "title",
      header: "Objective & Title",
      render: (r) => (
        <div className="max-w-md">
          <div className="font-medium truncate">{r.title}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {formatDateTime(r.createdAt)}
          </div>
        </div>
      ),
    },
    {
      key: "optimizedSteps",
      header: "Optimization",
      render: (r) => (
        <span className="font-mono text-[11px]">
          {r.originalSteps} → {r.optimizedSteps} steps
        </span>
      ),
    },
    {
      key: "durationMs",
      header: "Measured",
      align: "right",
      render: (r) => <span className="font-mono">{r.durationMs}ms</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "action",
      header: "Continuation",
      align: "right",
      render: (r) =>
        r.status === "PARTIALLY_COMPLETED" ||
        r.status === "INTERRUPTED" ||
        r.status === "PLANNED" ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px]"
            onClick={() => openInStudio(r.id)}
          >
            <RotateCcw className="h-3 w-3" />
            Resume / Run
          </Button>
        ) : (
          <div className="inline-flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={() => openInStudio(r.id, "replay")}
            >
              <Play className="h-3 w-3" />
              Replay
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={() => openInStudio(r.id, "explainability")}
            >
              Explain
            </Button>
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workflow & Intent History"
        description="Replay persisted workflow runs, inspect verification evidence, and resume eligible workflows from checkpoints."
        phaseBadge={
          data?.dataSource === "database" ? "PostgreSQL · Live" : "Seeded Store"
        }
      />

      {error && <ErrorState description={error} onRetry={refetch} />}

      <DataTable
        data={workflows}
        loading={loading}
        columns={columns}
        searchPlaceholder="Search workflow code or title..."
        searchFilter={(r, q) =>
          r.code.toLowerCase().includes(q) || r.title.toLowerCase().includes(q)
        }
      />
    </div>
  );
}

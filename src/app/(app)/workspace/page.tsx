"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Layers, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableSkeleton, ErrorState } from "@/components/shared/state-blocks";
import { DynamicWorkspaceRenderer } from "@/components/workspace/dynamic-workspace-renderer";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAppStore } from "@/store/use-app-store";
import type {
  ResolvedWorkspaceResponse,
  WorkspaceType,
} from "@/lib/workspace/workspace-engine";

const WORKSPACE_MODES: Array<{ type: WorkspaceType; label: string }> = [
  { type: "PAYMENT_INVESTIGATION", label: "Payment Investigation" },
  { type: "INVENTORY_INTELLIGENCE", label: "Inventory & Procurement" },
  { type: "REVENUE_INTELLIGENCE", label: "Revenue Analytics" },
  { type: "SUPPORT_OPERATIONS", label: "Support SLA Triage" },
];

function DynamicWorkspaceContent() {
  const searchParams = useSearchParams();
  const queryWorkflowId = searchParams.get("workflowId");
  const queryType = searchParams.get("workspaceType") as WorkspaceType | null;

  const storeWorkflowId = useAppStore((s) => s.activeWorkflowId);
  const lastIntentId = useAppStore((s) => s.lastIntentId);
  const setActiveFilters = useAppStore((s) => s.setActiveFilters);

  const [manualType, setManualType] = useState<WorkspaceType | null>(queryType);
  const [filterOverrides, setFilterOverrides] = useState<
    Record<string, string | number | null>
  >({});
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const effectiveWorkflowId = queryWorkflowId ?? storeWorkflowId;

  const apiUrl = useMemo(() => {
    const sp = new URLSearchParams();
    if (manualType) sp.set("workspaceType", manualType);
    if (effectiveWorkflowId && !manualType) sp.set("workflowId", effectiveWorkflowId);
    if (lastIntentId && !manualType && !effectiveWorkflowId) {
      sp.set("intentId", lastIntentId);
    }
    if (selectedRecordId) sp.set("selectedRecordId", selectedRecordId);
    for (const [k, v] of Object.entries(filterOverrides)) {
      if (v !== null && v !== undefined && v !== "") {
        sp.set(k, String(v));
      }
    }
    return `/api/workspace?${sp.toString()}`;
  }, [
    manualType,
    effectiveWorkflowId,
    lastIntentId,
    selectedRecordId,
    filterOverrides,
  ]);

  const { data, loading, error, refetch } =
    useApiQuery<ResolvedWorkspaceResponse>(apiUrl);

  const handleFilterChange = (key: string, value: string | number | null) => {
    const next = { ...filterOverrides, [key]: value };
    setFilterOverrides(next);
    setActiveFilters(next);
  };

  const handleDecideApproval = async (
    approvalId: string,
    decision: "APPROVE" | "REJECT",
    notes?: string
  ) => {
    setBusyActionId(approvalId);
    setFeedbackBanner(null);
    try {
      const res = await fetch(`/api/approvals/${approvalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          decisionNotes: notes,
          resumeWorkflow: decision === "APPROVE",
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedbackBanner(payload.error || "Unable to decide approval.");
        return;
      }
      setFeedbackBanner(
        decision === "APPROVE"
          ? `Approval confirmed and workflow ${payload.resumedWorkflow ? `updated to ${payload.resumedWorkflow.status}` : "resumed"}.`
          : "Approval rejected cleanly."
      );
      refetch();
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAssignTicket = async (
    ticketId: string,
    assigneeUserId?: string
  ) => {
    setBusyActionId("act_assign_top");
    setFeedbackBanner(null);
    try {
      const res = await fetch("/api/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, assigneeUserId }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedbackBanner(payload.error || "Ticket assignment failed.");
        return;
      }
      setFeedbackBanner(
        `Assigned ticket ${payload.ticket?.ticketNumber ?? ticketId} to ${payload.ticket?.assignee ?? "Support Executive"}.`
      );
      refetch();
    } finally {
      setBusyActionId(null);
    }
  };

  const handleResumeWorkflow = async (workflowId: string) => {
    setBusyActionId("resume_wf");
    setFeedbackBanner(null);
    try {
      const res = await fetch(`/api/workflows/${workflowId}/execute`, {
        method: "POST",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedbackBanner(payload.error || "Unable to resume workflow.");
        return;
      }
      setFeedbackBanner(
        `Workflow ${payload.workflow?.code ?? workflowId} updated to ${payload.workflow?.status}.`
      );
      refetch();
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCancelWorkflow = async (workflowId: string) => {
    setBusyActionId("cancel_wf");
    setFeedbackBanner(null);
    try {
      const res = await fetch(`/api/workflows/${workflowId}/cancel`, {
        method: "POST",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedbackBanner(payload.error || "Unable to cancel workflow.");
        return;
      }
      setFeedbackBanner(
        `Workflow ${payload.workflow?.code ?? workflowId} cancelled (${payload.workflow?.status}).`
      );
      refetch();
    } finally {
      setBusyActionId(null);
    }
  };

  const activeType =
    manualType ?? data?.workspace.workspaceType ?? "PAYMENT_INVESTIGATION";

  return (
    <div className="space-y-6">
      <PageHeader
        title={data?.workspace.title ?? "Adaptive Dynamic Workspace"}
        description={
          data?.workspace.subtitle ??
          "Intent-assembled operational workspace bound strictly to registered components and verified PostgreSQL data."
        }
        phaseBadge="Trusted Component Registry"
        actions={
          <div className="flex items-center gap-2">
            {data?.linkedWorkflow && (
              <Link href={`/workflow-studio?workflowId=${data.linkedWorkflow.id}`}>
                <Button size="sm" variant="outline">
                  Inspect DAG ({data.linkedWorkflow.code})
                </Button>
              </Link>
            )}
            <Link href="/simulator">
              <Button size="sm" variant="outline">
                What-If Simulator
              </Button>
            </Link>
            <Link href="/intent">
              <Button size="sm">
                <Sparkles className="h-3.5 w-3.5" />
                New Objective
              </Button>
            </Link>
          </div>
        }
      />

      <Card>
        <CardContent className="pt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {WORKSPACE_MODES.map((m) => (
              <Button
                key={m.type}
                size="sm"
                variant={activeType === m.type ? "default" : "outline"}
                onClick={() => {
                  setManualType(m.type);
                  setFilterOverrides({});
                  setSelectedRecordId(null);
                }}
              >
                <Layers className="h-3.5 w-3.5" />
                {m.label}
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {data?.validation.valid ? (
              <Badge variant="default" className="gap-1">
                <CheckCircle2 className="h-3 w-3" />
                Schema &amp; RBAC Verified
              </Badge>
            ) : data ? (
              <Badge variant="secondary" className="gap-1">
                <AlertCircle className="h-3 w-3 text-amber-400" />
                {data.validation.rejectedWidgetIds.length} Widgets Filtered by RBAC
              </Badge>
            ) : null}
            {data && (
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Source: {data.workspace.dataSource}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {feedbackBanner && (
        <div className="rounded-md border border-indigo-500/40 bg-indigo-500/10 p-3 text-xs text-indigo-200">
          {feedbackBanner}
        </div>
      )}

      {loading && !data ? (
        <TableSkeleton rows={6} />
      ) : error ? (
        <ErrorState description={error} onRetry={refetch} />
      ) : data ? (
        <DynamicWorkspaceRenderer
          spec={data.workspace}
          selectedRecordId={selectedRecordId}
          handlers={{
            onFilterChange: handleFilterChange,
            onSelectRecord: (id) => setSelectedRecordId(id),
            onDecideApproval: handleDecideApproval,
            onAssignTicket: handleAssignTicket,
            onResumeWorkflow: handleResumeWorkflow,
            onCancelWorkflow: handleCancelWorkflow,
            onRefresh: refetch,
            busyActionId,
          }}
        />
      ) : null}
    </div>
  );
}

export default function DynamicWorkspacePage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <DynamicWorkspaceContent />
    </Suspense>
  );
}

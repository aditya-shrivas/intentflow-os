"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertCircle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkflowReplayPanel } from "@/components/workflow/workflow-replay-panel";
import { WorkflowExplainabilityPanel } from "@/components/workflow/workflow-explainability-panel";
import { WorkflowBuilderPanel } from "@/components/workflow/workflow-builder-panel";
import { useApiQuery } from "@/hooks/use-api-query";
import { formatDateTime } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import type { PersistedWorkflowView } from "@/lib/workflow/types";
import type {
  ReplayTimelineEvent,
  StepPresentationState,
  WorkflowEvidenceBundle,
} from "@/lib/services/workflow-evidence.service";

interface WorkflowListItem {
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

const STATUS_BORDER: Record<string, string> = {
  VERIFIED: "#22C55E",
  COMPLETED: "#22C55E",
  RUNNING: "#6366F1",
  AWAITING_APPROVAL: "#F59E0B",
  RECOVERING: "#F59E0B",
  RETRYING: "#F59E0B",
  FAILED: "#EF4444",
  BLOCKED: "#EF4444",
  SKIPPED: "#64748B",
  CANCELLED: "#64748B",
  PENDING: "#263244",
};

export default function WorkflowStudioPage() {
  const router = useRouter();
  const activeWorkflowId = useAppStore((s) => s.activeWorkflowId);
  const setActiveWorkflowId = useAppStore((s) => s.setActiveWorkflowId);
  const activeIntentPrompt = useAppStore((s) => s.activeIntentPrompt);
  const selectedInventoryIds = useAppStore((s) => s.selectedInventoryIds);
  const setInspectorRun = useAppStore((s) => s.setInspectorRun);

  const [studioView, setStudioView] = useState<
    "live" | "builder" | "replay" | "explainability"
  >("live");
  const [graphMode, setGraphMode] = useState<"optimized" | "original">("optimized");
  const [objectiveInput, setObjectiveInput] = useState(
    activeIntentPrompt ||
      "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department."
  );
  const [selectedStepKey, setSelectedStepKey] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [workflow, setWorkflow] = useState<PersistedWorkflowView | null>(null);
  const [evidence, setEvidence] = useState<WorkflowEvidenceBundle | null>(null);
  const [activeReplayEvent, setActiveReplayEvent] =
    useState<ReplayTimelineEvent | null>(null);

  const { data: listData, refetch: refetchList } = useApiQuery<{
    workflows: WorkflowListItem[];
  }>("/api/workflows?limit=15");

  const loadEvidenceById = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/workflows/${id}/evidence`, { cache: "no-store" });
      if (!res.ok) return;
      const payload = await res.json();
      setEvidence((payload.evidence as WorkflowEvidenceBundle) ?? null);
    } catch {
      // Evidence loads on demand without blocking primary studio view
    }
  }, []);

  const loadWorkflowById = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/workflows/${id}`, { cache: "no-store" });
        if (!res.ok) return;
        const payload = await res.json();
        const wf = payload.workflow as PersistedWorkflowView;
        setWorkflow(wf);
        setActiveWorkflowId(wf.id);
        void loadEvidenceById(wf.id);
        setInspectorRun(
          `${wf.code} · ${wf.title}`,
          wf.steps.map((s) => ({
            id: s.id,
            label: s.label,
            actionId: s.actionKey,
            status:
              s.status === "COMPLETED"
                ? "completed"
                : s.status === "BLOCKED" || s.status === "FAILED"
                ? "blocked"
                : s.status === "RUNNING"
                ? "running"
                : "pending",
            durationMs: s.durationMs || undefined,
            note: s.errorText || undefined,
          }))
        );
      } catch {
        // Handled cleanly on UI
      }
    },
    [setActiveWorkflowId, setInspectorRun, loadEvidenceById]
  );

  // Resolve initial ?workflowId= or ?tab= cleanly
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    if (
      tabParam === "replay" ||
      tabParam === "explainability" ||
      tabParam === "builder"
    ) {
      const t = setTimeout(() => setStudioView(tabParam), 0);
      return () => clearTimeout(t);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qId = params.get("workflowId");
    const targetId = qId || activeWorkflowId || listData?.workflows?.[0]?.id;
    if (!targetId || targetId === workflow?.id) return;

    let active = true;
    fetch(`/api/workflows/${targetId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload?.workflow) return;
        const wf = payload.workflow as PersistedWorkflowView;
        setWorkflow(wf);
        setActiveWorkflowId(wf.id);
        void loadEvidenceById(wf.id);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [activeWorkflowId, listData, workflow?.id, setActiveWorkflowId, loadEvidenceById]);

  // Lightweight polling while workflow is actively executing
  useEffect(() => {
    if (!workflow || workflow.status !== "RUNNING") return;
    const timer = setInterval(() => {
      loadWorkflowById(workflow.id);
    }, 1200);
    return () => clearInterval(timer);
  }, [workflow, loadWorkflowById]);

  const handlePlanWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objectiveInput.trim()) return;
    setBusyAction("planning");
    setError(null);
    try {
      const res = await fetch("/api/workflows/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objective: objectiveInput.trim(),
          clientContext: {
            currentRoute: "/workflow-studio",
            selectedRecordIds: selectedInventoryIds,
          },
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || `Workflow planning failed (${res.status})`);
        return;
      }
      const wf = payload.workflow as PersistedWorkflowView;
      setWorkflow(wf);
      setActiveWorkflowId(wf.id);
      setSelectedStepKey(wf.steps[0]?.stepKey ?? null);
      void loadEvidenceById(wf.id);
      refetchList();
    } finally {
      setBusyAction(null);
    }
  };

  const handleExecuteOrResume = async () => {
    if (!workflow) return;
    setBusyAction("executing");
    setError(null);
    try {
      const res = await fetch(`/api/workflows/${workflow.id}/execute`, {
        method: "POST",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || "Execution failed");
        return;
      }
      const executedWf = payload.workflow as PersistedWorkflowView;
      setWorkflow(executedWf);
      void loadEvidenceById(executedWf.id);
      // Sync navigation.applyFilters and navigation.selectRecords outputs to live app state
      for (const s of executedWf.steps) {
        if (s.status === "COMPLETED" && s.outputJson) {
          if (
            s.actionKey === "navigation.applyFilters" &&
            typeof s.outputJson.filters === "object" &&
            s.outputJson.filters !== null
          ) {
            useAppStore
              .getState()
              .setActiveFilters(
                s.outputJson.filters as Record<string, string | number | boolean | null>
              );
          }
          if (
            s.actionKey === "navigation.selectRecords" &&
            Array.isArray(s.outputJson.recordIds)
          ) {
            useAppStore
              .getState()
              .setSelectedInventoryIds(s.outputJson.recordIds as string[]);
          }
        }
      }
      refetchList();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async () => {
    if (!workflow) return;
    setBusyAction("cancelling");
    setError(null);
    try {
      const res = await fetch(`/api/workflows/${workflow.id}/cancel`, {
        method: "POST",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || "Cancel failed");
        return;
      }
      setWorkflow(payload.workflow);
      void loadEvidenceById(workflow.id);
      refetchList();
    } finally {
      setBusyAction(null);
    }
  };

  // Build React Flow nodes and edges from persisted Original or Optimized DAG
  const { nodes, edges } = useMemo(() => {
    if (!workflow) return { nodes: [] as Node[], edges: [] as Edge[] };

    const plan =
      graphMode === "original" ? workflow.originalPlan : workflow.optimizedPlan;
    const stepRuntimeMap = new Map(workflow.steps.map((s) => [s.stepKey, s]));

    // Group steps by topological depth for clean horizontal layout
    const depthByKey = new Map<string, number>();
    const calcDepth = (key: string, visited = new Set<string>()): number => {
      if (depthByKey.has(key)) return depthByKey.get(key)!;
      if (visited.has(key)) return 0;
      visited.add(key);
      const step = plan.steps.find((s) => s.stepKey === key);
      if (!step || step.dependsOn.length === 0) {
        depthByKey.set(key, 0);
        return 0;
      }
      const d =
        1 + Math.max(...step.dependsOn.map((dep) => calcDepth(dep, visited)));
      depthByKey.set(key, d);
      return d;
    };
    plan.steps.forEach((s) => calcDepth(s.stepKey));

    const enrichmentByKey = new Map(
      (evidence?.stepEnrichments ?? []).map((e) => [e.stepKey, e])
    );

    const laneCounts = new Map<number, number>();
    const rfNodes: Node[] = plan.steps.map((step) => {
      const col = depthByKey.get(step.stepKey) ?? 0;
      const lane = laneCounts.get(col) ?? 0;
      laneCounts.set(col, lane + 1);

      const runtime = stepRuntimeMap.get(step.stepKey);
      const enriched = enrichmentByKey.get(step.stepKey);
      const replayState: StepPresentationState | undefined =
        studioView === "replay" && activeReplayEvent
          ? activeReplayEvent.stepStatesSnapshot[step.stepKey]
          : undefined;
      const status = replayState ?? enriched?.presentationState ?? runtime?.status ?? "PENDING";
      const borderColor = STATUS_BORDER[status] ?? "#263244";
      const isReplayHighlighted =
        studioView === "replay" && activeReplayEvent?.relatedStepKey === step.stepKey;
      const isSelected = selectedStepKey === step.stepKey || isReplayHighlighted;

      return {
        id: step.stepKey,
        position: { x: 40 + col * 270, y: 45 + lane * 135 },
        data: {
          label: (
            <div className="text-left space-y-1">
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-indigo-300">
                <span>{step.actionId}</span>
                <span>{step.riskLevel}</span>
              </div>
              <div className="text-xs font-semibold text-slate-100 leading-snug">
                {step.label}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>State: {status}</span>
                <span>
                  Est {step.estimatedCostMs}ms
                  {runtime?.durationMs ? ` · Meas ${runtime.durationMs}ms` : ""}
                </span>
              </div>
              {(enriched?.retryAttempts || enriched?.fallbackUsed) && (
                <div className="text-[10px] font-mono text-amber-300 truncate">
                  {enriched.retryAttempts ? `Retries: ${enriched.retryAttempts}` : ""}
                  {enriched.fallbackUsed ? ` · Fallback: ${enriched.fallbackUsed}` : ""}
                </div>
              )}
            </div>
          ),
        },
        style: {
          background: isSelected ? "#1E293B" : "#111827",
          color: "#F8FAFC",
          border: `2px solid ${isSelected ? "#8B5CF6" : borderColor}`,
          borderRadius: "8px",
          padding: "10px 12px",
          width: 240,
        },
      };
    });

    const rfEdges: Edge[] = [];
    for (const step of plan.steps) {
      for (const dep of step.dependsOn) {
        const runtime = stepRuntimeMap.get(step.stepKey);
        const replayState =
          studioView === "replay" && activeReplayEvent
            ? activeReplayEvent.stepStatesSnapshot[step.stepKey]
            : undefined;
        const edgeState = replayState ?? runtime?.status ?? "PENDING";
        rfEdges.push({
          id: `${dep}->${step.stepKey}`,
          source: dep,
          target: step.stepKey,
          animated: edgeState === "RUNNING" || edgeState === "RETRYING" || edgeState === "RECOVERING",
          style: {
            stroke:
              edgeState === "COMPLETED" || edgeState === "VERIFIED"
                ? "#22C55E"
                : edgeState === "FAILED"
                ? "#EF4444"
                : edgeState === "AWAITING_APPROVAL" || edgeState === "RECOVERING"
                ? "#F59E0B"
                : "#6366F1",
          },
          markerEnd: { type: MarkerType.ArrowClosed },
        });
      }
    }

    return { nodes: rfNodes, edges: rfEdges };
  }, [workflow, graphMode, selectedStepKey, evidence, studioView, activeReplayEvent]);

  const inspectedStep = useMemo(() => {
    if (!workflow) return null;
    const key = selectedStepKey ?? workflow.steps[0]?.stepKey;
    return workflow.steps.find((s) => s.stepKey === key) ?? null;
  }, [workflow, selectedStepKey]);

  const inspectedEnrichment = useMemo(() => {
    if (!evidence || !inspectedStep) return null;
    return (
      evidence.stepEnrichments.find((e) => e.stepKey === inspectedStep.stepKey) ??
      null
    );
  }, [evidence, inspectedStep]);

  const canExecute =
    workflow &&
    (workflow.diagnostics
      ? workflow.diagnostics.canResume
      : workflow.status === "PLANNED" ||
        workflow.status === "INTERRUPTED" ||
        workflow.status === "PARTIALLY_COMPLETED");

  const canCancel =
    workflow &&
    (workflow.status === "PLANNED" ||
      workflow.status === "RUNNING" ||
      workflow.status === "AWAITING_APPROVAL");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Visual Workflow Studio & Execution Engine"
        description="Plan, validate, optimize with bounded Dijkstra, execute deterministically, and inspect independent verification evidence."
        phaseBadge={
          workflow
            ? `${workflow.code} · ${workflow.optimization.algorithm}`
            : "Live DAG Engine"
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={studioView === "builder" ? "default" : "outline"}
              onClick={() =>
                setStudioView((prev) => (prev === "builder" ? "live" : "builder"))
              }
            >
              <Cpu className="h-3.5 w-3.5" />
              Visual Builder
            </Button>
            <Link href="/simulator?mode=workflow_impact">
              <Button size="sm" variant="outline">
                <FlaskConical className="h-3.5 w-3.5" />
                What-If Simulator
              </Button>
            </Link>
            {!workflow && studioView === "builder" && (
        <WorkflowBuilderPanel
          workflow={null}
          onWorkflowUpdated={(wf) => {
            setWorkflow(wf);
            setActiveWorkflowId(wf.id);
            void loadEvidenceById(wf.id);
            refetchList();
          }}
          onExecuteWorkflow={(wfId) => {
            setStudioView("live");
            setBusyAction("executing");
            void fetch(`/api/workflows/${wfId}/execute`, { method: "POST" })
              .then((r) => (r.ok ? r.json() : null))
              .then((payload) => {
                if (payload?.workflow) {
                  setWorkflow(payload.workflow);
                  void loadEvidenceById(payload.workflow.id);
                }
                refetchList();
              })
              .finally(() => setBusyAction(null));
          }}
        />
      )}

      {workflow && (
              <>
                {workflow.status === "AWAITING_APPROVAL" && (
                  <Link href="/approvals">
                    <Button size="sm" variant="outline">
                      Review in Approval Center
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                )}
                <Link href={`/workspace?workflowId=${encodeURIComponent(workflow.id)}`}>
                  <Button size="sm" variant="outline">
                    Adaptive Workspace
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                {workflow.navigationDirective?.route && (
                  <Button
                    size="sm"
                    onClick={() => router.push(workflow.navigationDirective!.route)}
                  >
                    Open Result ({workflow.navigationDirective.route})
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </>
            )}
          </div>
        }
      />

      {/* Generate / Select Workflow Bar */}
      <Card>
        <CardContent className="pt-4 space-y-3">
          <form onSubmit={handlePlanWorkflow} className="flex flex-col gap-2 sm:flex-row">
            <div className="flex flex-1 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-1.5">
              <Sparkles className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
              <input
                value={objectiveInput}
                onChange={(e) => setObjectiveInput(e.target.value)}
                disabled={busyAction !== null}
                placeholder="Enter objective to plan & optimize..."
                className="w-full bg-transparent text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none"
              />
            </div>
            <Button type="submit" size="sm" disabled={busyAction !== null}>
              <Cpu className="h-3.5 w-3.5" />
              {busyAction === "planning" ? "Planning DAG..." : "Generate Workflow"}
            </Button>
          </form>

          {listData?.workflows && listData.workflows.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[var(--text-secondary)]">Recent workflows:</span>
              {listData.workflows.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => loadWorkflowById(item.id)}
                  className={`rounded border px-2 py-0.5 font-mono cursor-pointer transition-colors ${
                    workflow?.id === item.id
                      ? "border-[var(--accent-primary)] bg-indigo-500/15 text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {item.code} ({item.status})
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {!workflow && studioView === "builder" && (
        <WorkflowBuilderPanel
          workflow={null}
          onWorkflowUpdated={(wf) => {
            setWorkflow(wf);
            setActiveWorkflowId(wf.id);
            void loadEvidenceById(wf.id);
            refetchList();
          }}
          onExecuteWorkflow={(wfId) => {
            setStudioView("live");
            setBusyAction("executing");
            void fetch(`/api/workflows/${wfId}/execute`, { method: "POST" })
              .then((r) => (r.ok ? r.json() : null))
              .then((payload) => {
                if (payload?.workflow) {
                  setWorkflow(payload.workflow);
                  void loadEvidenceById(payload.workflow.id);
                }
                refetchList();
              })
              .finally(() => setBusyAction(null));
          }}
        />
      )}

      {workflow && (
        <>
          {/* Studio Mode Selector + Mandatory Progress & Separated Latency Breakdown */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs
              value={studioView}
              onValueChange={(v) =>
                setStudioView(
                  v as "live" | "builder" | "replay" | "explainability"
                )
              }
            >
              <TabsList>
                <TabsTrigger value="live">Live Execution &amp; Timeline</TabsTrigger>
                <TabsTrigger value="builder">Edit Draft (Builder)</TabsTrigger>
                <TabsTrigger value="replay">
                  Historical Replay ({evidence?.replayEvents.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="explainability">
                  AI Explainability (7 Sections)
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {evidence && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <Badge variant="secondary">
                  Mandatory: {evidence.progress.completedMandatorySteps}/
                  {evidence.progress.totalMandatorySteps}
                </Badge>
                <Badge variant="secondary">
                  Exec: {evidence.progress.executionDurationMs}ms
                </Badge>
                {evidence.progress.approvalWaitDurationMs > 0 && (
                  <Badge variant="warning">
                    Approval Wait: {evidence.progress.approvalWaitDurationMs}ms (non-compute)
                  </Badge>
                )}
              </div>
            )}
          </div>

          {/* Controls & Optimization Metrics */}
          <div className="grid gap-3 md:grid-cols-4">
            <Card className="p-3.5 space-y-1">
              <div className="text-[11px] text-[var(--text-secondary)]">Workflow Status</div>
              <div className="flex items-center justify-between">
                <StatusBadge status={workflow.status} />
                {workflow.verified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                Measured: {workflow.durationMs}ms
              </div>
            </Card>

            <Card className="p-3.5 space-y-1">
              <div className="text-[11px] text-[var(--text-secondary)]">
                Shortest Valid Optimization
              </div>
              <div className="text-sm font-semibold">
                {workflow.originalStepsCount} → {workflow.optimizedStepsCount} steps
              </div>
              <div className="text-[11px] text-emerald-400">
                Cost {workflow.optimization.originalCost} → {workflow.optimization.optimizedCost} (-
                {workflow.optimization.costSavingsPct}%)
              </div>
            </Card>

            <Card className="p-3.5 space-y-1">
              <div className="text-[11px] text-[var(--text-secondary)]">
                Optimizer &amp; Est. Time
              </div>
              <div className="text-xs font-mono font-semibold text-[var(--accent-primary)]">
                {workflow.optimization.algorithm}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Est {workflow.optimization.estimatedOriginalMs}ms →{" "}
                {workflow.optimization.estimatedOptimizedMs}ms
              </div>
            </Card>

            <Card className="p-3.5 flex flex-col justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {canExecute && (
                  <Button
                    size="sm"
                    onClick={handleExecuteOrResume}
                    disabled={busyAction !== null}
                    className="flex-1"
                  >
                    {workflow.status === "PARTIALLY_COMPLETED" ||
                    workflow.status === "INTERRUPTED" ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        {busyAction === "executing" ? "Running..." : "Execute"}
                      </>
                    )}
                  </Button>
                )}
                {canCancel && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleCancel}
                    disabled={busyAction !== null}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Cancel
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => loadWorkflowById(workflow.id)}
                  title="Refresh workflow state"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
          </div>

          {/* Workflow Diagnostics & Error Visibility Banner */}
          {workflow.diagnostics &&
            (workflow.status === "PARTIALLY_COMPLETED" ||
              workflow.status === "FAILED" ||
              workflow.status === "BLOCKED" ||
              workflow.status === "AWAITING_APPROVAL") && (
              <Card
                className={
                  workflow.status === "AWAITING_APPROVAL"
                    ? "border-amber-500/40 bg-amber-500/10"
                    : "border-rose-500/40 bg-rose-500/10"
                }
              >
                <CardContent className="pt-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {workflow.status} · Diagnostics &amp; Recovery Status
                    </span>
                    <Badge variant="secondary">
                      Resume Permitted:{" "}
                      {workflow.diagnostics.canResume
                        ? "Yes"
                        : workflow.status === "AWAITING_APPROVAL"
                        ? "Paused — Awaiting authorized approval — continuation available after decision"
                        : "No (Terminal / Blocked)"}
                    </Badge>
                  </div>
                  {workflow.diagnostics.unfinishedOrFailedStep && (
                    <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1">
                      <div>
                        <span className="text-[var(--text-secondary)]">
                          Unfinished / Failed Action:{" "}
                        </span>
                        <code className="text-rose-300 font-semibold">
                          {workflow.diagnostics.unfinishedOrFailedStep.stepKey} (
                          {workflow.diagnostics.unfinishedOrFailedStep.actionKey})
                        </code>{" "}
                        · Status: {workflow.diagnostics.unfinishedOrFailedStep.status}
                      </div>
                      <div className="text-[var(--text-secondary)]">
                        Reason: {workflow.diagnostics.unfinishedOrFailedStep.reason}
                      </div>
                    </div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-secondary)] mb-1">
                        Completed Operations (
                        {workflow.diagnostics.completedOperations.length})
                      </div>
                      <div className="text-[11px] text-emerald-300">
                        {workflow.diagnostics.completedOperations
                          .map((c) => c.actionKey)
                          .join(" -> ") || "None"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-secondary)] mb-1">
                        Remaining Operations (
                        {workflow.diagnostics.remainingOperations.length})
                      </div>
                      <div className="text-[11px] text-amber-300">
                        {workflow.diagnostics.remainingOperations
                          .map((r) => `${r.actionKey} (${r.status})`)
                          .join(", ") || "None"}
                      </div>
                    </div>
                  </div>
                  {workflow.diagnostics.requiredIntervention && (
                    <div className="text-[11px] font-medium text-[var(--text-primary)]">
                      Required Intervention:{" "}
                      {workflow.diagnostics.requiredIntervention}
                    </div>
                  )}
                  {(workflow.recoveryHistory?.length ||
                    workflow.checkpointReusedSteps?.length) ? (
                    <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1 text-[11px]">
                      {workflow.checkpointReusedSteps &&
                        workflow.checkpointReusedSteps.length > 0 && (
                          <div className="text-indigo-300">
                            Checkpoints Reused ({workflow.checkpointReusedSteps.length}):{" "}
                            {workflow.checkpointReusedSteps.join(", ")}
                          </div>
                        )}
                      {workflow.recoveryHistory?.map((rec) => (
                        <div key={rec.id} className="text-amber-300 font-mono">
                          [{rec.classification}] {rec.strategy}
                          {rec.fallbackAction ? ` -> ${rec.fallbackAction}` : ""}:{" "}
                          {rec.message}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            )}

          {studioView === "builder" && (
            <WorkflowBuilderPanel
              key={workflow.id}
              workflow={workflow}
              onWorkflowUpdated={(wf) => {
                setWorkflow(wf);
                setActiveWorkflowId(wf.id);
                void loadEvidenceById(wf.id);
                refetchList();
              }}
              onExecuteWorkflow={(wfId) => {
                setStudioView("live");
                setBusyAction("executing");
                void fetch(`/api/workflows/${wfId}/execute`, { method: "POST" })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((payload) => {
                    if (payload?.workflow) {
                      setWorkflow(payload.workflow);
                      void loadEvidenceById(payload.workflow.id);
                    }
                    refetchList();
                  })
                  .finally(() => setBusyAction(null));
              }}
            />
          )}

          {studioView === "replay" && evidence && (
            <WorkflowReplayPanel
              evidence={evidence}
              onActiveEventChange={setActiveReplayEvent}
            />
          )}

          {studioView === "explainability" && evidence && (
            <WorkflowExplainabilityPanel evidence={evidence} />
          )}

          {/* React Flow DAG Canvas */}
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{workflow.title}</CardTitle>
                <CardDescription>
                  Click any node to inspect inputs, outputs, and verification evidence.
                </CardDescription>
              </div>
              <Tabs
                value={graphMode}
                onValueChange={(v) => setGraphMode(v as "optimized" | "original")}
              >
                <TabsList>
                  <TabsTrigger value="optimized">
                    Optimized DAG ({workflow.optimizedStepsCount})
                  </TabsTrigger>
                  <TabsTrigger value="original">
                    Original Candidate ({workflow.originalStepsCount})
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </CardHeader>
            <CardContent>
              <div className="h-[420px] w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[#090D16]">
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  onNodeClick={(_e, node) => setSelectedStepKey(node.id)}
                  fitView
                  proOptions={{ hideAttribution: true }}
                >
                  <Background color="#263244" gap={20} />
                  <Controls />
                  <MiniMap
                    nodeColor="#6366F1"
                    maskColor="rgba(9, 13, 22, 0.7)"
                    style={{ backgroundColor: "#111827" }}
                  />
                </ReactFlow>
              </div>
            </CardContent>
          </Card>

          {/* Bottom Grid: Step Inspector, Optimization Decisions, Events & Verification */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Step Result & Verification Inspector */}
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[var(--accent-primary)]" />
                  Step Inspector &amp; Execution Result
                </CardTitle>
                <CardDescription>
                  {inspectedStep
                    ? `${inspectedStep.stepKey} (${inspectedStep.actionKey})`
                    : "Select a step"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {inspectedStep && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={inspectedStep.status} />
                      <Badge variant="secondary">{inspectedStep.riskLevel}</Badge>
                      <Badge variant="default">
                        Est {inspectedStep.estimatedCostMs}ms · Measured{" "}
                        {inspectedStep.durationMs}ms
                      </Badge>
                      {inspectedEnrichment && (
                        <Badge variant={inspectedEnrichment.userAuthorized ? "success" : "error"}>
                          {inspectedEnrichment.userAuthorized ? "Authorized" : "Unauthorized"}
                        </Badge>
                      )}
                    </div>
                    {inspectedEnrichment && (
                      <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1 text-[11px]">
                        <div className="text-[var(--text-primary)]">
                          {inspectedEnrichment.registryDescription}
                        </div>
                        <div className="text-[var(--text-secondary)]">
                          Permissions: {inspectedEnrichment.requiredPermissions.join(", ") || "None"} ·
                          Dependencies: {inspectedEnrichment.dependsOn.join(", ") || "Root step"}
                        </div>
                        {(inspectedEnrichment.fallbackUsed ||
                          inspectedEnrichment.verificationMethod) && (
                          <div className="font-mono text-[10px] text-emerald-300">
                            {inspectedEnrichment.verificationMethod
                              ? `Verify: ${inspectedEnrichment.verificationMethod}`
                              : ""}
                            {inspectedEnrichment.fallbackUsed
                              ? ` · Fallback: ${inspectedEnrichment.fallbackUsed}`
                              : ""}
                          </div>
                        )}
                      </div>
                    )}
                    {inspectedStep.errorText && (
                      <div className="rounded border border-red-500/40 bg-red-500/10 p-2.5 text-red-200">
                        {inspectedStep.errorText}
                      </div>
                    )}
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-secondary)] mb-1">
                        Validated Input Parameters
                      </div>
                      <pre className="max-h-32 overflow-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 font-mono text-[11px]">
                        {JSON.stringify(inspectedStep.inputJson, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-secondary)] mb-1">
                        Actual Execution Output
                      </div>
                      <pre className="max-h-48 overflow-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 font-mono text-[11px] text-emerald-300">
                        {inspectedStep.outputJson
                          ? JSON.stringify(inspectedStep.outputJson, null, 2)
                          : "// Step has not executed yet"}
                      </pre>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Optimization Decisions + Event Timeline + Verifications */}
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Optimization, Verification &amp; Event Timeline</CardTitle>
                <CardDescription>
                  Parallel groups: {workflow.optimization.parallelGroups.map((g) => `[${g.join(", ")}]`).join(" → ")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {workflow.optimization.decisions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      Optimization Decisions
                    </div>
                    {workflow.optimization.decisions.map((d, idx) => (
                      <div
                        key={idx}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] text-[var(--accent-secondary)]">
                            {d.type}
                          </span>
                          {d.costSaved > 0 && (
                            <Badge variant="success">-{d.costSaved} cost</Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-[var(--text-secondary)]">{d.reason}</p>
                      </div>
                    ))}
                  </div>
                )}

                {workflow.verifications.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      Independent Verification Evidence
                    </div>
                    {workflow.verifications.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-start gap-2 rounded border border-emerald-500/30 bg-emerald-500/5 px-2.5 py-2"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-mono text-[11px]">{v.assertionName}</div>
                          <div className="text-[var(--text-secondary)]">{v.message}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                    Execution Event Log
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 font-mono text-[11px]">
                    {workflow.events.map((ev, i) => (
                      <div key={i} className="leading-relaxed">
                        <span className="text-[var(--text-secondary)]">
                          [{formatDateTime(ev.timestamp)}]
                        </span>{" "}
                        <span
                          className={
                            ev.level === "error"
                              ? "text-red-400"
                              : ev.level === "success"
                              ? "text-emerald-400"
                              : ev.level === "warning"
                              ? "text-amber-400"
                              : "text-indigo-300"
                          }
                        >
                          {ev.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {workflow.navigationDirective && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" asChild>
                      <Link href={workflow.navigationDirective.route}>
                        Open {workflow.navigationDirective.route}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link href="/notifications">View Notifications</Link>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

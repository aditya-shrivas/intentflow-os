"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Cpu,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import type { PersistedWorkflowView } from "@/lib/workflow/types";
import type { BuilderActionCatalogItem } from "@/lib/services/workflow-builder.service";

interface EditableStep {
  stepKey: string;
  actionId: string;
  label: string;
  params: Record<string, unknown>;
  dependsOn: string[];
  inputRefs: string[];
  producesKeys: string[];
  isMandatory: boolean;
  position: { x: number; y: number };
}

interface WorkflowBuilderPanelProps {
  workflow: PersistedWorkflowView | null;
  onWorkflowUpdated: (wf: PersistedWorkflowView) => void;
  onExecuteWorkflow: (wfId: string) => void;
}

const IMMUTABLE_HISTORICAL = new Set(["WF-2059", "WF-1435", "WF-9889", "WF-6618"]);

export function WorkflowBuilderPanel({
  workflow,
  onWorkflowUpdated,
  onExecuteWorkflow,
}: WorkflowBuilderPanelProps) {
  const [detachedDraft, setDetachedDraft] = useState(false);
  const isEditableDraft =
    detachedDraft ||
    !workflow ||
    (workflow.status === "PLANNED" && !IMMUTABLE_HISTORICAL.has(workflow.code));

  const [palette, setPalette] = useState<BuilderActionCatalogItem[]>([]);
  const [paletteSearch, setPaletteSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("ALL");

  const [editingWorkflowId, setEditingWorkflowId] = useState<string | undefined>(
    workflow && isEditableDraft ? workflow.id : undefined
  );
  const [draftVersion, setDraftVersion] = useState<number>(1);
  const [objective, setObjective] = useState(
    workflow?.title || "Analyze failed payments from the last seven days and generate a report."
  );
  const [steps, setSteps] = useState<EditableStep[]>(() => {
    if (!workflow) return [];
    return workflow.optimizedPlan.steps.map((s, idx) => ({
      stepKey: s.stepKey,
      actionId: s.actionId,
      label: s.label,
      params: { ...s.params },
      dependsOn: [...s.dependsOn],
      inputRefs: [...s.inputRefs],
      producesKeys: [...s.producesKeys],
      isMandatory: Boolean(s.isHardConstraint),
      position: { x: 40 + (idx % 3) * 260, y: 40 + Math.floor(idx / 3) * 130 },
    }));
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(
    steps[0]?.stepKey ?? null
  );

  const [busy, setBusy] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [optimizationPreview, setOptimizationPreview] = useState<{
    originalCount: number;
    optimizedCount: number;
    originalCost: number;
    optimizedCost: number;
    costSavingsPct: number;
    algorithm: string;
    decisionsCount: number;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [confirmExecuteOpen, setConfirmExecuteOpen] = useState(false);

  useEffect(() => {
    fetch("/api/workflows/builder", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (payload?.palette) setPalette(payload.palette);
      })
      .catch(() => undefined);
  }, []);

  const syncFromWorkflow = useCallback((wf: PersistedWorkflowView | null) => {
    setDetachedDraft(false);
    if (!wf) {
      setEditingWorkflowId(undefined);
      setSteps([]);
      setSelectedKey(null);
      return;
    }
    const canEdit = wf.status === "PLANNED" && !IMMUTABLE_HISTORICAL.has(wf.code);
    setEditingWorkflowId(canEdit ? wf.id : undefined);
    setObjective(wf.title);
    const nextSteps = wf.optimizedPlan.steps.map((s, idx) => ({
      stepKey: s.stepKey,
      actionId: s.actionId,
      label: s.label,
      params: { ...s.params },
      dependsOn: [...s.dependsOn],
      inputRefs: [...s.inputRefs],
      producesKeys: [...s.producesKeys],
      isMandatory: Boolean(s.isHardConstraint),
      position: { x: 40 + (idx % 3) * 260, y: 40 + Math.floor(idx / 3) * 130 },
    }));
    setSteps(nextSteps);
    setSelectedKey(nextSteps[0]?.stepKey ?? null);
    setIssues([]);
    setOptimizationPreview(null);
  }, []);

  const startNewBlankDraft = () => {
    setDetachedDraft(true);
    setEditingWorkflowId(undefined);
    setDraftVersion(0);
    setObjective("Analyze failed payments from the last seven days and generate a report.");
    setSteps([]);
    setSelectedKey(null);
    setIssues([]);
    setOptimizationPreview(null);
    setStatusNotice("Started new blank governed draft. Add trusted actions from the left palette.");
  };

  const handleCloneAsDraft = async () => {
    if (!workflow) return;
    setBusy("cloning");
    setIssues([]);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/workflows/builder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "clone", sourceWorkflowId: workflow.id }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIssues([payload.error || "Unable to clone workflow as draft."]);
        return;
      }
      const cloned = payload.workflow as PersistedWorkflowView;
      setDraftVersion(1);
      syncFromWorkflow(cloned);
      onWorkflowUpdated(cloned);
      setStatusNotice(`Cloned clean editable draft ${cloned.code} from ${workflow.code}.`);
    } finally {
      setBusy(null);
    }
  };

  const groups = useMemo(
    () => ["ALL", ...Array.from(new Set(palette.map((a) => a.group)))],
    [palette]
  );

  const filteredPalette = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    return palette.filter((a) => {
      if (groupFilter !== "ALL" && a.group !== groupFilter) return false;
      if (!q) return true;
      return (
        a.actionId.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q)
      );
    });
  }, [palette, paletteSearch, groupFilter]);

  const handleAddAction = (item: BuilderActionCatalogItem) => {
    const baseKey = item.actionId.replace(/[^a-zA-Z0-9]/g, "_");
    let idx = steps.length + 1;
    let key = `step_${baseKey}_${idx}`;
    while (steps.some((s) => s.stepKey === key)) {
      idx += 1;
      key = `step_${baseKey}_${idx}`;
    }

    const defaultParams: Record<string, unknown> = {};
    for (const p of item.paramsSchema) {
      if (p.type === "enum" && p.enumValues?.[0]) {
        defaultParams[p.name] = p.enumValues[0];
      } else if (p.name === "windowDays") {
        defaultParams[p.name] = 7;
      } else if (p.name === "route") {
        defaultParams[p.name] = "/workspace";
      } else if (p.name === "department") {
        defaultParams[p.name] = "Finance";
      } else if (p.type === "boolean") {
        defaultParams[p.name] = false;
      }
    }

    const prevStep = steps[steps.length - 1];
    const newStep: EditableStep = {
      stepKey: key,
      actionId: item.actionId,
      label: item.description.slice(0, 64),
      params: defaultParams,
      dependsOn: prevStep ? [prevStep.stepKey] : [],
      inputRefs: [],
      producesKeys: [],
      isMandatory: item.approvalRequired || item.actionId === "reports.verify",
      position: {
        x: 40 + (steps.length % 3) * 260,
        y: 40 + Math.floor(steps.length / 3) * 130,
      },
    };
    setSteps((prev) => [...prev, newStep]);
    setSelectedKey(key);
    setOptimizationPreview(null);
  };

  const handleRemoveStep = (step: EditableStep) => {
    const isProtectedGovernance =
      step.isMandatory &&
      (step.actionId.includes("Approval") ||
        step.actionId === "purchaseOrders.approveDraft" ||
        step.actionId === "reports.verify");
    if (isProtectedGovernance) {
      setIssues([
        `Protected governance node '${step.actionId}' cannot be removed from this draft.`,
      ]);
      return;
    }
    setSteps((prev) =>
      prev
        .filter((s) => s.stepKey !== step.stepKey)
        .map((s) => ({
          ...s,
          dependsOn: s.dependsOn.filter((d) => d !== step.stepKey),
        }))
    );
    if (selectedKey === step.stepKey) setSelectedKey(null);
    setOptimizationPreview(null);
  };

  const handleConnect = (conn: Connection) => {
    if (!conn.source || !conn.target || conn.source === conn.target) return;
    setSteps((prev) =>
      prev.map((s) =>
        s.stepKey === conn.target && !s.dependsOn.includes(conn.source!)
          ? { ...s, dependsOn: [...s.dependsOn, conn.source!] }
          : s
      )
    );
    setOptimizationPreview(null);
  };

  const resetLayout = () => {
    setSteps((prev) =>
      prev.map((s, idx) => ({
        ...s,
        position: { x: 40 + (idx % 3) * 260, y: 40 + Math.floor(idx / 3) * 130 },
      }))
    );
  };

  const handleValidateAndOptimize = async () => {
    setBusy("validating");
    setIssues([]);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/workflows/builder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "validate",
          draft: {
            workflowId: editingWorkflowId,
            objective,
            steps,
          },
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIssues([payload.error || "Draft validation request failed."]);
        return false;
      }
      if (!payload.valid) {
        setIssues(payload.issues ?? ["Draft contains validation issues."]);
        return false;
      }
      if (payload.optimization) {
        setOptimizationPreview({
          originalCount: payload.originalPlan.steps.length,
          optimizedCount: payload.optimizedPlan.steps.length,
          originalCost: payload.optimization.originalCost,
          optimizedCost: payload.optimization.optimizedCost,
          costSavingsPct: payload.optimization.costSavingsPct,
          algorithm: payload.optimization.algorithm,
          decisionsCount: payload.optimization.decisions.length,
        });
      }
      setStatusNotice(
        "Validated graph, RBAC permissions, Zod schemas, and bounded optimization cleanly."
      );
      return true;
    } finally {
      setBusy(null);
    }
  };

  const handleSaveDraft = async (): Promise<PersistedWorkflowView | null> => {
    setBusy("saving");
    setIssues([]);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/workflows/builder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "save_draft",
          draft: {
            workflowId: editingWorkflowId,
            objective,
            expectedVersion: editingWorkflowId ? draftVersion : undefined,
            steps,
          },
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIssues([payload.error || "Unable to save workflow draft."]);
        return null;
      }
      const savedWf = payload.workflow as PersistedWorkflowView;
      setEditingWorkflowId(savedWf.id);
      setDraftVersion(payload.draftVersion ?? draftVersion + 1);
      onWorkflowUpdated(savedWf);
      setStatusNotice(`Saved governed draft ${savedWf.code} (v${payload.draftVersion}).`);
      return savedWf;
    } finally {
      setBusy(null);
    }
  };

  const handleReviewedExecute = async () => {
    const valid = await handleValidateAndOptimize();
    if (!valid) return;
    const saved = await handleSaveDraft();
    if (!saved) return;
    setConfirmExecuteOpen(false);
    onExecuteWorkflow(saved.id);
  };

  const selectedStep = steps.find((s) => s.stepKey === selectedKey) ?? null;
  const selectedActionMeta = selectedStep
    ? palette.find((p) => p.actionId === selectedStep.actionId)
    : undefined;

  const rfNodes: Node[] = steps.map((s) => {
    const isSel = s.stepKey === selectedKey;
    return {
      id: s.stepKey,
      position: s.position,
      data: {
        label: (
          <div className="text-left space-y-0.5">
            <div className="font-mono text-[10px] text-indigo-300 truncate">
              {s.actionId}
            </div>
            <div className="text-xs font-semibold text-slate-100 truncate">
              {s.label}
            </div>
            <div className="text-[10px] text-slate-400">
              {s.isMandatory ? "Protected Gate" : "Editable"} · {s.dependsOn.length} dep(s)
            </div>
          </div>
        ),
      },
      style: {
        background: isSel ? "#1E293B" : "#111827",
        color: "#F8FAFC",
        border: `2px solid ${isSel ? "#8B5CF6" : s.isMandatory ? "#F59E0B" : "#6366F1"}`,
        borderRadius: "8px",
        padding: "8px 10px",
        width: 220,
      },
    };
  });

  const rfEdges: Edge[] = steps.flatMap((s) =>
    s.dependsOn.map((dep) => ({
      id: `${dep}->${s.stepKey}`,
      source: dep,
      target: s.stepKey,
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { stroke: "#6366F1" },
    }))
  );

  return (
    <div className="space-y-4 text-xs">
      {/* Draft Mode Banner */}
      <Card className={isEditableDraft ? "border-indigo-500/35" : "border-amber-500/40 bg-amber-500/5"}>
        <CardContent className="pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isEditableDraft ? "default" : "warning"}>
                {isEditableDraft
                  ? editingWorkflowId
                    ? `Editable Draft (${workflow?.code} · v${draftVersion})`
                    : "New Governed Visual Draft"
                  : `Immutable Workflow (${workflow?.code} · ${workflow?.status})`}
              </Badge>
              <span className="text-[11px] text-[var(--text-secondary)]">
                Visual edits are validated server-side against Zod, RBAC, DAG acyclicity, and approval locks before execution.
              </span>
            </div>
            {!isEditableDraft && workflow && (
              <p className="text-amber-200">
                Historical, running, failed, or completed executions cannot be modified in place. Clone it into a clean PLANNED draft to customize.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {workflow && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleCloneAsDraft}
                disabled={busy !== null}
              >
                <Copy className="h-3.5 w-3.5" />
                {busy === "cloning" ? "Cloning..." : "Clone as Draft"}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={startNewBlankDraft} disabled={busy !== null}>
              <Plus className="h-3.5 w-3.5" />
              New Blank Draft
            </Button>
          </div>
        </CardContent>
      </Card>

      {issues.length > 0 && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 space-y-1 text-red-200">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 text-red-400" />
            Server Graph Validation Blocked Draft ({issues.length} issue{issues.length > 1 ? "s" : ""})
          </div>
          {issues.map((iss, i) => (
            <div key={i}>• {iss}</div>
          ))}
        </div>
      )}

      {statusNotice && issues.length === 0 && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {optimizationPreview && (
        <div className="rounded-md border border-indigo-500/35 bg-indigo-500/5 p-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Validated &amp; Optimized ({optimizationPreview.algorithm}):</strong>{" "}
            {optimizationPreview.originalCount} → {optimizationPreview.optimizedCount} steps · Est. Cost{" "}
            {optimizationPreview.originalCost} → {optimizationPreview.optimizedCost} (-{optimizationPreview.costSavingsPct}%)
          </div>
          <span className="text-[10px] text-[var(--text-secondary)]">
            Bounded search cost only (not measured execution runtime). Mandatory approvals/verifications preserved.
          </span>
        </div>
      )}

      {/* Main 3-Column Visual Builder Grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* 1. Trusted Action Palette */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-sm">Trusted Action Palette</CardTitle>
            <CardDescription className="text-[11px]">
              Enabled &amp; authorized capabilities only ({filteredPalette.length})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <input
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
                aria-label="Filter trusted actions"
                placeholder="Search action..."
                className="h-7 w-full bg-transparent text-xs focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter action domain group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-[11px]"
            >
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g === "ALL" ? "All Domains" : g}
                </option>
              ))}
            </select>
            <div className="max-h-96 overflow-y-auto space-y-1.5 pr-1">
              {filteredPalette.map((item) => (
                <div
                  key={item.actionId}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-semibold text-indigo-300 truncate">
                      {item.actionId}
                    </span>
                    <Badge variant={item.approvalRequired ? "warning" : "secondary"} className="text-[9px]">
                      {item.riskLevel}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                    {item.description}
                  </p>
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      {item.group}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!isEditableDraft}
                      onClick={() => handleAddAction(item)}
                      className="h-6 px-2 text-[10px]"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      Add
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* 2. Interactive React Flow Draft Canvas */}
        <Card className="lg:col-span-6">
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm">Visual DAG Editor</CardTitle>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" onClick={resetLayout} className="h-7 text-[11px]">
                  <RotateCcw className="h-3 w-3" /> Reset Layout
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!isEditableDraft || steps.length === 0 || busy !== null}
                  onClick={handleValidateAndOptimize}
                  className="h-7 text-[11px]"
                >
                  <Cpu className="h-3 w-3" /> Validate &amp; Optimize
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!isEditableDraft || steps.length === 0 || busy !== null}
                  onClick={handleSaveDraft}
                  className="h-7 text-[11px]"
                >
                  <Save className="h-3 w-3" /> Save Draft
                </Button>
                <Button
                  size="sm"
                  disabled={!isEditableDraft || steps.length === 0 || busy !== null}
                  onClick={() => setConfirmExecuteOpen(true)}
                  className="h-7 text-[11px]"
                >
                  <Play className="h-3 w-3" /> Review &amp; Execute
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="draft-objective" className="text-[11px] font-medium text-[var(--text-secondary)]">
                Explicit Draft Business Objective (Required)
              </label>
              <Input
                id="draft-objective"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                disabled={!isEditableDraft}
                className="h-8 text-xs"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {confirmExecuteOpen && (
              <div className="rounded-md border border-indigo-500/40 bg-indigo-500/10 p-3 space-y-2">
                <div className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  Confirm Governed Execution
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Executing {steps.length} step(s) via the deterministic workflow engine. Server RBAC, mandatory approval pauses, idempotency keys, and independent verification remain enforced.
                </p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={handleReviewedExecute} disabled={busy !== null}>
                    Confirm &amp; Execute Workflow
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmExecuteOpen(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="h-[360px] w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[#090D16]">
              <ReactFlow
                nodes={rfNodes}
                edges={rfEdges}
                onNodeClick={(_e, node) => setSelectedKey(node.id)}
                onConnect={isEditableDraft ? handleConnect : undefined}
                onNodeDragStop={(_e, node) => {
                  setSteps((prev) =>
                    prev.map((s) =>
                      s.stepKey === node.id ? { ...s, position: node.position } : s
                    )
                  );
                }}
                fitView
                proOptions={{ hideAttribution: true }}
              >
                <Background color="#263244" gap={20} />
                <Controls />
              </ReactFlow>
            </div>
          </CardContent>
        </Card>

        {/* 3. Node Parameter & Dependency Editor */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-sm">Node Parameter Editor</CardTitle>
            <CardDescription className="text-[11px]">
              {selectedStep
                ? `${selectedStep.stepKey} (${selectedStep.actionId})`
                : "Select a node to inspect or edit"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {selectedStep ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={selectedStep.isMandatory ? "warning" : "secondary"}>
                    {selectedStep.isMandatory ? "Governance Protected" : "Optional Step"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!isEditableDraft}
                    onClick={() => handleRemoveStep(selectedStep)}
                    className="h-6 px-2 text-red-400 hover:text-red-300"
                  >
                    {selectedStep.isMandatory ? (
                      <Lock className="h-3 w-3 mr-1" />
                    ) : (
                      <Trash2 className="h-3 w-3 mr-1" />
                    )}
                    Remove
                  </Button>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium">Step Label</label>
                  <Input
                    value={selectedStep.label}
                    disabled={!isEditableDraft}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s) =>
                          s.stepKey === selectedStep.stepKey
                            ? { ...s, label: e.target.value }
                            : s
                        )
                      )
                    }
                    className="h-7 text-xs"
                  />
                </div>

                {/* Schema-driven Parameters */}
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                    Validated Parameters
                  </div>
                  {(selectedActionMeta?.paramsSchema ?? []).length === 0 ? (
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      No additional input parameters required.
                    </div>
                  ) : (
                    (selectedActionMeta?.paramsSchema ?? []).map((param) => {
                      const val = selectedStep.params[param.name];
                      return (
                        <div key={param.name} className="space-y-1">
                          <label className="text-[11px] font-mono">
                            {param.name} {param.required ? "*" : ""}
                          </label>
                          {param.type === "enum" && param.enumValues ? (
                            <select
                              value={String(val ?? param.enumValues[0])}
                              disabled={!isEditableDraft}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((s) =>
                                    s.stepKey === selectedStep.stepKey
                                      ? {
                                          ...s,
                                          params: { ...s.params, [param.name]: e.target.value },
                                        }
                                      : s
                                  )
                                )
                              }
                              className="h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
                            >
                              {param.enumValues.map((ev) => (
                                <option key={ev} value={ev}>
                                  {ev}
                                </option>
                              ))}
                            </select>
                          ) : param.type === "boolean" ? (
                            <label className="flex items-center gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={Boolean(val)}
                                disabled={!isEditableDraft}
                                onChange={(e) =>
                                  setSteps((prev) =>
                                    prev.map((s) =>
                                      s.stepKey === selectedStep.stepKey
                                        ? {
                                            ...s,
                                            params: {
                                              ...s.params,
                                              [param.name]: e.target.checked,
                                            },
                                          }
                                        : s
                                    )
                                  )
                                }
                              />
                              Enabled
                            </label>
                          ) : param.type === "number" ? (
                            <Input
                              type="number"
                              disabled={!isEditableDraft}
                              value={val !== undefined ? String(val) : ""}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((s) =>
                                    s.stepKey === selectedStep.stepKey
                                      ? {
                                          ...s,
                                          params: {
                                            ...s.params,
                                            [param.name]:
                                              e.target.value === ""
                                                ? undefined
                                                : Number(e.target.value),
                                          },
                                        }
                                      : s
                                  )
                                )
                              }
                              className="h-7 text-xs"
                            />
                          ) : (
                            <Input
                              disabled={!isEditableDraft}
                              value={
                                typeof val === "string"
                                  ? val
                                  : val !== undefined
                                  ? JSON.stringify(val)
                                  : ""
                              }
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((s) =>
                                    s.stepKey === selectedStep.stepKey
                                      ? {
                                          ...s,
                                          params: { ...s.params, [param.name]: e.target.value },
                                        }
                                      : s
                                  )
                                )
                              }
                              className="h-7 text-xs font-mono"
                            />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Keyboard-accessible Dependency Editor */}
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                    Upstream Dependencies
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {steps
                      .filter((other) => other.stepKey !== selectedStep.stepKey)
                      .map((other) => {
                        const checked = selectedStep.dependsOn.includes(other.stepKey);
                        return (
                          <label
                            key={other.stepKey}
                            className="flex items-center gap-2 text-[11px] font-mono cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!isEditableDraft}
                              onChange={(e) => {
                                setSteps((prev) =>
                                  prev.map((s) => {
                                    if (s.stepKey !== selectedStep.stepKey) return s;
                                    const nextDeps = e.target.checked
                                      ? [...s.dependsOn, other.stepKey]
                                      : s.dependsOn.filter((d) => d !== other.stepKey);
                                    return { ...s, dependsOn: nextDeps };
                                  })
                                );
                                setOptimizationPreview(null);
                              }}
                            />
                            <span className="truncate">{other.stepKey}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              </>
            ) : (
              <p className="text-[var(--text-secondary)]">
                Add a trusted action or select an existing node on the canvas.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Gauge,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  Timer,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader } from "@/components/shared/page-header";
import { MetricCard } from "@/components/shared/metric-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { CardSkeleton, ErrorState } from "@/components/shared/state-blocks";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAppStore } from "@/store/use-app-store";
import type {
  IntentRunTelemetryRecord,
  PerfTaskKey,
  TaskComparisonRow,
} from "@/lib/services/performance.service";
import type { PersistedWorkflowView } from "@/lib/workflow/types";
import type { SimulationConfig } from "@/lib/workflow/recovery";

interface PerfLabApiResponse {
  comparisons: TaskComparisonRow[];
  recentRuns: IntentRunTelemetryRecord[];
  metricRowsCount: number;
  aggregateStats: {
    measuredRunsCount: number;
    measuredBaselinesCount: number;
    avgIntentExecutionMs: number | null;
    avgVerificationMs: number | null;
    totalStepsSaved: number;
    recoverySuccessCount: number;
  };
  dataSource: string;
}

export default function PerformanceLabPage() {
  const session = useAppStore((s) => s.session);
  const isAdmin = session?.role === "ADMINISTRATOR";

  const [selectedAction, setSelectedAction] = useState("analytics.compareRevenue");
  const [simRunning, setSimRunning] = useState(false);
  const [simResultWf, setSimResultWf] = useState<PersistedWorkflowView | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  // Manual baseline instrumentation state
  const [taskKey, setTaskKey] = useState<PerfTaskKey>("payment_failure_audit_7d");
  const [manualMs, setManualMs] = useState("18500");
  const [manualInteractions, setManualInteractions] = useState("14");
  const [manualNavs, setManualNavs] = useState("5");
  const [manualApiReqs, setManualApiReqs] = useState("9");
  const [manualNotes, setManualNotes] = useState("Measured manual multi-page click-through");
  const [stopwatchStart, setStopwatchStart] = useState<number | null>(null);
  const [savingBaseline, setSavingBaseline] = useState(false);

  const {
    data: perfData,
    loading,
    error,
    refetch,
  } = useApiQuery<PerfLabApiResponse>("/api/performance");

  const { data: simMeta, refetch: refetchSim } = useApiQuery<{
    config: SimulationConfig;
    simulatableActions: string[];
    canConfigure: boolean;
  }>("/api/recovery/simulate");

  const handleToggleGlobalSim = async () => {
    setSimError(null);
    const nextEnabled = !simMeta?.config.enabled;
    const res = await fetch("/api/recovery/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "configure",
        enabled: nextEnabled,
        targetActionKey: selectedAction,
      }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      setSimError(payload.error || "Unable to configure simulation.");
      return;
    }
    refetchSim();
  };

  const handleRunRecoveryDemo = async () => {
    setSimRunning(true);
    setSimError(null);
    try {
      const res = await fetch("/api/recovery/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "run_demo",
          targetActionKey: selectedAction,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSimError(payload.error || "Simulation demo failed.");
        return;
      }
      setSimResultWf(payload.workflow as PersistedWorkflowView);
      refetch();
    } finally {
      setSimRunning(false);
    }
  };

  const handleRecordBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBaseline(true);
    try {
      const res = await fetch("/api/performance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskKey,
          manualCompletionMs: Number(manualMs) || 1000,
          manualInteractions: Number(manualInteractions) || 1,
          manualNavTransitions: Number(manualNavs) || 0,
          manualApiRequests: Number(manualApiReqs) || 1,
          notes: manualNotes,
        }),
      });
      if (res.ok) {
        refetch();
      }
    } finally {
      setSavingBaseline(false);
    }
  };

  const chartData = (perfData?.comparisons ?? []).map((c) => ({
    name: c.taskKey.split("_").slice(0, 2).join(" "),
    manualMs: c.manualBaseline?.manualCompletionMs ?? 0,
    intentMs: c.latestIntentRun?.intentCompletionMs ?? 0,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Lab & Controlled Recovery Simulator"
        description="Measure actual manual baselines vs. executed intent workflows and exercise dev/demo controlled analytics fault recovery against real PostgreSQL records."
        phaseBadge="Phase 6 · Real Instrumentation & Recovery Lab"
        actions={
          <Button size="sm" variant="outline" onClick={refetch}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Telemetry
          </Button>
        }
      />

      {error && <ErrorState description={error} onRetry={refetch} />}

      {/* Summary Telemetry Cards (Strict Measured Values — zero invented constants) */}
      {loading && !perfData ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Measured Intent Runs"
            value={String(perfData?.aggregateStats.measuredRunsCount ?? 0)}
            icon={Gauge}
            subtext={`${perfData?.metricRowsCount ?? 0} PostgreSQL metric rows`}
          />
          <MetricCard
            label="Avg Engine Runtime"
            value={
              perfData?.aggregateStats.avgIntentExecutionMs !== null &&
              perfData?.aggregateStats.avgIntentExecutionMs !== undefined
                ? `${perfData.aggregateStats.avgIntentExecutionMs} ms`
                : "No runs recorded"
            }
            icon={Clock}
            subtext="Execution + verify + recovery (excludes approval wait)"
          />
          <MetricCard
            label="Optimizer Steps Saved"
            value={String(perfData?.aggregateStats.totalStepsSaved ?? 0)}
            icon={Activity}
            subtext="Pruned candidate hops across runs"
          />
          <MetricCard
            label="Verified Recoveries"
            value={String(perfData?.aggregateStats.recoverySuccessCount ?? 0)}
            icon={ShieldCheck}
            subtext="Completed via fallback/reconciliation"
          />
        </div>
      )}

      {/* Controlled Dev/Demo Failure Simulation Panel */}
      <Card className="border-amber-500/30">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                Controlled Analytics Failure Simulation (Dev / Demo Only)
              </CardTitle>
              <CardDescription className="text-xs">
                Triggers a controlled failure in a read-only analytics action, classifies the failure, executes an authorized PostgreSQL fallback, generates a verified report, and records the recovery trace.
              </CardDescription>
            </div>
            <Badge variant={simMeta?.config.enabled ? "warning" : "secondary"}>
              {simMeta?.config.enabled
                ? `Active Fault: ${simMeta.config.targetActionKey}`
                : "Primary Healthy"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
              disabled={!isAdmin || simRunning}
              className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 text-xs"
            >
              {(simMeta?.simulatableActions ?? ["analytics.compareRevenue"]).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            {isAdmin ? (
              <>
                <Button
                  size="sm"
                  onClick={handleRunRecoveryDemo}
                  disabled={simRunning || !simMeta?.config.allowedInEnvironment}
                >
                  <Play className="h-3.5 w-3.5" />
                  {simRunning
                    ? "Running Fault & Fallback Recovery..."
                    : "Run Controlled Fault -> Fallback Demo"}
                </Button>
                <Button
                  size="sm"
                  variant={simMeta?.config.enabled ? "destructive" : "outline"}
                  onClick={handleToggleGlobalSim}
                  disabled={simRunning || !simMeta?.config.allowedInEnvironment}
                >
                  {simMeta?.config.enabled
                    ? "Disable Global Fault"
                    : "Enable Global Fault Toggle"}
                </Button>
              </>
            ) : (
              <Badge variant="secondary" className="gap-1 text-amber-300">
                <Lock className="h-3 w-3" />
                Administrator role required for fault simulation
              </Badge>
            )}
          </div>

          {simError && (
            <div className="rounded border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-200">
              {simError}
            </div>
          )}

          {simResultWf && (
            <div className="rounded border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span className="font-semibold">
                    {simResultWf.code} · {simResultWf.status} (Verified: {String(simResultWf.verified)})
                  </span>
                </div>
                <Link
                  href={`/workflow-studio?workflowId=${encodeURIComponent(simResultWf.id)}`}
                  className="text-indigo-300 hover:underline font-medium"
                >
                  Inspect Full DAG &amp; Verification -&gt;
                </Link>
              </div>
              <div className="space-y-1 font-mono text-[11px]">
                {(simResultWf.recoveryHistory ?? []).map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 text-amber-200"
                  >
                    [{rec.classification}] {rec.strategy} -&gt; {rec.fallbackAction ?? rec.actionKey}: {rec.message}
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Manual Baseline Recording + Comparison Chart */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Timer className="h-4 w-4 text-[var(--accent-primary)]" />
              Record Manual Navigation Baseline
            </CardTitle>
            <CardDescription className="text-xs">
              Time a manual workflow with the stopwatch or enter measured manual clicks, route hops, and requests. Negative improvements are reported honestly.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRecordBaseline} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-[var(--text-secondary)]">Comparable Task</label>
                <select
                  value={taskKey}
                  onChange={(e) => setTaskKey(e.target.value as PerfTaskKey)}
                  className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
                >
                  {(perfData?.comparisons ?? []).map((c) => (
                    <option key={c.taskKey} value={c.taskKey}>
                      {c.taskLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (stopwatchStart === null) {
                      setStopwatchStart(Date.now());
                    } else {
                      setManualMs(String(Math.max(50, Date.now() - stopwatchStart)));
                      setStopwatchStart(null);
                    }
                  }}
                >
                  {stopwatchStart === null ? "Start Manual Timer" : "Stop Timer & Fill ms"}
                </Button>
                {stopwatchStart !== null && (
                  <span className="text-amber-300 font-mono text-[11px]">
                    Timing manual workflow...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[var(--text-secondary)]">Manual Time (ms)</label>
                  <Input
                    type="number"
                    value={manualMs}
                    onChange={(e) => setManualMs(e.target.value)}
                    min={1}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[var(--text-secondary)]">User Interactions</label>
                  <Input
                    type="number"
                    value={manualInteractions}
                    onChange={(e) => setManualInteractions(e.target.value)}
                    min={1}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[var(--text-secondary)]">Nav Transitions</label>
                  <Input
                    type="number"
                    value={manualNavs}
                    onChange={(e) => setManualNavs(e.target.value)}
                    min={0}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[var(--text-secondary)]">API Requests</label>
                  <Input
                    type="number"
                    value={manualApiReqs}
                    onChange={(e) => setManualApiReqs(e.target.value)}
                    min={1}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <Input
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Measurement notes..."
                className="h-8 text-xs"
              />
              <Button type="submit" size="sm" disabled={savingBaseline} className="w-full">
                {savingBaseline ? "Saving..." : "Save Measured Manual Baseline"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-sm">
              Measured Manual Baseline vs. Intent Completion Time (ms)
            </CardTitle>
            <CardDescription className="text-xs">
              Zero values indicate &quot;Baseline not recorded&quot; or &quot;No executed run yet&quot; — never fabricated.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263244" />
                <XAxis dataKey="name" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#111827",
                    borderColor: "#263244",
                    fontSize: "12px",
                  }}
                />
                <Legend />
                <Bar dataKey="manualMs" name="Manual Baseline (ms)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="intentMs" name="Measured Intent E2E (ms)" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Task Comparison Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Comparable Objective Benchmarks (Measured vs Estimated)</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <th className="py-2 px-2 text-left">Task Scope</th>
                <th className="py-2 px-2 text-right">Manual Baseline</th>
                <th className="py-2 px-2 text-right">Workflow Telemetry Breakdown</th>
                <th className="py-2 px-2 text-right">Time Delta %</th>
                <th className="py-2 px-2 text-right">Steps (Orig -&gt; Opt)</th>
                <th className="py-2 px-2 text-right">Est. Optimizer Cost</th>
                <th className="py-2 px-2 text-left">Latest Workflow Outcome</th>
              </tr>
            </thead>
            <tbody>
              {(perfData?.comparisons ?? []).map((row) => (
                <tr key={row.taskKey} className="border-b border-[var(--border-subtle)]/60">
                  <td className="py-2.5 px-2 font-medium">{row.taskLabel}</td>
                  <td className="py-2.5 px-2 text-right font-mono">
                    {row.baselineRecorded && row.manualBaseline
                      ? `${row.manualBaseline.manualCompletionMs}ms (${row.manualBaseline.manualInteractions} clicks)`
                      : "Baseline not recorded"}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono">
                    {row.latestIntentRun ? (
                      <div className="space-y-0.5">
                        <div>
                          run:{row.latestIntentRun.intentCompletionMs}ms (exec:
                          {row.latestIntentRun.executionMs}ms, v:
                          {row.latestIntentRun.verificationMs}ms, r:
                          {row.latestIntentRun.recoveryMs}ms)
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          ai:{row.latestIntentRun.geminiLatencyMs}ms · plan:
                          {row.latestIntentRun.planningMs}ms
                          {typeof row.latestIntentRun.approvalWaitMs === "number" &&
                          row.latestIntentRun.approvalWaitMs > 0
                            ? ` · wait:${row.latestIntentRun.approvalWaitMs}ms`
                            : ""}
                        </div>
                      </div>
                    ) : (
                      "No measured run"
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-2 text-right font-mono font-semibold ${
                      row.timeImprovementPct === null
                        ? "text-[var(--text-secondary)]"
                        : row.timeImprovementPct >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {row.latestIntentRun && row.latestIntentRun.outcome !== "COMPLETED"
                      ? "Paused (incomplete)"
                      : row.timeImprovementPct === null
                      ? "—"
                      : `${row.timeImprovementPct >= 0 ? "+" : ""}${row.timeImprovementPct}%`}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono">
                    {row.latestIntentRun
                      ? `${row.latestIntentRun.originalSteps} -> ${row.latestIntentRun.optimizedSteps}`
                      : "—"}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-[var(--text-secondary)]">
                    {row.latestIntentRun
                      ? `${row.latestIntentRun.estimatedOriginalCost} -> ${row.latestIntentRun.estimatedOptimizedCost}`
                      : "—"}
                  </td>
                  <td className="py-2.5 px-2">
                    {row.latestIntentRun ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={row.latestIntentRun.outcome} />
                        <Link
                          href={`/workflow-studio?workflowId=${encodeURIComponent(
                            row.latestIntentRun.workflowId
                          )}`}
                          className="font-mono text-[11px] text-indigo-300 hover:underline"
                        >
                          {row.latestIntentRun.workflowCode}
                        </Link>
                      </div>
                    ) : (
                      <span className="text-[var(--text-secondary)]">Pending</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

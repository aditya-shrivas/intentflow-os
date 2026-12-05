"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FlaskConical,
  GitCompare,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Workflow,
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCompactPaise, formatPaise } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import type {
  PaymentSimulationResult,
  ProcurementSimulationResult,
  SupplierStrategy,
  WorkflowImpactSimulationResult,
} from "@/lib/services/simulator.service";

type SimMode = "procurement" | "payments" | "workflow_impact";

interface ComparisonResponse {
  mode: "compare_procurement";
  snapshotTimestamp: string;
  scenarioA: ProcurementSimulationResult;
  scenarioB: ProcurementSimulationResult;
  deltas: {
    estimatedCostDiffPaise: number;
    coveredSkuDiff: number;
    excludedSkuDiff: number;
    coveredShortageUnitsDiff: number;
    avgLeadTimeDiffDays: number;
    budgetUtilizationDiffPct: number;
  };
}

export default function SimulatorPage() {
  const router = useRouter();
  const selectedInventoryIds = useAppStore((s) => s.selectedInventoryIds);
  const setActiveWorkflowId = useAppStore((s) => s.setActiveWorkflowId);

  const [mode, setMode] = useState<SimMode>("procurement");
  const [compareEnabled, setCompareEnabled] = useState(false);

  // Scenario A procurement controls
  const [horizonDays, setHorizonDays] = useState(7);
  const [maxBudgetInr, setMaxBudgetInr] = useState(500_000);
  const [safetyPct, setSafetyPct] = useState(100);
  const [maxLeadTimeDays, setMaxLeadTimeDays] = useState<string>("");
  const [strategy, setStrategy] = useState<SupplierStrategy>("balanced");

  // Scenario B controls
  const [horizonDaysB, setHorizonDaysB] = useState(14);
  const [maxBudgetInrB, setMaxBudgetInrB] = useState(1_200_000);
  const [strategyB, setStrategyB] = useState<SupplierStrategy>("shortest_lead_time");

  // Payment simulation controls
  const [payWindowDays, setPayWindowDays] = useState(7);
  const [payMinInr, setPayMinInr] = useState("");
  const [payMaxInr, setPayMaxInr] = useState("");
  const [payGateway, setPayGateway] = useState("ALL");
  const [payCause, setPayCause] = useState("ALL");

  // Workflow impact preview controls
  const [impactDomain, setImpactDomain] = useState<
    "procurement" | "payments" | "revenue" | "support"
  >("procurement");
  const [impactObjective, setImpactObjective] = useState(
    "Identify products likely to run out of stock in the next 7 days, compare suppliers, draft POs and request approval."
  );

  // Results state
  const [loading, setLoading] = useState(false);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [driftWarnings, setDriftWarnings] = useState<string[]>([]);
  const [procResult, setProcResult] = useState<ProcurementSimulationResult | null>(null);
  const [compareResult, setCompareResult] = useState<ComparisonResponse | null>(null);
  const [payResult, setPayResult] = useState<PaymentSimulationResult | null>(null);
  const [impactResult, setImpactResult] =
    useState<WorkflowImpactSimulationResult | null>(null);

  // Sync URL ?mode= on mount cleanly
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const m = sp.get("mode");
    if (m === "payments" || m === "workflow_impact" || m === "procurement") {
      const t = setTimeout(() => setMode(m), 0);
      return () => clearTimeout(t);
    }
  }, []);

  const runSimulation = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const parsedLead =
        maxLeadTimeDays.trim() !== "" ? Number(maxLeadTimeDays) : undefined;
      const baseProcParams = {
        horizonDays,
        maxBudgetInr,
        safetyStockMultiplierPct: safetyPct,
        ...(parsedLead && Number.isFinite(parsedLead) ? { maxLeadTimeDays: parsedLead } : {}),
        selectedProductIds: selectedInventoryIds,
        strategy,
      };

      const body =
        mode === "procurement"
          ? compareEnabled
            ? {
                mode: "compare_procurement",
                scenarioA: baseProcParams,
                scenarioB: {
                  ...baseProcParams,
                  horizonDays: horizonDaysB,
                  maxBudgetInr: maxBudgetInrB,
                  strategy: strategyB,
                },
              }
            : {
                mode: "procurement",
                params: baseProcParams,
              }
          : mode === "payments"
          ? {
              mode: "payments",
              params: {
                windowDays: payWindowDays,
                ...(payMinInr.trim() ? { minAmountInr: Number(payMinInr) } : {}),
                ...(payMaxInr.trim() ? { maxAmountInr: Number(payMaxInr) } : {}),
                gateway: payGateway,
                failureCategory: payCause,
              },
            }
          : {
              mode: "workflow_impact",
              params: {
                domain: impactDomain,
                objective: impactObjective,
                horizonDays,
                maxBudgetInr,
                selectedRecordIds: selectedInventoryIds,
              },
            };

      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || `Simulation failed (${res.status})`);
        return;
      }

      if (payload.mode === "compare_procurement") {
        setCompareResult(payload as ComparisonResponse);
        setProcResult((payload as ComparisonResponse).scenarioA);
      } else if (payload.mode === "procurement") {
        setProcResult(payload as ProcurementSimulationResult);
        setCompareResult(null);
      } else if (payload.mode === "payments") {
        setPayResult(payload as PaymentSimulationResult);
      } else if (payload.mode === "workflow_impact") {
        setImpactResult(payload as WorkflowImpactSimulationResult);
      }
    } finally {
      setLoading(false);
    }
  }, [
    mode,
    compareEnabled,
    horizonDays,
    maxBudgetInr,
    safetyPct,
    maxLeadTimeDays,
    selectedInventoryIds,
    strategy,
    horizonDaysB,
    maxBudgetInrB,
    strategyB,
    payWindowDays,
    payMinInr,
    payMaxInr,
    payGateway,
    payCause,
    impactDomain,
    impactObjective,
  ]);

  // Debounced deterministic recalculation (no Gemini calls!)
  useEffect(() => {
    const timer = setTimeout(() => {
      void runSimulation();
    }, 300);
    return () => clearTimeout(timer);
  }, [runSimulation]);

  const handleConvertToWorkflow = async () => {
    if (mode === "workflow_impact") return;
    setConverting(true);
    setError(null);
    setDriftWarnings([]);
    try {
      const parsedLead =
        maxLeadTimeDays.trim() !== "" ? Number(maxLeadTimeDays) : undefined;
      const res = await fetch("/api/simulator/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "procurement"
            ? {
                mode: "procurement",
                procurement: {
                  horizonDays,
                  maxBudgetInr,
                  safetyStockMultiplierPct: safetyPct,
                  ...(parsedLead && Number.isFinite(parsedLead)
                    ? { maxLeadTimeDays: parsedLead }
                    : {}),
                  selectedProductIds: selectedInventoryIds,
                  strategy,
                },
                snapshotTimestamp: procResult?.snapshotTimestamp,
                expectedCoveredCount: procResult?.summary.coveredSkuCount,
                expectedCostPaise: procResult?.summary.estimatedTotalCostPaise,
              }
            : {
                mode: "payments",
                payments: {
                  windowDays: payWindowDays,
                  ...(payMinInr.trim() ? { minAmountInr: Number(payMinInr) } : {}),
                  ...(payMaxInr.trim() ? { maxAmountInr: Number(payMaxInr) } : {}),
                  gateway: payGateway,
                  failureCategory: payCause,
                },
              }
        ),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || `Workflow conversion blocked (${res.status})`);
        return;
      }
      if (Array.isArray(payload.driftWarnings) && payload.driftWarnings.length > 0) {
        setDriftWarnings(payload.driftWarnings);
      }
      setActiveWorkflowId(payload.workflow.id);
      router.push(`/workflow-studio?workflowId=${encodeURIComponent(payload.workflow.id)}`);
    } finally {
      setConverting(false);
    }
  };

  const chartData =
    procResult?.supplierBreakdown.slice(0, 6).map((s) => ({
      name: s.supplierName.split(" ").slice(0, 2).join(" "),
      costRupees: Math.round(s.estimatedCostPaise / 100),
      units: s.totalUnits,
    })) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interactive What-If Simulation Center"
        description="Explore budget, stockout horizon, supplier strategy, and payment failure scenarios over real PostgreSQL data with zero business mutations."
        phaseBadge="Read-Only Preview · No Business Mutations"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={runSimulation} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Recalculate
            </Button>
            {(mode === "procurement" || mode === "payments") && (
              <Button
                size="sm"
                onClick={handleConvertToWorkflow}
                disabled={
                  converting ||
                  (mode === "procurement" &&
                    procResult !== null &&
                    !procResult.userAuthorizedForConversion) ||
                  (mode === "payments" &&
                    payResult !== null &&
                    !payResult.userAuthorizedForReportWorkflow)
                }
              >
                <Workflow className="h-3.5 w-3.5" />
                {converting ? "Revalidating & Planning..." : "Create Reviewed Workflow"}
              </Button>
            )}
          </div>
        }
      />

      {/* Explicit Non-Execution Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-amber-200">
          <FlaskConical className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            <strong>Preview Only:</strong> Simulations never create POs, modify inventory, persist reports, send notifications, or bypass approvals.
          </span>
        </div>
        <Tabs value={mode} onValueChange={(v) => setMode(v as SimMode)} className="w-full sm:w-auto max-w-full">
          <TabsList className="flex flex-wrap sm:inline-flex h-auto w-full sm:w-auto gap-1 justify-start">
            <TabsTrigger value="procurement">Procurement &amp; Inventory</TabsTrigger>
            <TabsTrigger value="payments">Payment Failure Analysis</TabsTrigger>
            <TabsTrigger value="workflow_impact">Workflow Impact Preview</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {driftWarnings.length > 0 && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
          <div className="font-semibold">Live Database Drift Revalidated:</div>
          {driftWarnings.map((w, idx) => (
            <div key={idx}>{w}</div>
          ))}
        </div>
      )}

      {/* MODE 1: PROCUREMENT & INVENTORY */}
      {mode === "procurement" && (
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Procurement &amp; Stockout Scenario Parameters</CardTitle>
                <CardDescription>
                  Adjust horizon, budget, safety buffer, lead-time constraint, and deterministic supplier strategy.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant={compareEnabled ? "default" : "outline"}
                onClick={() => setCompareEnabled((prev) => !prev)}
              >
                <GitCompare className="h-3.5 w-3.5" />
                {compareEnabled ? "Comparing Scenario A vs B" : "Compare Scenario A vs B"}
              </Button>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 text-xs">
              <div className="space-y-1.5">
                <label htmlFor="sim-horizon" className="font-medium">
                  Horizon: {horizonDays} days (1–30)
                </label>
                <input
                  id="sim-horizon"
                  type="range"
                  min={1}
                  max={30}
                  value={horizonDays}
                  onChange={(e) => setHorizonDays(Number(e.target.value))}
                  className="w-full accent-indigo-500"
                />
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={horizonDays}
                  onChange={(e) =>
                    setHorizonDays(Math.min(30, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="h-7 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sim-budget" className="font-medium">
                  Max Budget: ₹{maxBudgetInr.toLocaleString("en-IN")}
                </label>
                <input
                  id="sim-budget"
                  type="range"
                  min={50_000}
                  max={5_000_000}
                  step={50_000}
                  value={maxBudgetInr}
                  onChange={(e) => setMaxBudgetInr(Number(e.target.value))}
                  className="w-full accent-indigo-500"
                />
                <Input
                  type="number"
                  min={0}
                  step={10_000}
                  value={maxBudgetInr}
                  onChange={(e) => setMaxBudgetInr(Math.max(0, Number(e.target.value) || 0))}
                  className="h-7 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sim-safety" className="font-medium">
                  Safety Stock Scale: {safetyPct}%
                </label>
                <input
                  id="sim-safety"
                  type="range"
                  min={0}
                  max={200}
                  step={10}
                  value={safetyPct}
                  onChange={(e) => setSafetyPct(Number(e.target.value))}
                  className="w-full accent-indigo-500"
                />
                <span className="text-[10px] text-[var(--text-secondary)]">
                  0% disables safety buffer
                </span>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sim-lead" className="font-medium">
                  Max Lead Time (days)
                </label>
                <Input
                  id="sim-lead"
                  type="number"
                  min={1}
                  max={60}
                  placeholder="Any lead time"
                  value={maxLeadTimeDays}
                  onChange={(e) => setMaxLeadTimeDays(e.target.value)}
                  className="h-8 text-xs"
                />
                <span className="text-[10px] text-[var(--text-secondary)]">
                  {selectedInventoryIds.length > 0
                    ? `${selectedInventoryIds.length} Inventory SKUs scoped`
                    : "All at-risk SKUs scoped"}
                </span>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sim-strategy" className="font-medium">
                  Supplier Strategy
                </label>
                <select
                  id="sim-strategy"
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value as SupplierStrategy)}
                  className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
                >
                  <option value="balanced">Balanced (Cost + Speed + Reliability)</option>
                  <option value="lowest_cost">Lowest Cost First</option>
                  <option value="shortest_lead_time">Shortest Lead Time First</option>
                </select>
              </div>
            </CardContent>
          </Card>

          {/* Scenario B Comparison Controls */}
          {compareEnabled && (
            <Card className="border-violet-500/35">
              <CardHeader>
                <CardTitle className="text-sm">Scenario B Controls (Side-by-Side Comparison)</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-3 text-xs">
                <div className="space-y-1">
                  <label htmlFor="sim-h-b" className="font-medium">Scenario B Horizon (days)</label>
                  <Input
                    id="sim-h-b"
                    type="number"
                    min={1}
                    max={30}
                    value={horizonDaysB}
                    onChange={(e) =>
                      setHorizonDaysB(Math.min(30, Math.max(1, Number(e.target.value) || 1)))
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="sim-b-b" className="font-medium">Scenario B Max Budget (INR)</label>
                  <Input
                    id="sim-b-b"
                    type="number"
                    min={0}
                    step={50_000}
                    value={maxBudgetInrB}
                    onChange={(e) => setMaxBudgetInrB(Math.max(0, Number(e.target.value) || 0))}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="sim-s-b" className="font-medium">Scenario B Strategy</label>
                  <select
                    id="sim-s-b"
                    value={strategyB}
                    onChange={(e) => setStrategyB(e.target.value as SupplierStrategy)}
                    className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
                  >
                    <option value="lowest_cost">Lowest Cost First</option>
                    <option value="shortest_lead_time">Shortest Lead Time First</option>
                    <option value="balanced">Balanced</option>
                  </select>
                </div>
              </CardContent>
            </Card>
          )}

          {compareResult && (
            <Card className="border-indigo-500/30 bg-indigo-500/5">
              <CardHeader>
                <CardTitle className="text-sm">Scenario A vs. Scenario B Delta (Same DB Snapshot)</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-4 text-xs">
                <div>
                  <div className="text-[var(--text-secondary)]">Cost Difference (B − A)</div>
                  <div className="font-mono text-sm font-semibold">
                    {compareResult.deltas.estimatedCostDiffPaise >= 0 ? "+" : ""}
                    {formatPaise(compareResult.deltas.estimatedCostDiffPaise)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-secondary)]">Covered SKUs (A vs B)</div>
                  <div className="font-mono text-sm font-semibold">
                    {compareResult.scenarioA.summary.coveredSkuCount} vs{" "}
                    {compareResult.scenarioB.summary.coveredSkuCount} (
                    {compareResult.deltas.coveredSkuDiff >= 0 ? "+" : ""}
                    {compareResult.deltas.coveredSkuDiff})
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-secondary)]">Avg Lead Time Shift</div>
                  <div className="font-mono text-sm font-semibold">
                    {compareResult.deltas.avgLeadTimeDiffDays >= 0 ? "+" : ""}
                    {compareResult.deltas.avgLeadTimeDiffDays} days
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-secondary)]">Budget Utilization Shift</div>
                  <div className="font-mono text-sm font-semibold">
                    {compareResult.scenarioA.summary.budgetUtilizationPct}% →{" "}
                    {compareResult.scenarioB.summary.budgetUtilizationPct}%
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {procResult && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                  label="Covered vs At-Risk SKUs"
                  value={`${procResult.summary.coveredSkuCount} / ${procResult.summary.atRiskSkuCount}`}
                  delta={`${procResult.summary.excludedSkuCount} excluded`}
                  trend={procResult.summary.excludedSkuCount === 0 ? "up" : "down"}
                  icon={CheckCircle2}
                  subtext={`${procResult.summary.coveredShortageUnits}/${procResult.summary.totalForecastShortageUnits} shortage units`}
                />
                <MetricCard
                  label="Estimated Procurement Cost"
                  value={formatCompactPaise(procResult.summary.estimatedTotalCostPaise)}
                  delta={`${procResult.summary.budgetUtilizationPct}% of budget`}
                  trend="neutral"
                  icon={BarChart3}
                  subtext={`Remaining: ${formatCompactPaise(procResult.summary.remainingBudgetPaise)}`}
                />
                <MetricCard
                  label="Supplier Lead Time"
                  value={`${procResult.summary.avgLeadTimeDays}d avg`}
                  delta={`Max ${procResult.summary.maxLeadTimeDays}d`}
                  trend="neutral"
                  icon={Workflow}
                  subtext={`${procResult.summary.eligibleSuppliersUsed} supplier(s)`}
                />
                <Card className="p-4 flex flex-col justify-between text-xs">
                  <div className="font-semibold flex items-center gap-1.5">
                    {procResult.userAuthorizedForConversion ? (
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Lock className="h-4 w-4 text-amber-400" />
                    )}
                    Conversion Governance
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Required: {procResult.requiredPermissions.join(", ")} · Drafts remain pending Manager approval (no auto-submission).
                  </div>
                </Card>
              </div>

              {chartData.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm">Supplier Allocation Breakdown (Simulated Spend in INR)</CardTitle>
                  </CardHeader>
                  <CardContent className="h-64">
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
                        <Bar dataKey="costRupees" name="Estimated Spend (₹)" fill="#6366F1" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="units" name="Order Units" fill="#22C55E" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">SKU Coverage, Constraints &amp; Chosen Suppliers</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        <th className="py-2 px-2 text-left">SKU</th>
                        <th className="py-2 px-2 text-right">Stock / Runway</th>
                        <th className="py-2 px-2 text-right">Shortage</th>
                        <th className="py-2 px-2 text-right">Order Qty</th>
                        <th className="py-2 px-2 text-left">Chosen Supplier</th>
                        <th className="py-2 px-2 text-right">Est. Line Cost</th>
                        <th className="py-2 px-2 text-left">Coverage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {procResult.skuDecisions.slice(0, 20).map((row) => (
                        <tr key={row.productId} className="border-b border-[var(--border-subtle)]/60">
                          <td className="py-2 px-2 font-mono">{row.sku}</td>
                          <td className="py-2 px-2 text-right font-mono">
                            {row.currentStock} ({row.daysUntilStockout}d)
                          </td>
                          <td className="py-2 px-2 text-right font-mono">{row.forecastShortageQty}</td>
                          <td className="py-2 px-2 text-right font-mono">{row.suggestedOrderQty}</td>
                          <td className="py-2 px-2">
                            {row.chosenSupplierName
                              ? `${row.chosenSupplierName} (${row.chosenSupplierLeadTimeDays}d)`
                              : "—"}
                          </td>
                          <td className="py-2 px-2 text-right font-mono">
                            {row.estimatedLineCostPaise > 0
                              ? formatPaise(row.estimatedLineCostPaise)
                              : "—"}
                          </td>
                          <td className="py-2 px-2">
                            {row.covered ? (
                              <Badge variant="success" className="text-[10px]">Covered</Badge>
                            ) : (
                              <span className="text-amber-300 text-[11px]">{row.exclusionReason}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* MODE 2: PAYMENT FAILURE SIMULATION */}
      {mode === "payments" && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Payment Failure Analysis Filters (Read-Only)</CardTitle>
              <CardDescription>
                Slice real tenant payments by window, INR range, gateway, and decline reason without generating persistent reports.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
              <div className="space-y-1">
                <label htmlFor="pay-win" className="font-medium">Window (days 1–90)</label>
                <Input
                  id="pay-win"
                  type="number"
                  min={1}
                  max={90}
                  value={payWindowDays}
                  onChange={(e) =>
                    setPayWindowDays(Math.min(90, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pay-min" className="font-medium">Min INR</label>
                <Input
                  id="pay-min"
                  type="number"
                  placeholder="0"
                  value={payMinInr}
                  onChange={(e) => setPayMinInr(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pay-max" className="font-medium">Max INR</label>
                <Input
                  id="pay-max"
                  type="number"
                  placeholder="No limit"
                  value={payMaxInr}
                  onChange={(e) => setPayMaxInr(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pay-gw" className="font-medium">Gateway</label>
                <select
                  id="pay-gw"
                  value={payGateway}
                  onChange={(e) => setPayGateway(e.target.value)}
                  className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
                >
                  <option value="ALL">All Gateways</option>
                  <option value="RAZORPAY_SIM">RAZORPAY_SIM</option>
                  <option value="CASHFREE_SIM">CASHFREE_SIM</option>
                  <option value="PAYU_SIM">PAYU_SIM</option>
                  <option value="UPI_DIRECT_SIM">UPI_DIRECT_SIM</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="pay-cause" className="font-medium">Failure Cause</label>
                <select
                  id="pay-cause"
                  value={payCause}
                  onChange={(e) => setPayCause(e.target.value)}
                  className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
                >
                  <option value="ALL">All Causes</option>
                  <option value="GATEWAY_TIMEOUT">GATEWAY_TIMEOUT</option>
                  <option value="INSUFFICIENT_FUNDS">INSUFFICIENT_FUNDS</option>
                  <option value="UPI_COLLECT_EXPIRED">UPI_COLLECT_EXPIRED</option>
                  <option value="CARD_DECLINED">CARD_DECLINED</option>
                  <option value="RISK_BLOCK">RISK_BLOCK</option>
                </select>
              </div>
            </CardContent>
          </Card>

          {payResult && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <MetricCard
                  label="Matching Failed Transactions"
                  value={String(payResult.summary.matchingFailedCount)}
                  delta={`${payResult.summary.totalAttemptsInScope} total attempts`}
                  trend="down"
                  tone="error"
                  icon={AlertTriangle}
                  subtext={payResult.summary.failureRateDenominatorNote}
                />
                <MetricCard
                  label="Matching Failed Volume"
                  value={formatPaise(payResult.summary.matchingFailedVolumePaise)}
                  delta={
                    payResult.summary.failureRatePct !== null
                      ? `${payResult.summary.failureRatePct}% failure rate`
                      : "N/A"
                  }
                  trend="neutral"
                  icon={BarChart3}
                  subtext={payResult.dateRange.timezone}
                />
                <Card className="p-4 text-xs space-y-1">
                  <div className="font-semibold">Proposed Output Scope (Preview)</div>
                  <div className="text-[var(--text-secondary)]">
                    Report: {payResult.proposedReportPreview.title} (Not persisted yet)
                  </div>
                  <div className="text-[var(--text-secondary)]">
                    Audience: {payResult.proposedNotificationAudience}
                  </div>
                </Card>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: WORKFLOW IMPACT PREVIEW */}
      {mode === "workflow_impact" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Workflow Impact Preview (No Execution)</CardTitle>
              <CardDescription>
                Inspect estimated optimizer cost, permissions, approval gates, verification methods, and recovery paths before creating a workflow.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  aria-label="Impact domain"
                  value={impactDomain}
                  onChange={(e) =>
                    setImpactDomain(
                      e.target.value as "procurement" | "payments" | "revenue" | "support"
                    )
                  }
                  className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
                >
                  <option value="procurement">Procurement &amp; Inventory</option>
                  <option value="payments">Payments &amp; Finance Alert</option>
                  <option value="revenue">Revenue Analytics</option>
                  <option value="support">Support Queue Assignment</option>
                </select>
                <Input
                  value={impactObjective}
                  onChange={(e) => setImpactObjective(e.target.value)}
                  className="sm:col-span-2 h-8 text-xs"
                  aria-label="Preview objective"
                />
              </div>
            </CardContent>
          </Card>

          {impactResult && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">
                  Proposed Actions ({impactResult.proposedActions.length}) · Est. {impactResult.distinctions.estimatedTotalCostMs}ms
                </CardTitle>
                <CardDescription className="text-xs">
                  {impactResult.distinctions.databaseFactsNotice} {impactResult.distinctions.modelProposedNotice}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {impactResult.proposedActions.map((act) => (
                  <div
                    key={act.actionId}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="font-mono font-semibold text-indigo-300">
                        {act.actionId} ({act.riskLevel})
                      </div>
                      <div className="text-[var(--text-secondary)]">{act.description}</div>
                      <div className="text-[11px] text-emerald-400">
                        Verify: {act.verificationMethod} · Recovery: {act.possibleRecoveryPath}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {act.approvalRequired && (
                        <Badge variant="warning" className="text-[10px]">Approval Gate</Badge>
                      )}
                      <Badge variant={act.userAuthorized ? "success" : "error"} className="text-[10px]">
                        {act.userAuthorized ? "Authorized" : "Insufficient Role"}
                      </Badge>
                    </div>
                  </div>
                ))}
                <div className="pt-2">
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/workflow-studio">
                      Open Workflow Studio <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

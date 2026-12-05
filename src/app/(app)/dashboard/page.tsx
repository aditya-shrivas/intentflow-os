"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApiQuery } from "@/hooks/use-api-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckSquare,
  CreditCard,
  IndianRupee,
  ShoppingCart,
  Sparkles,
  Workflow,
} from "lucide-react";
import { MetricCard } from "@/components/shared/metric-card";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { CardSkeleton, ErrorState } from "@/components/shared/state-blocks";
import {
  OrderDistributionChart,
  PaymentFailureChart,
  RevenueTrendChart,
} from "@/components/shared/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { IntelligenceBriefing } from "@/components/dashboard/intelligence-briefing";
import { SUGGESTED_INTENT_COMMANDS } from "@/lib/fixtures/enterprise-data";
import { formatCompactPaise, formatDateTime, formatNumber, formatPaise } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import type { DashboardSummary } from "@/lib/services/dashboard.service";

export default function DashboardPage() {
  const router = useRouter();
  const setActiveIntentPrompt = useAppStore((s) => s.setActiveIntentPrompt);
  const toggleInspector = useAppStore((s) => s.toggleInspector);
  const {
    data: summary,
    loading,
    error,
    refetch: loadDashboard,
  } = useApiQuery<DashboardSummary & { organizationName?: string }>("/api/dashboard");
  const { data: workflowsData } = useApiQuery<{
    workflows: Array<{
      id: string;
      code: string;
      title: string;
      status: string;
      createdAt: string;
    }>;
  }>("/api/workflows?limit=5");

  const launchObjective = (prompt: string) => {
    setActiveIntentPrompt(prompt);
    router.push("/intent");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enterprise Operations Overview"
        description={
          summary?.organizationName
            ? `Live INR operational telemetry for ${summary.organizationName}`
            : "Unified INR telemetry across revenue, payments, inventory risk, and approvals."
        }
        phaseBadge={
          summary?.dataSource === "database"
            ? "PostgreSQL · Live"
            : "Seeded API Store (INR)"
        }
        actions={
          <>
            <Button size="sm" variant="outline" onClick={toggleInspector}>
              <Activity className="h-3.5 w-3.5" />
              Execution Trace
            </Button>
            <Button size="sm" asChild>
              <Link href="/intent">
                <Sparkles className="h-3.5 w-3.5" />
                New Intent Objective
              </Link>
            </Button>
          </>
        }
      />

      {error && <ErrorState description={error} onRetry={loadDashboard} />}

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : summary ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Total Revenue (30d)"
              value={formatCompactPaise(summary.kpis.totalRevenuePaise)}
              delta={`${summary.kpis.revenueDeltaPct >= 0 ? "+" : ""}${summary.kpis.revenueDeltaPct}% MoM`}
              trend={summary.kpis.revenueDeltaPct >= 0 ? "up" : "down"}
              icon={IndianRupee}
              subtext={`vs ${formatCompactPaise(summary.kpis.previousRevenuePaise)} prior 30d`}
            />
            <MetricCard
              label="Total Orders"
              value={formatNumber(summary.kpis.totalOrders)}
              delta={`${formatNumber(summary.kpis.fulfilledOrders)} fulfilled`}
              trend="up"
              icon={ShoppingCart}
              subtext={`${summary.kpis.processingOrders} currently processing`}
            />
            <MetricCard
              label="Payment Success Rate"
              value={`${summary.kpis.paymentSuccessRatePct}%`}
              delta={`${summary.kpis.failedPayments7dCount} failed (7d)`}
              trend="down"
              tone="warning"
              icon={CreditCard}
              subtext={`${formatCompactPaise(summary.kpis.failedPayments7dPaise)} failed in 7d`}
            />
            <MetricCard
              label="Inventory Valuation"
              value={formatCompactPaise(summary.kpis.inventoryValuePaise)}
              delta={`${summary.kpis.skuCount} SKUs`}
              trend="neutral"
              icon={Boxes}
              subtext="Weighted cost basis (INR)"
            />
            <MetricCard
              label="Stockout Risk (≤7d)"
              value={`${summary.kpis.stockoutRiskCount} SKUs`}
              delta="Replenish PO"
              trend="down"
              tone="error"
              icon={AlertTriangle}
              subtext="Expected stockout within 7 days"
            />
            <MetricCard
              label="Pending PO Approvals"
              value={`${summary.kpis.pendingApprovalsCount} Drafts`}
              delta="Manager gate"
              trend="neutral"
              tone="warning"
              icon={CheckSquare}
              subtext="Requires Manager or Admin"
            />
            <MetricCard
              label="Persisted Workflows"
              value={`${(workflowsData?.workflows ?? []).length} Runs`}
              delta="DAG Engine"
              trend="neutral"
              icon={Workflow}
              subtext="PostgreSQL-checkpointed"
            />
            <Card className="p-4 flex flex-col justify-between border-indigo-500/30 bg-indigo-500/5">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
                  Intent-Native Shortcut
                </span>
                <p className="text-xs text-[var(--text-secondary)]">
                  Skip manual filtering—jump straight to the Command Center.
                </p>
              </div>
              <Button size="sm" className="mt-3 w-full" asChild>
                <Link href="/intent">
                  Open Command Center
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </Card>
          </div>

          <IntelligenceBriefing />

          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Revenue Trend (Current 30d vs Prior 30d)</CardTitle>
                  <CardDescription>3-day gross order volume in INR</CardDescription>
                </div>
                <Badge variant={summary.kpis.revenueDeltaPct >= 0 ? "success" : "warning"}>
                  {summary.kpis.revenueDeltaPct >= 0 ? "+" : ""}
                  {summary.kpis.revenueDeltaPct}%
                </Badge>
              </CardHeader>
              <CardContent>
                <RevenueTrendChart data={summary.revenueTrend} />
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Order Distribution</CardTitle>
                <CardDescription>By fulfillment status</CardDescription>
              </CardHeader>
              <CardContent>
                <OrderDistributionChart data={summary.orderDistribution} />
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Payment Failure Causes</CardTitle>
                <CardDescription>Last 7 days by decline reason</CardDescription>
              </CardHeader>
              <CardContent>
                <PaymentFailureChart data={summary.paymentFailureCauses} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Suggested Intent Commands</CardTitle>
                <CardDescription>
                  Select an objective to inspect its workflow in the Command Center
                </CardDescription>
              </div>
              <Button size="sm" variant="ghost" asChild>
                <Link href="/workflow-studio">View DAG Studio</Link>
              </Button>
            </CardHeader>
            <CardContent className="grid gap-2.5 md:grid-cols-2">
              {SUGGESTED_INTENT_COMMANDS.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => launchObjective(cmd.prompt)}
                  className="group flex items-start justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  <div className="space-y-1">
                    <Badge variant="violet" className="text-[10px]">
                      {cmd.tag}
                    </Badge>
                    <p className="text-xs font-medium text-[var(--text-primary)] leading-relaxed">
                      {cmd.prompt}
                    </p>
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]" />
                </button>
              ))}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Payment Transactions</CardTitle>
                  <CardDescription>Live simulated INR gateway ledger</CardDescription>
                </div>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/payments">Investigate</Link>
                </Button>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {summary.recentPayments.map((txn) => (
                    <div
                      key={txn.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-[var(--text-primary)]">
                            {txn.transactionRef}
                          </span>
                          <span className="text-[var(--text-secondary)] truncate">
                            {txn.customerName}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {txn.failureReason ? `Cause: ${txn.failureReason}` : txn.methodLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-medium tabular-nums">
                          {formatPaise(txn.amountPaise)}
                        </span>
                        <StatusBadge status={txn.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Intent Workflows</CardTitle>
                  <CardDescription>Persisted DAG runs &amp; verification status</CardDescription>
                </div>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/history">View History</Link>
                </Button>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {(workflowsData?.workflows ?? []).length === 0 ? (
                    <div className="py-4 text-xs text-[var(--text-secondary)]">
                      No workflows planned yet. Launch an objective from Intent Command Center or DAG Studio.
                    </div>
                  ) : (
                    (workflowsData?.workflows ?? []).map((wf) => (
                      <div
                        key={wf.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-medium text-[var(--accent-primary)]">
                              {wf.code}
                            </span>
                            <span className="text-[10px] text-[var(--text-secondary)]">
                              {formatDateTime(wf.createdAt)}
                            </span>
                          </div>
                          <p className="text-[var(--text-primary)] truncate">{wf.title}</p>
                        </div>
                        <StatusBadge status={wf.status} />
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

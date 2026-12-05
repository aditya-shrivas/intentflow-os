import { hasPermission, type AuthContext } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { resolveRelativeDateInterval } from "@/lib/intent/date-resolver";
import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";
import { getRevenueAnalytics, rankProductPerformance } from "@/lib/services/analytics.service";
import { listApprovals } from "@/lib/services/approvals.service";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";
import {
  listNotifications,
  listOrders,
  listReports,
  listSupportTickets,
} from "@/lib/services/operations.service";
import { listPayments } from "@/lib/services/payments.service";
import { listPurchaseOrders } from "@/lib/services/purchase-orders.service";
import { listSuppliersWithComparison } from "@/lib/services/suppliers.service";
import {
  getPersistedWorkflow,
  listPersistedWorkflows,
} from "@/lib/workflow/engine";
import type { PersistedWorkflowView } from "@/lib/workflow/types";
import {
  validateDynamicWorkspace,
  type DynamicWorkspaceSpec,
  type WorkspaceValidationResult,
} from "@/lib/workspace/component-registry";

export type WorkspaceType = DynamicWorkspaceSpec["workspaceType"];

export interface ResolveWorkspaceInput {
  workspaceType?: WorkspaceType;
  workflowId?: string | null;
  intentId?: string | null;
  selectedRecordId?: string | null;
  filters?: Record<string, string | number | boolean | null>;
  persistCheckpoint?: boolean;
}

export interface ResolvedWorkspaceResponse {
  workspace: DynamicWorkspaceSpec;
  validation: {
    valid: boolean;
    issues: string[];
    rejectedWidgetIds: string[];
  };
  linkedWorkflow: {
    id: string;
    code: string;
    title: string;
    status: string;
    verified: boolean;
  } | null;
}

function formatInrFromPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function inferWorkspaceType(params: {
  explicitType?: WorkspaceType;
  workflow?: PersistedWorkflowView | null;
  intentDomain?: string | null;
  intentPrompt?: string | null;
}): WorkspaceType {
  if (params.explicitType) return params.explicitType;

  const actions = new Set(
    (params.workflow?.steps ?? []).map((s) => s.actionKey)
  );
  const dom = (params.intentDomain ?? "").toLowerCase();
  const prompt = (
    (params.workflow?.title ?? "") +
    " " +
    (params.intentPrompt ?? "")
  ).toLowerCase();

  if (
    actions.has("inventory.identifyShortages") ||
    actions.has("purchaseOrders.createDraft") ||
    actions.has("purchaseOrders.submit") ||
    dom === "inventory" ||
    dom === "purchase orders" ||
    dom === "suppliers" ||
    /\b(stockout|shortage|inventory|supplier|purchase\s+order|draft\s+po|reorder)\b/.test(
      prompt
    )
  ) {
    return "INVENTORY_INTELLIGENCE";
  }

  if (
    actions.has("analytics.compareRevenue") ||
    actions.has("analytics.rankProducts") ||
    dom === "analytics" ||
    dom === "orders" ||
    /\b(revenue|growth|worst-?performing|lowest-?performing|month|sales\s+trend)\b/.test(
      prompt
    )
  ) {
    return "REVENUE_INTELLIGENCE";
  }

  if (
    actions.has("support.searchTickets") ||
    actions.has("support.assignTicket") ||
    dom === "support" ||
    /\b(ticket|sla|support|triage|escalation)\b/.test(prompt)
  ) {
    return "SUPPORT_OPERATIONS";
  }

  return "PAYMENT_INVESTIGATION";
}

function buildWorkflowSupportingWidgets(
  wf: PersistedWorkflowView | null,
  auditEntries: Array<{
    id: string;
    createdAt: string;
    actor: string;
    action: string;
    detail: string;
    outcome: string;
  }>
) {
  const workflowGraph = wf
    ? {
        id: "w_workflow_graph",
        componentType: "WorkflowGraph",
        colSpan: 2 as const,
        props: {
          dataSourceKey: "workflow.graph",
          title: "Execution DAG & Step Status",
          workflowId: wf.id,
          code: wf.code,
          status: wf.status,
          originalStepCount: wf.originalStepsCount,
          optimizedStepCount: wf.optimizedStepsCount,
          steps: wf.steps.map((s) => ({
            stepKey: s.stepKey,
            label: s.label,
            actionKey: s.actionKey,
            status: s.status,
            riskLevel: s.riskLevel,
            dependsOn: s.dependsOn,
          })),
        },
      }
    : null;

  const optimizationWidget = wf
    ? {
        id: "w_optimization_summary",
        componentType: "OptimizationSummary",
        colSpan: 2 as const,
        props: {
          dataSourceKey: "workflow.optimization",
          title: "Shortest-Path Workflow Optimization",
          algorithm: wf.optimization.algorithm,
          originalSteps: wf.originalStepsCount,
          optimizedSteps: wf.optimizedStepsCount,
          originalCost: wf.optimization.originalCost,
          optimizedCost: wf.optimization.optimizedCost,
          removedSteps: wf.optimization.removedSteps.map((r) => ({
            stepKey: r.stepKey,
            actionId: r.actionId,
            reason: r.reason,
          })),
          parallelGroups: wf.optimization.parallelGroups,
        },
      }
    : null;

  const verificationWidget = wf
    ? {
        id: "w_verification_panel",
        componentType: "VerificationPanel",
        colSpan: 2 as const,
        props: {
          dataSourceKey: "workflow.verifications",
          title: "Independent Verification Evidence",
          overallVerified: wf.verified,
          checks: wf.verifications.map((v) => ({
            stepKey: v.stepKey,
            assertionName: v.assertionName,
            status: v.status,
            message: v.message,
            createdAt: v.createdAt,
          })),
        },
      }
    : null;

  const timelineEvents = [
    ...(wf?.events ?? []).map((ev, idx) => ({
      id: `wf_ev_${idx}`,
      timestamp: ev.timestamp,
      level: ev.level,
      actor: "Workflow Engine",
      action: ev.stepKey ? `step:${ev.stepKey}` : "workflow.lifecycle",
      detail: ev.message,
    })),
    ...auditEntries.map((a) => ({
      id: a.id,
      timestamp: a.createdAt,
      level: (a.outcome === "DENIED" || a.outcome === "FAILED"
        ? "error"
        : a.outcome === "SUCCESS"
        ? "success"
        : "info") as "info" | "success" | "warning" | "error",
      actor: a.actor,
      action: a.action,
      detail: a.detail,
    })),
  ]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 14);

  const auditTimelineWidget = {
    id: "w_audit_timeline",
    componentType: "AuditTimeline",
    colSpan: 2 as const,
    props: {
      dataSourceKey: "audit.timeline",
      title: "Execution & Audit Timeline",
      events: timelineEvents,
    },
  };

  return {
    workflowGraph,
    optimizationWidget,
    verificationWidget,
    auditTimelineWidget,
  };
}

async function fetchRecentAuditEntries(
  organizationId: string,
  actionPrefixes: string[]
) {
  if (!isDatabaseConfigured() || !prisma) return [];
  const rows = await prisma.auditLog.findMany({
    where: {
      organizationId,
      OR: actionPrefixes.map((p) => ({ actionKey: { startsWith: p } })),
    },
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    actor: r.actorName ?? "System",
    action: r.actionKey,
    outcome: r.outcome,
    detail: r.details ?? r.targetResource,
  }));
}

async function buildPaymentWorkspaceRaw(
  authCtx: AuthContext,
  wf: PersistedWorkflowView | null,
  intentId: string | null,
  filters: Record<string, string | number | boolean | null>,
  selectedRecordId: string | null
) {
  const windowDays =
    typeof filters.windowDays === "number"
      ? filters.windowDays
      : Number(filters.windowDays) || 7;
  const statusFilter =
    typeof filters.status === "string" && filters.status ? filters.status : "FAILED";
  const minAmountInr =
    typeof filters.minAmountInr === "number"
      ? filters.minAmountInr
      : Number(filters.minAmountInr) || 0;
  const gatewayFilter =
    typeof filters.gateway === "string" ? filters.gateway : "ALL";
  const causeFilter =
    typeof filters.cause === "string" ? filters.cause : "ALL";

  const interval = resolveRelativeDateInterval(
    windowDays <= 1 ? "today" : windowDays <= 7 ? "last_7_days" : "last_month"
  );

  const [failedRes, allWindowRes, reportsRes, notifRes, auditEntries] =
    await Promise.all([
      listPayments(authCtx.organizationId, {
        status: statusFilter,
        windowDays,
        fromIso: interval.fromIso,
        toIso: interval.toIso,
        limit: 100,
      }),
      listPayments(authCtx.organizationId, {
        status: "all",
        windowDays,
        fromIso: interval.fromIso,
        toIso: interval.toIso,
        limit: 1500,
      }),
      listReports(authCtx.organizationId),
      listNotifications(authCtx.organizationId),
      fetchRecentAuditEntries(authCtx.organizationId, [
        "payments.",
        "reports.",
        "notifications.",
      ]),
    ]);

  let filteredPayments = failedRes.payments;
  if (minAmountInr > 0) {
    filteredPayments = filteredPayments.filter(
      (p) => p.amountPaise >= minAmountInr * 100
    );
  }
  if (gatewayFilter !== "ALL") {
    filteredPayments = filteredPayments.filter(
      (p) => p.gateway.toLowerCase() === gatewayFilter.toLowerCase()
    );
  }
  if (causeFilter !== "ALL") {
    filteredPayments = filteredPayments.filter(
      (p) =>
        (p.failureCode ?? "UNKNOWN").toLowerCase() === causeFilter.toLowerCase()
    );
  }

  const totalAttemptsInWindow = allWindowRes.payments.length;
  const totalFailedInWindow = failedRes.analysis.failedCount;
  const failureRatePct =
    totalAttemptsInWindow > 0
      ? Number(((totalFailedInWindow / totalAttemptsInWindow) * 100).toFixed(2))
      : 0;

  // Resolve persisted report WITHOUT creating any new report
  const wfReportOutput = (wf?.steps ?? [])
    .map((s) => s.outputJson)
    .find((o) => o && typeof o.reportId === "string");
  const targetReportId = wfReportOutput?.reportId as string | undefined;
  const report =
    (targetReportId
      ? reportsRes.reports.find((r) => r.id === targetReportId)
      : reportsRes.reports.find((r) => r.category === "PAYMENT_AUDIT")) ?? null;

  // Gateway distribution
  const gatewayCounts = new Map<string, number>();
  for (const p of failedRes.payments) {
    gatewayCounts.set(p.gateway, (gatewayCounts.get(p.gateway) ?? 0) + 1);
  }
  const palette = ["#6366F1", "#8B5CF6", "#F59E0B", "#EC4899", "#10B981"];
  const gatewayPieData = Array.from(gatewayCounts.entries()).map(
    ([name, value], idx) => ({
      name,
      value,
      color: palette[idx % palette.length],
    })
  );

  const causeOptions = [
    { label: "All Causes", value: "ALL" },
    ...failedRes.analysis.causes.map((c) => ({
      label: c.cause,
      value: c.cause,
    })),
  ];
  const gatewayOptions = [
    { label: "All Gateways", value: "ALL" },
    ...Array.from(gatewayCounts.keys()).map((g) => ({ label: g, value: g })),
  ];

  const filteredTotalPaise = filteredPayments.reduce(
    (sum, p) => sum + p.amountPaise,
    0
  );

  const supporting = buildWorkflowSupportingWidgets(wf, auditEntries);

  return {
    workspaceId: `ws_pay_${wf?.id ?? "live"}`,
    workspaceType: "PAYMENT_INVESTIGATION" as const,
    title: "Payment Failure Investigation Workspace",
    subtitle: `${interval.label} • Asia/Kolkata (${interval.fromIso.slice(0, 10)} to ${interval.toIso.slice(0, 10)})`,
    generatedAt: new Date().toISOString(),
    timezone: "Asia/Kolkata" as const,
    workflowId: wf?.id ?? null,
    intentId,
    dataSource: failedRes.dataSource,
    activeFilters: {
      status: statusFilter,
      windowDays,
      minAmountInr,
      gateway: gatewayFilter,
      cause: causeFilter,
    },
    summaryBanner: {
      label: report?.verified ? "VERIFIED REPORT LINKED" : "LIVE FAILURE TELEMETRY",
      status: report?.verified ? "verified" : "active",
      message: `${totalFailedInWindow} failed payments (${failureRatePct}% failure rate across ${totalAttemptsInWindow} transactions) in ${interval.label}. Top cause: ${failedRes.analysis.causes[0]?.cause ?? "N/A"}.`,
    },
    sections: [
      {
        id: "sec_kpis",
        title: "Payment Health Indicators",
        columns: 4 as const,
        widgets: [
          {
            id: "w_kpi_failed_count",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "payments.metrics",
              title: "Failed Transactions",
              value: String(filteredPayments.length),
              subtitle: `Window total: ${totalFailedInWindow} failed`,
              delta: `${failureRatePct}% failure rate`,
              trend: "down",
              tone: "rose",
            },
          },
          {
            id: "w_kpi_failed_value",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "payments.metrics",
              title: "Impacted INR Volume",
              value: formatInrFromPaise(filteredTotalPaise),
              subtitle: `Across ${filteredPayments.length} matching records`,
              trend: "flat",
              tone: "amber",
            },
          },
          {
            id: "w_kpi_top_cause",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "payments.metrics",
              title: "Primary Failure Cause",
              value: failedRes.analysis.causes[0]?.cause ?? "NONE",
              subtitle: `${failedRes.analysis.causes[0]?.count ?? 0} occurrences`,
              trend: "flat",
              tone: "indigo",
            },
          },
          {
            id: "w_kpi_report_status",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "payments.metrics",
              title: "Audit Report & Alerts",
              value: report ? report.reportNumber : "Live View",
              subtitle: report?.verified
                ? "Verified against live DB totals"
                : `${notifRes.notifications.filter((n) => !n.read).length} unread tenant alerts`,
              trend: "up",
              tone: "emerald",
            },
          },
        ],
      },
      {
        id: "sec_filters_actions",
        title: "Interactive Investigation Controls",
        columns: 2 as const,
        widgets: [
          {
            id: "w_payment_filters",
            componentType: "FilterPanel",
            props: {
              dataSourceKey: "payments.filters",
              title: "Filter Failed Payments",
              filters: [
                {
                  key: "windowDays",
                  label: "Date Window",
                  type: "select",
                  value: String(windowDays),
                  options: [
                    { label: "Last 7 Days", value: "7" },
                    { label: "Last 30 Days", value: "30" },
                    { label: "Today", value: "1" },
                  ],
                },
                {
                  key: "cause",
                  label: "Failure Cause",
                  type: "select",
                  value: causeFilter,
                  options: causeOptions,
                },
                {
                  key: "gateway",
                  label: "Gateway",
                  type: "select",
                  value: gatewayFilter,
                  options: gatewayOptions,
                },
                {
                  key: "minAmountInr",
                  label: "Min Amount (INR)",
                  type: "number",
                  value: minAmountInr,
                },
              ],
            },
          },
          {
            id: "w_payment_actions",
            componentType: "ActionPanel",
            props: {
              dataSourceKey: "payments.actions",
              title: "Safe Operational Actions",
              subtitle: "Actions remain bound to RBAC and existing reports.",
              actions: [
                ...(report
                  ? [
                      {
                        id: "act_export_csv",
                        label: `Export ${report.reportNumber} (CSV)`,
                        description: "Download verified report payload as CSV",
                        kind: "export_report" as const,
                        reportId: report.id,
                        format: "csv" as const,
                        tone: "primary" as const,
                        disabled: false,
                      },
                    ]
                  : []),
                {
                  id: "act_open_payments",
                  label: "Open Payments Ledger",
                  description: "Inspect full ledger in /payments",
                  kind: "navigate" as const,
                  route: "/payments",
                  tone: "secondary" as const,
                  disabled: false,
                },
                {
                  id: "act_open_reports",
                  label: "Open Reports Vault",
                  description: "Review all persisted reports",
                  kind: "navigate" as const,
                  route: "/reports",
                  tone: "secondary" as const,
                  disabled: false,
                },
              ],
            },
          },
        ],
      },
      {
        id: "sec_charts",
        title: "Root-Cause & Gateway Distribution",
        columns: 2 as const,
        widgets: [
          {
            id: "w_causes_bar",
            componentType: "BarChart",
            props: {
              dataSourceKey: "payments.causesChart",
              title: "Failures by Root Cause",
              subtitle: `Last ${windowDays} days`,
              xKey: "cause",
              valueFormat: "number",
              bars: [{ dataKey: "count", label: "Failed Count", color: "#6366F1" }],
              data: failedRes.analysis.causes,
            },
          },
          {
            id: "w_gateway_pie",
            componentType: "PieChart",
            props: {
              dataSourceKey: "payments.gatewayPieChart",
              title: "Failure Share by Gateway",
              subtitle: "UPI / Razorpay / PayU / Cashfree breakdown",
              valueFormat: "number",
              data: gatewayPieData,
            },
          },
        ],
      },
      {
        id: "sec_transactions",
        title: "Filtered Transactions & Transaction Inspector",
        columns: 3 as const,
        widgets: [
          {
            id: "w_payments_table",
            componentType: "DataTable",
            colSpan: 2 as const,
            props: {
              dataSourceKey: "payments.table",
              title: "Filtered Payment Transactions",
              description: "Click any transaction row to inspect gateway failure payload.",
              rowIdKey: "id",
              selectable: true,
              maxRows: 15,
              columns: [
                { key: "transactionRef", label: "Ref", align: "left", format: "text" },
                { key: "customerName", label: "Customer", align: "left", format: "text" },
                { key: "gateway", label: "Gateway", align: "left", format: "badge" },
                { key: "failureCode", label: "Cause", align: "left", format: "badge" },
                { key: "amountPaise", label: "Amount", align: "right", format: "currency_paise" },
              ],
              rows: filteredPayments,
            },
          },
          {
            id: "w_tx_inspector",
            componentType: "TransactionInspector",
            props: {
              dataSourceKey: "payments.inspector",
              title: "Transaction Inspector",
              subtitle: "Live payment telemetry & failure metadata",
              selectedTransactionId:
                selectedRecordId ?? filteredPayments[0]?.id ?? null,
              transactions: filteredPayments.slice(0, 25),
            },
          },
        ],
      },
      {
        id: "sec_evidence",
        title: "Report, Independent Verification & Department Alerts",
        columns: 2 as const,
        widgets: [
          {
            id: "w_report_preview",
            componentType: "ReportPreview",
            props: {
              dataSourceKey: "reports.preview",
              title: "Generated Payment Audit Report",
              exportable: true,
              report,
            },
          },
          {
            id: "w_notifications",
            componentType: "NotificationPanel",
            props: {
              dataSourceKey: "notifications.feed",
              title: "Department Notifications",
              notifications: notifRes.notifications.slice(0, 6).map((n) => ({
                id: n.id,
                title: n.title,
                message: n.description,
                department: "Finance",
                severity: n.severity,
                isRead: n.read,
                href: n.href,
                createdAt: n.createdAt,
              })),
            },
          },
          ...(supporting.verificationWidget ? [supporting.verificationWidget] : []),
          ...(supporting.optimizationWidget ? [supporting.optimizationWidget] : []),
          supporting.auditTimelineWidget,
        ],
      },
    ],
  };
}

async function buildInventoryWorkspaceRaw(
  authCtx: AuthContext,
  wf: PersistedWorkflowView | null,
  intentId: string | null,
  filters: Record<string, string | number | boolean | null>
) {
  const horizonDays =
    typeof filters.maxDaysUntilStockout === "number"
      ? filters.maxDaysUntilStockout
      : Number(filters.maxDaysUntilStockout) || 7;

  const [invRes, supRes, poRes, approvalsRes, auditEntries] = await Promise.all([
    listInventoryWithForecast(authCtx.organizationId, { maxDays: horizonDays }),
    listSuppliersWithComparison(authCtx.organizationId),
    listPurchaseOrders(authCtx.organizationId),
    listApprovals(authCtx),
    fetchRecentAuditEntries(authCtx.organizationId, [
      "purchaseOrders.",
      "inventory.",
      "approval.",
    ]),
  ]);

  const forecastItems = invRes.items.slice(0, 20).map((item) => {
    const recommendedReorderQty = Math.max(
      10,
      Math.min(500, Math.ceil(item.dailyRunRate * 14 + item.safetyStock - item.stockOnHand))
    );
    return {
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      category: item.category,
      stockOnHand: item.stockOnHand,
      reorderPoint: item.reorderPoint,
      dailyRunRate: item.dailyRunRate,
      daysUntilStockout: item.daysUntilStockout,
      recommendedReorderQty,
      estimatedReorderCostPaise: recommendedReorderQty * item.unitCostPaise,
      preferredSupplierId: item.preferredSupplierId,
      preferredSupplierName: item.preferredSupplierName,
      status: item.status,
    };
  });

  const wfPoOutput = (wf?.steps ?? [])
    .map((s) => s.outputJson)
    .find((o) => o && typeof o.purchaseOrderId === "string");
  const targetPoId = wfPoOutput?.purchaseOrderId as string | undefined;

  const linkedPo =
    (targetPoId
      ? poRes.purchaseOrders.find((p) => p.id === targetPoId)
      : poRes.purchaseOrders.find((p) => p.status === "PENDING_APPROVAL") ??
        poRes.purchaseOrders[0]) ?? null;

  const relevantApprovals = wf
    ? approvalsRes.approvals.filter((a) => a.workflowId === wf.id)
    : approvalsRes.approvals.slice(0, 6);
  const displayApprovals =
    relevantApprovals.length > 0
      ? relevantApprovals
      : approvalsRes.approvals.slice(0, 5);

  const pendingApproval = displayApprovals.find((a) => a.status === "PENDING");
  const canDecide = hasPermission(authCtx.role, "purchase_orders:approve");
  const estimatedTotalReorderPaise = forecastItems
    .slice(0, 5)
    .reduce((acc, i) => acc + i.estimatedReorderCostPaise, 0);

  const supporting = buildWorkflowSupportingWidgets(wf, auditEntries);

  return {
    workspaceId: `ws_inv_${wf?.id ?? "live"}`,
    workspaceType: "INVENTORY_INTELLIGENCE" as const,
    title: "Inventory Stockout & Procurement Approval Workspace",
    subtitle: `${horizonDays}-Day Stockout Horizon • Supplier Comparison & HITL Approval Gate`,
    generatedAt: new Date().toISOString(),
    timezone: "Asia/Kolkata" as const,
    workflowId: wf?.id ?? null,
    intentId,
    dataSource: invRes.dataSource,
    activeFilters: {
      maxDaysUntilStockout: horizonDays,
    },
    summaryBanner: {
      label: pendingApproval
        ? "PAUSED AT APPROVAL GATE"
        : linkedPo?.status === "SUBMITTED"
        ? "PO APPROVED & SUBMITTED"
        : "FORECAST ACTIVE",
      status: pendingApproval ? "awaiting_approval" : "active",
      message: pendingApproval
        ? `Workflow paused cleanly before PO submission. Draft ${linkedPo?.poNumber ?? pendingApproval.resourceRef} (${formatInrFromPaise(linkedPo?.totalPaise ?? pendingApproval.estimatedCostPaise ?? 0)}) awaits Manager approval.`
        : `${invRes.items.length} SKUs projected to stock out within ${horizonDays} days. Top supplier: ${supRes.suppliers[0]?.name ?? "N/A"}.`,
    },
    sections: [
      {
        id: "sec_inv_kpis",
        title: "Replenishment & Risk Overview",
        columns: 4 as const,
        widgets: [
          {
            id: "w_inv_risk_count",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "inventory.metrics",
              title: `SKUs At Risk (<=${horizonDays}d)`,
              value: String(invRes.items.length),
              subtitle: "Below stockout horizon",
              trend: "down",
              tone: "rose",
            },
          },
          {
            id: "w_inv_est_cost",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "inventory.metrics",
              title: "Draft PO Valuation",
              value: formatInrFromPaise(
                linkedPo?.totalPaise ?? estimatedTotalReorderPaise
              ),
              subtitle: linkedPo
                ? `${linkedPo.poNumber} (${linkedPo.supplierName})`
                : "Top 5 shortage SKUs",
              trend: "flat",
              tone: "indigo",
            },
          },
          {
            id: "w_inv_top_supplier",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "inventory.metrics",
              title: "Top Ranked Supplier",
              value: supRes.suppliers[0]?.name ?? "Unassigned",
              subtitle: `Score ${supRes.suppliers[0]?.comparisonScore ?? 0} • ${supRes.suppliers[0]?.leadTimeDays ?? 0}d lead time`,
              trend: "up",
              tone: "emerald",
            },
          },
          {
            id: "w_inv_approval_status",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "inventory.metrics",
              title: "Manager Approval Gate",
              value: pendingApproval
                ? "PENDING"
                : linkedPo?.status ?? "NOT QUEUED",
              subtitle: "Simulated financial submission",
              trend: "flat",
              tone: pendingApproval ? "amber" : "emerald",
            },
          },
        ],
      },
      {
        id: "sec_inv_controls",
        title: "Horizon Controls & Procurement Actions",
        columns: 2 as const,
        widgets: [
          {
            id: "w_inv_filters",
            componentType: "FilterPanel",
            props: {
              dataSourceKey: "inventory.filters",
              title: "Stockout Window Filter",
              filters: [
                {
                  key: "maxDaysUntilStockout",
                  label: "Stockout Horizon",
                  type: "select",
                  value: String(horizonDays),
                  options: [
                    { label: "Next 3 Days", value: "3" },
                    { label: "Next 7 Days", value: "7" },
                    { label: "Next 14 Days", value: "14" },
                    { label: "Next 30 Days", value: "30" },
                  ],
                },
              ],
            },
          },
          {
            id: "w_inv_actions",
            componentType: "ActionPanel",
            props: {
              dataSourceKey: "inventory.actions",
              title: "Procurement Navigation",
              actions: [
                {
                  id: "act_open_approvals",
                  label: "Open Approval Center",
                  description: "Inspect What-If diff and decide queued PO approvals",
                  kind: "navigate" as const,
                  route: "/approvals",
                  tone: "primary" as const,
                  disabled: false,
                },
                {
                  id: "act_open_pos",
                  label: "View All Purchase Orders",
                  description: "Open /purchase-orders",
                  kind: "navigate" as const,
                  route: "/purchase-orders",
                  tone: "secondary" as const,
                  disabled: false,
                },
              ],
            },
          },
        ],
      },
      {
        id: "sec_inv_forecast",
        title: "Stockout Forecast & Reorder Calculator",
        columns: 3 as const,
        widgets: [
          {
            id: "w_inv_forecast_widget",
            componentType: "InventoryForecast",
            colSpan: 2 as const,
            props: {
              dataSourceKey: "inventory.forecast",
              title: `Products Running Out Within ${horizonDays} Days`,
              subtitle: "Daily velocity, days left, and recommended replenishment quantity",
              horizonDays,
              items: forecastItems,
            },
          },
          {
            id: "w_inv_bar_chart",
            componentType: "BarChart",
            props: {
              dataSourceKey: "inventory.stockBarChart",
              title: "Stock On Hand vs Reorder Point",
              xKey: "sku",
              valueFormat: "number",
              bars: [
                { dataKey: "stockOnHand", label: "On Hand", color: "#F59E0B" },
                { dataKey: "reorderPoint", label: "Reorder Point", color: "#6366F1" },
              ],
              data: forecastItems.slice(0, 6),
            },
          },
        ],
      },
      {
        id: "sec_sup_approval",
        title: "Supplier Comparison & Human-in-the-Loop Approval Gate",
        columns: 2 as const,
        widgets: [
          {
            id: "w_supplier_cmp",
            componentType: "SupplierComparison",
            props: {
              dataSourceKey: "suppliers.comparison",
              title: "Ranked Suitable Suppliers",
              subtitle: "Scored by reliability %, lead time, and contract discount",
              recommendedSupplierId:
                linkedPo?.supplierId ?? supRes.suppliers[0]?.id ?? null,
              suppliers: supRes.suppliers.slice(0, 6),
            },
          },
          {
            id: "w_approval_panel",
            componentType: "ApprovalPanel",
            props: {
              dataSourceKey: "approvals.queue",
              title: "Purchase Order Approval Review",
              canDecide,
              purchaseOrderSummary: linkedPo
                ? {
                    id: linkedPo.id,
                    poNumber: linkedPo.poNumber,
                    supplierName: linkedPo.supplierName,
                    itemsSummary: linkedPo.itemsSummary,
                    totalPaise: linkedPo.totalPaise,
                    status: linkedPo.status,
                    simulatedNotice:
                      "Simulated procurement transaction — no external ERP charge occurs.",
                  }
                : null,
              approvals: displayApprovals.map((a) => ({
                id: a.id,
                workflowId: a.workflowId,
                actionKey: a.actionKey,
                resourceRef: a.resourceRef,
                riskTier: a.riskTier,
                status: a.status,
                whatIfSummary: a.whatIfSummary,
                estimatedCostPaise: a.estimatedCostPaise,
                requestedByName: a.requestedByName,
                decidedByName: a.decidedByName,
                parameterHash: a.parameterHash,
                expiresAt: a.expiresAt,
              })),
            },
          },
          ...(supporting.workflowGraph ? [supporting.workflowGraph] : []),
          ...(supporting.optimizationWidget ? [supporting.optimizationWidget] : []),
          supporting.auditTimelineWidget,
        ],
      },
    ],
  };
}

async function buildRevenueWorkspaceRaw(
  authCtx: AuthContext,
  wf: PersistedWorkflowView | null,
  intentId: string | null,
  filters: Record<string, string | number | boolean | null>
) {
  const windowDays =
    typeof filters.windowDays === "number"
      ? filters.windowDays
      : Number(filters.windowDays) || 30;
  const periodMode =
    typeof filters.periodMode === "string" ? filters.periodMode : "MTD_VS_PRIOR";

  const [rev, worstProducts, ordersRes, mtdInterval, priorInterval, auditEntries] =
    await Promise.all([
      getRevenueAnalytics(authCtx.organizationId, windowDays),
      rankProductPerformance(authCtx.organizationId, {
        order: "asc",
        limit: 5,
        windowDays,
      }),
      listOrders(authCtx.organizationId, { limit: 15 }),
      Promise.resolve(resolveRelativeDateInterval("this_month")),
      Promise.resolve(resolveRelativeDateInterval("last_month")),
      fetchRecentAuditEntries(authCtx.organizationId, ["analytics.", "orders."]),
    ]);

  const refDate = getSeedReferenceDate();
  const trendMap = new Map<string, number>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(refDate.getTime() - i * 5 * 86400 * 1000);
    trendMap.set(d.toISOString().slice(0, 10), 0);
  }
  const trendKeys = Array.from(trendMap.keys());
  for (const ord of ordersRes.orders) {
    if (ord.status === "CANCELLED") continue;
    const ordDay = ord.placedAt.slice(0, 10);
    const bucket = trendKeys.find((k) => ordDay <= k) ?? trendKeys[trendKeys.length - 1];
    if (bucket) {
      trendMap.set(bucket, (trendMap.get(bucket) ?? 0) + ord.totalPaise);
    }
  }
  const trendSeries = Array.from(trendMap.entries()).map(([date, revenuePaise]) => ({
    date,
    revenuePaise,
  }));

  const safeGrowthPct =
    rev.previousRevenuePaise > 0
      ? `${rev.deltaPct > 0 ? "+" : ""}${rev.deltaPct}%`
      : "0% (zero prior baseline)";

  const periodClarification =
    periodMode === "MTD_VS_PRIOR"
      ? `Month-to-Date (${mtdInterval.fromIso.slice(0, 10)}..${mtdInterval.toIso.slice(0, 10)}) vs Complete Prior Month (${priorInterval.fromIso.slice(0, 10)}..${priorInterval.toIso.slice(0, 10)}) • Asia/Kolkata`
      : `Rolling ${windowDays}-day comparison ending ${refDate.toISOString().slice(0, 10)} • Asia/Kolkata`;

  const supporting = buildWorkflowSupportingWidgets(wf, auditEntries);

  return {
    workspaceId: `ws_rev_${wf?.id ?? "live"}`,
    workspaceType: "REVENUE_INTELLIGENCE" as const,
    title: "Revenue & Product Performance Workspace",
    subtitle: periodClarification,
    generatedAt: new Date().toISOString(),
    timezone: "Asia/Kolkata" as const,
    workflowId: wf?.id ?? null,
    intentId,
    dataSource: ordersRes.dataSource,
    activeFilters: {
      windowDays,
      periodMode,
    },
    summaryBanner: {
      label: "ASIA/KOLKATA ANALYTICS",
      status: "verified",
      message: `Current period revenue ${formatInrFromPaise(rev.currentRevenuePaise)} vs prior ${formatInrFromPaise(rev.previousRevenuePaise)} (${safeGrowthPct}). Lowest SKU: ${worstProducts.products[0]?.name ?? "N/A"}.`,
    },
    sections: [
      {
        id: "sec_rev_kpis",
        title: "Period Comparison Metrics",
        columns: 4 as const,
        widgets: [
          {
            id: "w_rev_current",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "analytics.metrics",
              title: "Current Period Revenue",
              value: formatInrFromPaise(rev.currentRevenuePaise),
              subtitle: `${rev.currentOrdersCount} non-cancelled orders`,
              delta: safeGrowthPct,
              trend: rev.deltaPaise >= 0 ? "up" : "down",
              tone: "indigo",
            },
          },
          {
            id: "w_rev_previous",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "analytics.metrics",
              title: "Prior Period Revenue",
              value: formatInrFromPaise(rev.previousRevenuePaise),
              subtitle: `${rev.previousOrdersCount} orders in prior window`,
              trend: "flat",
              tone: "default",
            },
          },
          {
            id: "w_rev_delta",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "analytics.metrics",
              title: "Net Revenue Difference",
              value: `${rev.deltaPaise >= 0 ? "+" : "-"}${formatInrFromPaise(Math.abs(rev.deltaPaise))}`,
              subtitle: safeGrowthPct,
              trend: rev.deltaPaise >= 0 ? "up" : "down",
              tone: rev.deltaPaise >= 0 ? "emerald" : "rose",
            },
          },
          {
            id: "w_rev_worst_count",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "analytics.metrics",
              title: "Lowest-Performing SKU",
              value: worstProducts.products[0]?.sku ?? "N/A",
              subtitle: worstProducts.products[0]
                ? `${worstProducts.products[0].unitsSold} units (${formatInrFromPaise(worstProducts.products[0].revenuePaise)})`
                : "No orders",
              trend: "down",
              tone: "amber",
            },
          },
        ],
      },
      {
        id: "sec_rev_controls",
        title: "Period Mode & Actions",
        columns: 2 as const,
        widgets: [
          {
            id: "w_rev_filters",
            componentType: "FilterPanel",
            props: {
              dataSourceKey: "analytics.filters",
              title: "Analytics Window Controls",
              filters: [
                {
                  key: "periodMode",
                  label: "Comparison Mode",
                  type: "select",
                  value: periodMode,
                  options: [
                    { label: "MTD vs Complete Prior Month", value: "MTD_VS_PRIOR" },
                    { label: "Rolling 30-Day Window", value: "ROLLING_30" },
                  ],
                },
                {
                  key: "windowDays",
                  label: "Lookback Days",
                  type: "select",
                  value: String(windowDays),
                  options: [
                    { label: "30 Days", value: "30" },
                    { label: "14 Days", value: "14" },
                    { label: "7 Days", value: "7" },
                  ],
                },
              ],
            },
          },
          {
            id: "w_rev_actions",
            componentType: "ActionPanel",
            props: {
              dataSourceKey: "analytics.actions",
              title: "Analytics Actions",
              actions: [
                {
                  id: "act_open_orders",
                  label: "Open Orders Ledger",
                  description: "Inspect underlying orders in /orders",
                  kind: "navigate" as const,
                  route: "/orders",
                  tone: "primary" as const,
                  disabled: false,
                },
                {
                  id: "act_open_inventory",
                  label: "Open Inventory Catalog",
                  description: "Inspect pricing & stock for lagging SKUs",
                  kind: "navigate" as const,
                  route: "/inventory",
                  tone: "secondary" as const,
                  disabled: false,
                },
              ],
            },
          },
        ],
      },
      {
        id: "sec_rev_charts",
        title: "Revenue Trend & 5 Lowest-Performing Products",
        columns: 2 as const,
        widgets: [
          {
            id: "w_rev_trend",
            componentType: "LineChart",
            props: {
              dataSourceKey: "analytics.revenueTrend",
              title: "Revenue Trajectory (Recent Buckets)",
              subtitle: "INR values bucketed in Asia/Kolkata",
              xKey: "date",
              valueFormat: "currency_paise",
              lines: [
                { dataKey: "revenuePaise", label: "Revenue (₹)", color: "#8B5CF6" },
              ],
              data: trendSeries,
            },
          },
          {
            id: "w_worst_products_bar",
            componentType: "BarChart",
            props: {
              dataSourceKey: "analytics.worstProductsChart",
              title: "5 Lowest-Performing Products",
              subtitle: `Ranked ascending by ${windowDays}-day revenue`,
              xKey: "sku",
              valueFormat: "currency_paise",
              bars: [
                { dataKey: "revenuePaise", label: "Revenue", color: "#F59E0B" },
              ],
              data: worstProducts.products,
            },
          },
        ],
      },
      {
        id: "sec_rev_tables",
        title: "Product Lagging Breakdown & Recent Orders",
        columns: 2 as const,
        widgets: [
          {
            id: "w_worst_products_table",
            componentType: "DataTable",
            props: {
              dataSourceKey: "analytics.productsTable",
              title: "Bottom 5 Products Details",
              rowIdKey: "productId",
              maxRows: 5,
              columns: [
                { key: "sku", label: "SKU", align: "left", format: "text" },
                { key: "name", label: "Product", align: "left", format: "text" },
                { key: "unitsSold", label: "Units", align: "right", format: "number" },
                { key: "revenuePaise", label: "Revenue", align: "right", format: "currency_paise" },
              ],
              rows: worstProducts.products,
            },
          },
          {
            id: "w_recent_orders_table",
            componentType: "DataTable",
            props: {
              dataSourceKey: "analytics.ordersTable",
              title: "Recent Tenant Orders",
              rowIdKey: "id",
              maxRows: 8,
              columns: [
                { key: "orderNumber", label: "Order #", align: "left", format: "text" },
                { key: "customerName", label: "Customer", align: "left", format: "text" },
                { key: "status", label: "Status", align: "left", format: "badge" },
                { key: "totalPaise", label: "Total", align: "right", format: "currency_paise" },
              ],
              rows: ordersRes.orders,
            },
          },
          ...(supporting.workflowGraph ? [supporting.workflowGraph] : []),
          supporting.auditTimelineWidget,
        ],
      },
    ],
  };
}

async function buildSupportWorkspaceRaw(
  authCtx: AuthContext,
  wf: PersistedWorkflowView | null,
  intentId: string | null,
  filters: Record<string, string | number | boolean | null>
) {
  const statusFilter =
    typeof filters.status === "string" && filters.status ? filters.status : "all";
  const priorityFilter =
    typeof filters.priority === "string" ? filters.priority : "ALL";

  const [ticketsRes, auditEntries] = await Promise.all([
    listSupportTickets(authCtx.organizationId, { filter: statusFilter, limit: 150 }),
    fetchRecentAuditEntries(authCtx.organizationId, ["support."]),
  ]);

  let executives: Array<{
    userId: string;
    fullName: string;
    email: string;
    role: string;
  }> = [];
  if (isDatabaseConfigured() && prisma) {
    const memberships = await prisma.organizationMembership.findMany({
      where: {
        organizationId: authCtx.organizationId,
        role: { in: ["SUPPORT_EXECUTIVE", "MANAGER", "ADMINISTRATOR"] },
      },
      include: { user: { select: { id: true, fullName: true, email: true } } },
    });
    executives = memberships.map((m) => ({
      userId: m.user.id,
      fullName: m.user.fullName,
      email: m.user.email,
      role: m.role,
    }));
  }

  const refNow = getSeedReferenceDate().getTime();
  const enrichedTickets = ticketsRes.tickets
    .filter((t) =>
      priorityFilter === "ALL" ? true : t.priority === priorityFilter
    )
    .map((t) => {
      const createdMs = new Date(t.createdAt).getTime();
      const ageHours = Math.max(1, Math.round((refNow - createdMs) / 3600000));
      const slaStatus =
        t.slaRemainingHours <= 4
          ? "AT_RISK"
          : t.slaRemainingHours <= 12
          ? "WATCH"
          : "ON_TRACK";
      const category = t.subject.toLowerCase().includes("payment") || t.subject.toLowerCase().includes("refund")
        ? "Billing & Refunds"
        : t.subject.toLowerCase().includes("gst") || t.subject.toLowerCase().includes("invoice")
        ? "GST & Invoicing"
        : t.subject.toLowerCase().includes("delivery") || t.subject.toLowerCase().includes("shipment")
        ? "Logistics & Delivery"
        : "Order Operations";
      return {
        ...t,
        ageHours,
        slaStatus,
        category,
        assigneeDisplay: t.assignee ?? "Unassigned",
      };
    });

  const unresolved = enrichedTickets.filter((t) => t.status !== "RESOLVED");
  const highOrCritical = unresolved.filter(
    (t) => t.priority === "CRITICAL" || t.priority === "HIGH"
  );
  const unassignedHigh = highOrCritical.filter((t) => !t.assigneeUserId);
  const avgAge =
    unresolved.length > 0
      ? Math.round(
          unresolved.reduce((acc, t) => acc + t.ageHours, 0) / unresolved.length
        )
      : 0;

  const categoryCounts = new Map<string, number>();
  const priorityCounts = new Map<string, number>();
  for (const t of unresolved) {
    categoryCounts.set(t.category, (categoryCounts.get(t.category) ?? 0) + 1);
    priorityCounts.set(t.priority, (priorityCounts.get(t.priority) ?? 0) + 1);
  }
  const palette = ["#6366F1", "#8B5CF6", "#F59E0B", "#10B981"];
  const canAssign = hasPermission(authCtx.role, "tickets:assign");
  const firstUnassigned = unassignedHigh[0] ?? unresolved[0] ?? null;
  const targetExec = executives[0] ?? null;

  const supporting = buildWorkflowSupportingWidgets(wf, auditEntries);

  return {
    workspaceId: `ws_sup_${wf?.id ?? "live"}`,
    workspaceType: "SUPPORT_OPERATIONS" as const,
    title: "Support SLA & Triage Operations Workspace",
    subtitle: `${unresolved.length} unresolved tickets • ${executives.length} authorized assignees`,
    generatedAt: new Date().toISOString(),
    timezone: "Asia/Kolkata" as const,
    workflowId: wf?.id ?? null,
    intentId,
    dataSource: ticketsRes.dataSource,
    activeFilters: {
      status: statusFilter,
      priority: priorityFilter,
    },
    summaryBanner: {
      label: highOrCritical.length > 0 ? "SLA PRIORITY QUEUE" : "QUEUE HEALTHY",
      status: highOrCritical.length > 0 ? "warning" : "verified",
      message: `${highOrCritical.length} unresolved CRITICAL/HIGH tickets (${unassignedHigh.length} unassigned). Round-robin executive pool: ${executives.map((e) => e.fullName).join(", ") || "Active Support Team"}.`,
    },
    sections: [
      {
        id: "sec_sup_kpis",
        title: "Support Queue & SLA Telemetry",
        columns: 4 as const,
        widgets: [
          {
            id: "w_sup_unresolved",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "support.metrics",
              title: "Unresolved Queue",
              value: String(unresolved.length),
              subtitle: `Out of ${enrichedTickets.length} matched`,
              trend: "flat",
              tone: "indigo",
            },
          },
          {
            id: "w_sup_high",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "support.metrics",
              title: "Critical / High Priority",
              value: String(highOrCritical.length),
              subtitle: `${unassignedHigh.length} unassigned`,
              trend: "down",
              tone: "rose",
            },
          },
          {
            id: "w_sup_aging",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "support.metrics",
              title: "Average Ticket Age",
              value: `${avgAge}h`,
              subtitle: "Measured to workspace reference",
              trend: "flat",
              tone: "amber",
            },
          },
          {
            id: "w_sup_execs",
            componentType: "MetricCard",
            props: {
              dataSourceKey: "support.metrics",
              title: "Authorized Executives",
              value: String(executives.length),
              subtitle: executives.slice(0, 2).map((e) => e.fullName).join(", ") || authCtx.fullName,
              trend: "up",
              tone: "emerald",
            },
          },
        ],
      },
      {
        id: "sec_sup_controls",
        title: "Queue Filters & Deterministic Assignment",
        columns: 2 as const,
        widgets: [
          {
            id: "w_sup_filters",
            componentType: "FilterPanel",
            props: {
              dataSourceKey: "support.filters",
              title: "Ticket Filters",
              filters: [
                {
                  key: "status",
                  label: "Status",
                  type: "select",
                  value: statusFilter,
                  options: [
                    { label: "All Statuses", value: "all" },
                    { label: "Unassigned Only", value: "unassigned" },
                    { label: "Open", value: "OPEN" },
                    { label: "In Progress", value: "IN_PROGRESS" },
                  ],
                },
                {
                  key: "priority",
                  label: "Priority",
                  type: "select",
                  value: priorityFilter,
                  options: [
                    { label: "All Priorities", value: "ALL" },
                    { label: "Critical", value: "CRITICAL" },
                    { label: "High", value: "HIGH" },
                    { label: "Medium", value: "MEDIUM" },
                    { label: "Low", value: "LOW" },
                  ],
                },
              ],
            },
          },
          {
            id: "w_sup_actions",
            componentType: "ActionPanel",
            props: {
              dataSourceKey: "support.actions",
              title: "Deterministic Triage Actions",
              subtitle: canAssign
                ? "Assign highest-priority ticket to lowest-load executive."
                : "Read-only: Role lacks tickets:assign permission.",
              actions: [
                ...(firstUnassigned && targetExec
                  ? [
                      {
                        id: "act_assign_top",
                        label: `Assign ${firstUnassigned.ticketNumber} -> ${targetExec.fullName}`,
                        description: "Moves ticket IN_PROGRESS under authorized executive",
                        kind: "assign_ticket" as const,
                        ticketId: firstUnassigned.id,
                        assigneeUserId: targetExec.userId,
                        disabled: !canAssign,
                        disabledReason: canAssign
                          ? undefined
                          : `Role ${authCtx.roleLabel} cannot assign tickets`,
                        tone: "primary" as const,
                      },
                    ]
                  : []),
                {
                  id: "act_open_tickets",
                  label: "Open Full Support Console",
                  description: "Inspect all SLAs in /tickets",
                  kind: "navigate" as const,
                  route: "/tickets",
                  tone: "secondary" as const,
                  disabled: false,
                },
              ],
            },
          },
        ],
      },
      {
        id: "sec_sup_charts",
        title: "Category & Priority Distribution",
        columns: 2 as const,
        widgets: [
          {
            id: "w_sup_cat_pie",
            componentType: "PieChart",
            props: {
              dataSourceKey: "support.categoryPieChart",
              title: "Unresolved Tickets by Category",
              valueFormat: "number",
              data: Array.from(categoryCounts.entries()).map(
                ([name, value], idx) => ({
                  name,
                  value,
                  color: palette[idx % palette.length],
                })
              ),
            },
          },
          {
            id: "w_sup_pri_bar",
            componentType: "BarChart",
            props: {
              dataSourceKey: "support.priorityChart",
              title: "Unresolved Tickets by Priority",
              xKey: "priority",
              valueFormat: "number",
              bars: [{ dataKey: "count", label: "Tickets", color: "#6366F1" }],
              data: Array.from(priorityCounts.entries()).map(
                ([priority, count]) => ({ priority, count })
              ),
            },
          },
        ],
      },
      {
        id: "sec_sup_table",
        title: "Prioritized Support Queue",
        columns: 2 as const,
        widgets: [
          {
            id: "w_sup_tickets_table",
            componentType: "DataTable",
            colSpan: 2 as const,
            props: {
              dataSourceKey: "support.ticketsTable",
              title: "Active Ticket Queue",
              rowIdKey: "id",
              maxRows: 20,
              columns: [
                { key: "ticketNumber", label: "Ticket #", align: "left", format: "text" },
                { key: "subject", label: "Subject", align: "left", format: "text" },
                { key: "priority", label: "Priority", align: "left", format: "badge" },
                { key: "slaStatus", label: "SLA", align: "left", format: "badge" },
                { key: "assigneeDisplay", label: "Assignee", align: "left", format: "text" },
              ],
              rows: enrichedTickets,
            },
          },
          ...(supporting.workflowGraph ? [supporting.workflowGraph] : []),
          supporting.auditTimelineWidget,
        ],
      },
    ],
  };
}

export async function resolveDynamicWorkspace(
  authCtx: AuthContext,
  input: ResolveWorkspaceInput = {}
): Promise<ResolvedWorkspaceResponse> {
  let workflow: PersistedWorkflowView | null = null;
  if (input.workflowId) {
    workflow = await getPersistedWorkflow(authCtx, input.workflowId);
  } else if (!input.workspaceType && !input.intentId) {
    const recent = await listPersistedWorkflows(authCtx, 1);
    const firstId = recent.workflows[0]?.id;
    workflow = firstId ? await getPersistedWorkflow(authCtx, firstId) : null;
  }

  let intentDomain: string | null = null;
  let intentPrompt: string | null = null;
  let intentFilters: Record<string, unknown> = {};
  const targetIntentId = input.intentId ?? workflow?.intentId ?? null;

  if (targetIntentId && isDatabaseConfigured() && prisma) {
    const intentRow = await prisma.intent.findFirst({
      where: {
        id: targetIntentId,
        organizationId: authCtx.organizationId,
      },
    });
    if (intentRow) {
      intentDomain = intentRow.extractedDomain;
      intentPrompt = intentRow.rawPrompt;
      const sj = intentRow.structuredJson as Record<string, unknown> | null;
      if (sj && typeof sj.filters === "object" && sj.filters !== null) {
        intentFilters = sj.filters as Record<string, unknown>;
      }
    }
  }

  const workspaceType = inferWorkspaceType({
    explicitType: input.workspaceType,
    workflow,
    intentDomain,
    intentPrompt,
  });

  const mergedFilters: Record<string, string | number | boolean | null> = {
    ...(intentFilters as Record<string, string | number | boolean | null>),
    ...(input.filters ?? {}),
  };

  let rawSpec: unknown;
  if (workspaceType === "INVENTORY_INTELLIGENCE") {
    rawSpec = await buildInventoryWorkspaceRaw(
      authCtx,
      workflow,
      targetIntentId,
      mergedFilters
    );
  } else if (workspaceType === "REVENUE_INTELLIGENCE") {
    rawSpec = await buildRevenueWorkspaceRaw(
      authCtx,
      workflow,
      targetIntentId,
      mergedFilters
    );
  } else if (workspaceType === "SUPPORT_OPERATIONS") {
    rawSpec = await buildSupportWorkspaceRaw(
      authCtx,
      workflow,
      targetIntentId,
      mergedFilters
    );
  } else {
    rawSpec = await buildPaymentWorkspaceRaw(
      authCtx,
      workflow,
      targetIntentId,
      mergedFilters,
      input.selectedRecordId ?? null
    );
  }

  const validation: WorkspaceValidationResult = validateDynamicWorkspace(
    authCtx,
    rawSpec
  );
  if (!validation.spec) {
    throw new Error(
      `Workspace schema validation failed: ${validation.issues.join("; ")}`
    );
  }

  // Optional lightweight UI state checkpoint (never generates domain side-effects!)
  if (
    input.persistCheckpoint &&
    workflow &&
    isDatabaseConfigured() &&
    prisma
  ) {
    await prisma.workflowCheckpoint
      .upsert({
        where: {
          organizationId_idempotencyKey: {
            organizationId: authCtx.organizationId,
            idempotencyKey: `${workflow.id}:__WORKSPACE__`,
          },
        },
        update: {
          stateJson: {
            workspaceId: validation.spec.workspaceId,
            workspaceType: validation.spec.workspaceType,
            activeFilters: validation.spec.activeFilters,
            resolvedAt: validation.spec.generatedAt,
          } as object,
        },
        create: {
          organizationId: authCtx.organizationId,
          workflowId: workflow.id,
          stepKey: "__WORKSPACE__",
          idempotencyKey: `${workflow.id}:__WORKSPACE__`,
          stateJson: {
            workspaceId: validation.spec.workspaceId,
            workspaceType: validation.spec.workspaceType,
            activeFilters: validation.spec.activeFilters,
            resolvedAt: validation.spec.generatedAt,
          } as object,
        },
      })
      .catch(() => undefined);
  }

  const enrichedWorkspace: DynamicWorkspaceSpec = {
    ...validation.spec,
    recoveryStatus: workflow
      ? {
          workflowId: workflow.id,
          workflowCode: workflow.code,
          workflowStatus: workflow.status,
          completedCount: workflow.steps.filter((s) => s.status === "COMPLETED").length,
          pendingCount: workflow.steps.filter((s) => s.status !== "COMPLETED").length,
          checkpointReusedSteps: workflow.checkpointReusedSteps ?? [],
          recoveryHistory: workflow.recoveryHistory ?? [],
          canResume: Boolean(workflow.diagnostics?.canResume),
          canCancel:
            workflow.status === "PLANNED" ||
            workflow.status === "RUNNING" ||
            workflow.status === "AWAITING_APPROVAL",
          requiredIntervention: workflow.diagnostics?.requiredIntervention ?? null,
        }
      : null,
  };

  return {
    workspace: enrichedWorkspace,
    validation: {
      valid: validation.valid,
      issues: validation.issues,
      rejectedWidgetIds: validation.rejectedWidgetIds,
    },
    linkedWorkflow: workflow
      ? {
          id: workflow.id,
          code: workflow.code,
          title: workflow.title,
          status: workflow.status,
          verified: workflow.verified,
        }
      : null,
  };
}

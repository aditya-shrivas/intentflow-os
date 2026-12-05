import {
  PaymentStatus,
  TicketPriority,
  TicketStatus,
  WorkflowStatus,
} from "@prisma/client";
import { hasPermission, type AuthContext, type Permission } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { resolveRelativeDateInterval } from "@/lib/intent/date-resolver";
import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";
import { getRevenueAnalytics, rankProductPerformance } from "@/lib/services/analytics.service";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";
import { listSuppliersWithComparison } from "@/lib/services/suppliers.service";
import { listPayments } from "@/lib/services/payments.service";
import { listSupportTickets } from "@/lib/services/operations.service";
import { listApprovals } from "@/lib/services/approvals.service";
import { getMemoryStore } from "@/lib/services/memory-store";

export type RecommendationCategory =
  | "Payments"
  | "Inventory"
  | "Revenue"
  | "Support"
  | "Governance";

export type RecommendationSeverity = "critical" | "high" | "medium" | "info";

export interface ProactiveRecommendation {
  id: string;
  category: RecommendationCategory;
  severity: RecommendationSeverity;
  title: string;
  explanation: string;
  supportingMetrics: Record<string, string | number>;
  baselineComparison: string;
  dateRange: {
    label: string;
    fromIso: string;
    toIso: string;
    timezone: string;
  };
  affectedRecords: Array<{ id: string; label: string }>;
  suggestedObjective: string;
  requiredPermissions: Permission[];
  userAuthorized: boolean;
  relatedRoute: string;
  generatedAt: string;
}

export interface ProactiveBriefingResult {
  recommendations: ProactiveRecommendation[];
  insufficientDataNotices: string[];
  generatedAt: string;
  organizationName: string;
  dataSource: "database" | "local-seeded-fallback";
  aiUsed: false;
}

export interface RecommendationEvaluationInput {
  ctx: AuthContext;
  now: Date;
  refDate: Date;
  dataSource: "database" | "local-seeded-fallback";
  payments30d?: Array<{
    id: string;
    transactionRef: string;
    amountPaise: number;
    status: PaymentStatus | string;
    gateway: string;
    failureReason: string | null;
    attemptedAt: Date;
  }>;
  inventoryItems?: Array<{
    productId: string;
    sku: string;
    name: string;
    stockOnHand: number;
    reorderPoint: number;
    daysUntilStockout: number;
    preferredSupplierId: string | null;
  }>;
  uncoveredProductIds?: string[];
  revenue?: {
    currentRevenuePaise: number;
    previousRevenuePaise: number;
    deltaPct: number;
    currentOrdersCount: number;
    previousOrdersCount: number;
  };
  worstProducts?: Array<{
    productId: string;
    sku: string;
    name: string;
    revenuePaise: number;
    unitsSold: number;
  }>;
  tickets?: Array<{
    id: string;
    ticketNumber: string;
    priority: TicketPriority | string;
    status: TicketStatus | string;
    assigneeUserId: string | null;
    slaRemainingHours: number;
    createdAt: Date;
  }>;
  pendingApprovals?: Array<{
    id: string;
    actionKey: string;
    resourceRef: string;
    expiresAt: Date | null;
  }>;
  interruptedWorkflows?: Array<{
    id: string;
    code: string;
    title: string;
    status: WorkflowStatus | string;
  }>;
}

function formatInrCompact(paise: number): string {
  const inr = Math.round(paise / 100);
  return `₹${inr.toLocaleString("en-IN")}`;
}

/**
 * Deterministically evaluates proactive operational recommendations from real records.
 * Never fabricates metrics or baselines, never mutates data, and never invokes Gemini.
 */
export function evaluateRecommendationsFromSnapshot(
  input: RecommendationEvaluationInput
): ProactiveBriefingResult {
  const { ctx, now, refDate } = input;
  const generatedAt = now.toISOString();
  const recommendations: ProactiveRecommendation[] = [];
  const insufficientDataNotices: string[] = [];

  const range7d = resolveRelativeDateInterval("last_7_days");
  const range30d = resolveRelativeDateInterval("this_month");
  const rangeNext7d = resolveRelativeDateInterval("next_7_days");

  // 1. PAYMENTS INTELLIGENCE (requires payments:read)
  if (hasPermission(ctx.role, "payments:read")) {
    const payments = input.payments30d ?? [];
    const d7Ms = refDate.getTime() - 7 * 86400 * 1000;
    const recent7d = payments.filter((p) => p.attemptedAt.getTime() >= d7Ms);
    const baselinePrior = payments.filter((p) => p.attemptedAt.getTime() < d7Ms);

    if (recent7d.length === 0) {
      insufficientDataNotices.push(
        "Payments: Insufficient recent payment attempts in the trailing 7-day window to evaluate anomalies."
      );
    } else {
      const failed7d = recent7d.filter((p) => p.status === PaymentStatus.FAILED);
      const failedBaseline = baselinePrior.filter(
        (p) => p.status === PaymentStatus.FAILED
      );
      const rate7dPct = Number(
        ((failed7d.length / Math.max(1, recent7d.length)) * 100).toFixed(1)
      );
      const hasHistoricalBaseline = baselinePrior.length >= 5;
      const baselineRatePct = hasHistoricalBaseline
        ? Number(((failedBaseline.length / baselinePrior.length) * 100).toFixed(1))
        : null;

      if (!hasHistoricalBaseline) {
        insufficientDataNotices.push(
          "Payments: Insufficient historical baseline (>7d prior attempts < 5) to benchmark failure-rate drift."
        );
      }

      if (failed7d.length > 0) {
        const failedPaise = failed7d.reduce((s, p) => s + p.amountPaise, 0);
        const byCause = new Map<string, number>();
        const byGateway = new Map<string, number>();
        for (const p of failed7d) {
          const cause = p.failureReason || "UNSPECIFIED";
          byCause.set(cause, (byCause.get(cause) ?? 0) + 1);
          byGateway.set(p.gateway, (byGateway.get(p.gateway) ?? 0) + 1);
        }
        const topCause = Array.from(byCause.entries()).sort((a, b) => b[1] - a[1])[0];
        const topGateway = Array.from(byGateway.entries()).sort((a, b) => b[1] - a[1])[0];

        const isElevated =
          baselineRatePct !== null ? rate7dPct > baselineRatePct : failed7d.length >= 3;
        const reqPerms: Permission[] = [
          "payments:read",
          "payments:analyze",
          "reports:create",
          "notifications:send",
        ];

        recommendations.push({
          id: "rec_payments_7d_failures",
          category: "Payments",
          severity: isElevated || failedPaise >= 500_000 ? "high" : "medium",
          title:
            baselineRatePct !== null && rate7dPct > baselineRatePct
              ? `Elevated 7-day payment failure rate (${rate7dPct}% vs ${baselineRatePct}% baseline)`
              : `${failed7d.length} failed payments totaling ${formatInrCompact(failedPaise)} (7d)`,
          explanation: `Primary decline reason is ${topCause?.[0] ?? "N/A"} (${topCause?.[1] ?? 0}x) with highest concentration on ${topGateway?.[0] ?? "N/A"} (${topGateway?.[1] ?? 0} declines).`,
          supportingMetrics: {
            failedCount7d: failed7d.length,
            totalAttempts7d: recent7d.length,
            failureRate7dPct: rate7dPct,
            failedValueInr: formatInrCompact(failedPaise),
            topCause: `${topCause?.[0] ?? "N/A"} (${topCause?.[1] ?? 0})`,
            topGateway: `${topGateway?.[0] ?? "N/A"} (${topGateway?.[1] ?? 0})`,
          },
          baselineComparison:
            baselineRatePct !== null
              ? `Prior 23d baseline failure rate: ${baselineRatePct}% (${failedBaseline.length}/${baselinePrior.length})`
              : "Insufficient historical baseline (<5 prior attempts)",
          dateRange: {
            label: range7d.label,
            fromIso: range7d.fromIso,
            toIso: range7d.toIso,
            timezone: range7d.timezone,
          },
          affectedRecords: failed7d.slice(0, 5).map((p) => ({
            id: p.id,
            label: `${p.transactionRef} (${formatInrCompact(p.amountPaise)})`,
          })),
          suggestedObjective:
            "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.",
          requiredPermissions: reqPerms,
          userAuthorized: reqPerms.every((perm) => hasPermission(ctx.role, perm)),
          relatedRoute: "/payments",
          generatedAt,
        });
      }
    }
  }

  // 2. INVENTORY & SUPPLIER INTELLIGENCE (requires inventory:read)
  if (hasPermission(ctx.role, "inventory:read")) {
    const items = input.inventoryItems ?? [];
    if (items.length === 0) {
      insufficientDataNotices.push(
        "Inventory: No inventory telemetry rows found for this organization."
      );
    } else {
      const projectedStockouts = items.filter((i) => i.daysUntilStockout <= 7);
      const criticalStock = items.filter(
        (i) => i.stockOnHand <= Math.max(1, Math.floor(i.reorderPoint * 0.5))
      );
      const reorderCandidates = items.filter((i) => i.stockOnHand <= i.reorderPoint);
      const uncoveredCount = (input.uncoveredProductIds ?? []).length;

      if (projectedStockouts.length > 0 || reorderCandidates.length > 0) {
        const reqPerms: Permission[] = [
          "inventory:read",
          "suppliers:read",
          "purchase_orders:draft",
        ];
        recommendations.push({
          id: "rec_inventory_stockouts_7d",
          category: "Inventory",
          severity: projectedStockouts.length >= 5 ? "critical" : "high",
          title: `${projectedStockouts.length} SKUs projected to stock out within 7 days`,
          explanation: `${criticalStock.length} SKUs are in critical stock (<=50% reorder point), ${reorderCandidates.length} need reorder review${uncoveredCount > 0 ? `, and ${uncoveredCount} lack mapped SupplierProduct coverage` : ""}.`,
          supportingMetrics: {
            projectedStockouts7d: projectedStockouts.length,
            criticalSkus: criticalStock.length,
            belowReorderPoint: reorderCandidates.length,
            limitedSupplierCoverage: uncoveredCount,
          },
          baselineComparison: `${items.length} tracked SKUs vs reorder-point & daily run-rate thresholds`,
          dateRange: {
            label: rangeNext7d.label,
            fromIso: rangeNext7d.fromIso,
            toIso: rangeNext7d.toIso,
            timezone: rangeNext7d.timezone,
          },
          affectedRecords: projectedStockouts.slice(0, 5).map((i) => ({
            id: i.productId,
            label: `${i.sku} (${i.daysUntilStockout}d left)`,
          })),
          suggestedObjective:
            "Identify products likely to run out of stock in the next seven days, compare suitable suppliers, create a draft purchase order and request manager approval.",
          requiredPermissions: reqPerms,
          userAuthorized: reqPerms.every((perm) => hasPermission(ctx.role, perm)),
          relatedRoute: "/inventory",
          generatedAt,
        });
      }
    }
  }

  // 3. REVENUE & PRODUCT PERFORMANCE INTELLIGENCE (requires dashboard:read)
  if (hasPermission(ctx.role, "dashboard:read")) {
    const rev = input.revenue;
    const worst = input.worstProducts ?? [];
    if (!rev || rev.currentOrdersCount === 0) {
      insufficientDataNotices.push(
        "Revenue: Insufficient current-period order history to evaluate revenue shifts."
      );
    } else if (rev.previousRevenuePaise <= 0) {
      insufficientDataNotices.push(
        "Revenue: Insufficient prior-period baseline (prior 30d revenue is ₹0); cannot compute MoM percentage change."
      );
    } else if (rev.deltaPct < 0 || worst.length > 0) {
      const reqPerms: Permission[] = ["dashboard:read"];
      recommendations.push({
        id: "rec_revenue_period_shift",
        category: "Revenue",
        severity: rev.deltaPct <= -5 ? "high" : rev.deltaPct < 0 ? "medium" : "info",
        title:
          rev.deltaPct < 0
            ? `30-day revenue declined ${Math.abs(rev.deltaPct)}% vs prior period`
            : `30-day revenue ${rev.deltaPct >= 0 ? `+${rev.deltaPct}%` : `${rev.deltaPct}%`} with ${worst.length} low-velocity SKUs`,
        explanation: `Current 30d revenue is ${formatInrCompact(rev.currentRevenuePaise)} across ${rev.currentOrdersCount} orders vs ${formatInrCompact(rev.previousRevenuePaise)} (${rev.previousOrdersCount} orders) prior 30d.`,
        supportingMetrics: {
          currentRevenueInr: formatInrCompact(rev.currentRevenuePaise),
          previousRevenueInr: formatInrCompact(rev.previousRevenuePaise),
          deltaPct: `${rev.deltaPct >= 0 ? "+" : ""}${rev.deltaPct}%`,
          lowestSku: worst[0]
            ? `${worst[0].sku} (${formatInrCompact(worst[0].revenuePaise)})`
            : "None",
        },
        baselineComparison: `Prior 30d: ${formatInrCompact(rev.previousRevenuePaise)} (${rev.previousOrdersCount} orders)`,
        dateRange: {
          label: range30d.label,
          fromIso: range30d.fromIso,
          toIso: range30d.toIso,
          timezone: range30d.timezone,
        },
        affectedRecords: worst.slice(0, 5).map((p) => ({
          id: p.productId,
          label: `${p.sku} (${formatInrCompact(p.revenuePaise)})`,
        })),
        suggestedObjective:
          "Compare this month's revenue with last month and identify the five lowest-performing products.",
        requiredPermissions: reqPerms,
        userAuthorized: true,
        relatedRoute: "/reports",
        generatedAt,
      });
    }
  }

  // 4. SUPPORT QUEUE & ACTUAL SLA RISK (requires tickets:read)
  if (hasPermission(ctx.role, "tickets:read")) {
    const tickets = input.tickets ?? [];
    if (tickets.length === 0) {
      insufficientDataNotices.push(
        "Support: No support ticket records available for triage evaluation."
      );
    } else {
      const unresolved = tickets.filter(
        (t) =>
          t.status === TicketStatus.OPEN || t.status === TicketStatus.IN_PROGRESS
      );
      const highPriority = unresolved.filter(
        (t) =>
          t.priority === TicketPriority.HIGH || t.priority === TicketPriority.CRITICAL
      );
      const unassigned = unresolved.filter((t) => !t.assigneeUserId);
      const slaAtRisk = unresolved.filter((t) => t.slaRemainingHours <= 4);
      const agingThresholdMs = refDate.getTime() - 48 * 3600 * 1000;
      const aging = unresolved.filter(
        (t) => t.createdAt.getTime() <= agingThresholdMs
      );

      if (highPriority.length > 0 || unassigned.length > 0 || slaAtRisk.length > 0) {
        const reqPerms: Permission[] = ["tickets:read", "tickets:assign"];
        recommendations.push({
          id: "rec_support_triage_sla",
          category: "Support",
          severity: slaAtRisk.length > 0 || highPriority.length >= 5 ? "high" : "medium",
          title: `${highPriority.length} high-priority & ${slaAtRisk.length} SLA-at-risk unresolved tickets`,
          explanation: `${unassigned.length} unresolved tickets lack an assignee and ${aging.length} have remained open over 48 hours (${slaAtRisk.length} have <=4h on slaRemainingHours).`,
          supportingMetrics: {
            unresolvedTotal: unresolved.length,
            highOrUrgentPriority: highPriority.length,
            unassignedCount: unassigned.length,
            slaAtRiskLe4h: slaAtRisk.length,
            agingOver48h: aging.length,
          },
          baselineComparison: `${unresolved.length} unresolved out of ${tickets.length} sampled tickets`,
          dateRange: {
            label: range7d.label,
            fromIso: range7d.fromIso,
            toIso: range7d.toIso,
            timezone: range7d.timezone,
          },
          affectedRecords: (highPriority.length > 0 ? highPriority : unresolved)
            .slice(0, 5)
            .map((t) => ({
              id: t.id,
              label: `${t.ticketNumber} (${t.priority}, SLA ${t.slaRemainingHours}h)`,
            })),
          suggestedObjective:
            "Find all high-priority unresolved support tickets and assign them to eligible support executives.",
          requiredPermissions: reqPerms,
          userAuthorized: reqPerms.every((perm) => hasPermission(ctx.role, perm)),
          relatedRoute: "/tickets",
          generatedAt,
        });
      }
    }
  }

  // 5. GOVERNANCE: PENDING/EXPIRING APPROVALS & RECOVERABLE WORKFLOWS
  if (hasPermission(ctx.role, "purchase_orders:read")) {
    const pendingApprovals = input.pendingApprovals ?? [];
    const expiringThresholdMs = now.getTime() + 24 * 3600 * 1000;
    const expiringSoon = pendingApprovals.filter(
      (a) => a.expiresAt && a.expiresAt.getTime() <= expiringThresholdMs
    );

    if (pendingApprovals.length > 0) {
      const reqPerms: Permission[] = ["purchase_orders:approve"];
      recommendations.push({
        id: "rec_governance_pending_approvals",
        category: "Governance",
        severity: expiringSoon.length > 0 ? "high" : "medium",
        title: `${pendingApprovals.length} pending human approval${pendingApprovals.length > 1 ? "s" : ""} awaiting review`,
        explanation:
          expiringSoon.length > 0
            ? `${expiringSoon.length} approval request(s) expire within 24 hours; review What-If impacts and parameter hashes in Approval Center.`
            : `Manager or Administrator sign-off is required before paused workflows can continue safely.`,
        supportingMetrics: {
          pendingCount: pendingApprovals.length,
          expiringWithin24h: expiringSoon.length,
        },
        baselineComparison: "Server-enforced HITL approval policy",
        dateRange: {
          label: range7d.label,
          fromIso: range7d.fromIso,
          toIso: range7d.toIso,
          timezone: range7d.timezone,
        },
        affectedRecords: pendingApprovals.slice(0, 5).map((a) => ({
          id: a.id,
          label: `${a.actionKey} · ${a.resourceRef}`,
        })),
        suggestedObjective:
          "Identify products likely to run out of stock in the next seven days, compare suitable suppliers, create a draft purchase order and request manager approval.",
        requiredPermissions: reqPerms,
        userAuthorized: hasPermission(ctx.role, "purchase_orders:approve"),
        relatedRoute: "/approvals",
        generatedAt,
      });
    }
  }

  if (hasPermission(ctx.role, "dashboard:read")) {
    const recoverable = (input.interruptedWorkflows ?? []).filter(
      (w) => w.code !== "WF-2059" && w.code !== "WF-1435"
    );
    if (recoverable.length > 0) {
      recommendations.push({
        id: "rec_governance_recoverable_workflows",
        category: "Governance",
        severity: "medium",
        title: `${recoverable.length} partially completed/interrupted workflow${recoverable.length > 1 ? "s" : ""} need attention`,
        explanation: `Checkpointed state exists for ${recoverable.map((w) => w.code).join(", ")}. Inspect diagnostics and resume safely in Workflow Studio without duplicating writes.`,
        supportingMetrics: {
          interruptedCount: recoverable.length,
        },
        baselineComparison: "PostgreSQL checkpointed workflow registry",
        dateRange: {
          label: range7d.label,
          fromIso: range7d.fromIso,
          toIso: range7d.toIso,
          timezone: range7d.timezone,
        },
        affectedRecords: recoverable.slice(0, 5).map((w) => ({
          id: w.id,
          label: `${w.code} (${w.status})`,
        })),
        suggestedObjective: `Inspect interrupted workflow ${recoverable[0].code} in Workflow Studio.`,
        requiredPermissions: ["dashboard:read"],
        userAuthorized: true,
        relatedRoute: `/workflow-studio?workflowId=${encodeURIComponent(recoverable[0].id)}`,
        generatedAt,
      });
    }
  }

  return {
    recommendations,
    insufficientDataNotices,
    generatedAt,
    organizationName: ctx.organizationName,
    dataSource: input.dataSource,
    aiUsed: false,
  };
}

export async function getProactiveBriefing(
  ctx: AuthContext
): Promise<ProactiveBriefingResult> {
  const now = new Date();
  const refDate = getSeedReferenceDate();

  const canPay = hasPermission(ctx.role, "payments:read");
  const canInv = hasPermission(ctx.role, "inventory:read");
  const canRev = hasPermission(ctx.role, "dashboard:read");
  const canTickets = hasPermission(ctx.role, "tickets:read");
  const canApprovals = hasPermission(ctx.role, "purchase_orders:read");

  const [payRes, invRes, revRes, rankRes, ticketRes, approvalsRes, wfRows] =
    await Promise.all([
      canPay
        ? listPayments(ctx.organizationId, { windowDays: 30, limit: 1500 })
        : Promise.resolve(null),
      canInv
        ? listInventoryWithForecast(ctx.organizationId)
        : Promise.resolve(null),
      canRev
        ? getRevenueAnalytics(ctx.organizationId, 30)
        : Promise.resolve(null),
      canRev
        ? rankProductPerformance(ctx.organizationId, {
            order: "asc",
            limit: 5,
            windowDays: 30,
          })
        : Promise.resolve(null),
      canTickets
        ? listSupportTickets(ctx.organizationId, { limit: 250 })
        : Promise.resolve(null),
      canApprovals
        ? listApprovals(ctx, { status: "PENDING" })
        : Promise.resolve(null),
      canRev && isDatabaseConfigured() && prisma
        ? prisma.workflow.findMany({
            where: {
              organizationId: ctx.organizationId,
              status: { in: [WorkflowStatus.PARTIALLY_COMPLETED, WorkflowStatus.FAILED] },
              code: { notIn: ["WF-2059", "WF-1435"] },
            },
            orderBy: { createdAt: "desc" },
            take: 5,
            select: { id: true, code: true, title: true, status: true },
          })
        : canRev
        ? Promise.resolve(
            (
              (getMemoryStore() as unknown as {
                workflows?: Array<{
                  id: string;
                  organizationId: string;
                  code: string;
                  title: string;
                  status: WorkflowStatus;
                }>;
              }).workflows ?? []
            ).filter(
              (w) =>
                w.organizationId === ctx.organizationId &&
                (w.status === WorkflowStatus.PARTIALLY_COMPLETED ||
                  w.status === WorkflowStatus.FAILED)
            )
          )
        : Promise.resolve([]),
    ]);

  let uncoveredProductIds: string[] = [];
  if (invRes && invRes.items.length > 0 && hasPermission(ctx.role, "suppliers:read")) {
    const stockoutIds = invRes.items
      .filter((i) => i.daysUntilStockout <= 7)
      .map((i) => i.productId);
    if (stockoutIds.length > 0) {
      const supRes = await listSuppliersWithComparison(ctx.organizationId, {
        productIds: stockoutIds,
      });
      uncoveredProductIds = supRes.uncoveredProductIds;
    }
  }

  return evaluateRecommendationsFromSnapshot({
    ctx,
    now,
    refDate,
    dataSource:
      isDatabaseConfigured() && prisma ? "database" : "local-seeded-fallback",
    payments30d: payRes?.payments.map((p) => ({
      id: p.id,
      transactionRef: p.transactionRef,
      amountPaise: p.amountPaise,
      status: p.status,
      gateway: p.gateway,
      failureReason: p.failureReason,
      attemptedAt: new Date(p.attemptedAt),
    })),
    inventoryItems: invRes?.items.map((i) => ({
      productId: i.productId,
      sku: i.sku,
      name: i.name,
      stockOnHand: i.stockOnHand,
      reorderPoint: i.reorderPoint,
      daysUntilStockout: i.daysUntilStockout,
      preferredSupplierId: i.preferredSupplierId,
    })),
    uncoveredProductIds,
    revenue: revRes ?? undefined,
    worstProducts: rankRes?.products,
    tickets: ticketRes?.tickets.map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      priority: t.priority,
      status: t.status,
      assigneeUserId: t.assigneeUserId ?? null,
      slaRemainingHours: t.slaRemainingHours,
      createdAt: new Date(t.createdAt),
    })),
    pendingApprovals: approvalsRes?.approvals.map((a) => ({
      id: a.id,
      actionKey: a.actionKey,
      resourceRef: a.resourceRef,
      expiresAt: a.expiresAt ? new Date(a.expiresAt) : null,
    })),
    interruptedWorkflows: wfRows,
  });
}

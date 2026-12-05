import {
  ApprovalStatus,
  AuditOutcome,
  IntegrationStatus,
  OrderStatus,
  PaymentStatus,
  Prisma,
  Role,
} from "@prisma/client";
import { hasPermission, type AuthContext, AuthorizationError } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";
import { getMemoryStore } from "@/lib/services/memory-store";
import { writeStructuredAudit } from "@/lib/services/audit.service";

export type FailureClassification =
  | "RETRYABLE"
  | "RECOVERABLE"
  | "CLARIFICATION_REQUIRED"
  | "AUTHORIZATION_REQUIRED"
  | "TERMINAL";

export interface RecoveryEventRecord {
  id: string;
  timestamp: string;
  stepKey: string;
  actionKey: string;
  classification: FailureClassification;
  strategy:
    | "EXPONENTIAL_BACKOFF_RETRY"
    | "AUTHORIZED_FALLBACK"
    | "WRITE_RECONCILIATION"
    | "STALE_CLAIM_RECOVERY"
    | "CHECKPOINT_REUSE"
    | "PARTIAL_STOP";
  fallbackAction?: string;
  attempt: number;
  simulatedFault: boolean;
  recovered: boolean;
  message: string;
}

export const READ_ONLY_SIMULATABLE_ACTIONS = [
  "analytics.compareRevenue",
  "analytics.getRevenue",
  "analytics.rankProducts",
  "payments.analyzeFailures",
] as const;

export type SimulatableActionKey = (typeof READ_ONLY_SIMULATABLE_ACTIONS)[number];

export interface SimulationConfig {
  allowedInEnvironment: boolean;
  enabled: boolean;
  targetActionKey: SimulatableActionKey | null;
  reason: string;
  updatedBy: string | null;
  updatedAt: string | null;
}

export const DEMO_SIMULATION_KEY = "demo_failure_simulation";

export function isSimulationAllowed(): boolean {
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.ENABLE_DEMO_SIMULATION === "true"
  );
}

export async function getSimulationConfig(
  organizationId: string
): Promise<SimulationConfig> {
  const allowedInEnvironment = isSimulationAllowed();
  if (!allowedInEnvironment) {
    return {
      allowedInEnvironment: false,
      enabled: false,
      targetActionKey: null,
      reason: "Controlled failure simulation is disabled in unrestricted production.",
      updatedBy: null,
      updatedAt: null,
    };
  }

  if (isDatabaseConfigured() && prisma) {
    const row = await prisma.integration.findUnique({
      where: {
        organizationId_key: {
          organizationId,
          key: DEMO_SIMULATION_KEY,
        },
      },
    });
    const cfg = (row?.configJson ?? {}) as Record<string, unknown>;
    const target = cfg.targetActionKey as SimulatableActionKey | null | undefined;
    return {
      allowedInEnvironment: true,
      enabled: Boolean(row?.status === IntegrationStatus.ACTIVE && cfg.enabled),
      targetActionKey:
        target && READ_ONLY_SIMULATABLE_ACTIONS.includes(target) ? target : null,
      reason:
        typeof cfg.reason === "string"
          ? cfg.reason
          : "[DEV/DEMO] Simulated primary analytics outage for controlled recovery testing.",
      updatedBy: typeof cfg.updatedBy === "string" ? cfg.updatedBy : null,
      updatedAt: typeof cfg.updatedAt === "string" ? cfg.updatedAt : null,
    };
  }

  const mem = getMemoryStore() as unknown as {
    simulationByOrg?: Record<string, SimulationConfig>;
  };
  return (
    mem.simulationByOrg?.[organizationId] ?? {
      allowedInEnvironment: true,
      enabled: false,
      targetActionKey: null,
      reason: "[DEV/DEMO] Controlled simulation disabled.",
      updatedBy: null,
      updatedAt: null,
    }
  );
}

export async function setSimulationConfig(
  ctx: AuthContext,
  input: {
    enabled: boolean;
    targetActionKey?: SimulatableActionKey | null;
    reason?: string;
  }
): Promise<SimulationConfig> {
  if (ctx.role !== Role.ADMINISTRATOR || !hasPermission(ctx.role, "admin:manage")) {
    throw new AuthorizationError(
      "Forbidden: Only Administrators may configure failure simulation.",
      403
    );
  }
  if (!isSimulationAllowed()) {
    throw new AuthorizationError(
      "Failure simulation controls are disabled in production environments.",
      403
    );
  }

  const targetAction = input.enabled
    ? input.targetActionKey ?? "analytics.compareRevenue"
    : null;
  if (targetAction && !READ_ONLY_SIMULATABLE_ACTIONS.includes(targetAction)) {
    throw new Error(
      `Unsupported simulation target '${targetAction}'. Only read-only analytics actions may be simulated.`
    );
  }

  const next: SimulationConfig = {
    allowedInEnvironment: true,
    enabled: input.enabled,
    targetActionKey: targetAction,
    reason:
      input.reason ??
      "[DEV/DEMO] Simulated transient primary analytics timeout (504 Gateway Timeout).",
    updatedBy: `${ctx.fullName} (${ctx.roleLabel})`,
    updatedAt: new Date().toISOString(),
  };

  if (isDatabaseConfigured() && prisma) {
    await prisma.integration.upsert({
      where: {
        organizationId_key: {
          organizationId: ctx.organizationId,
          key: DEMO_SIMULATION_KEY,
        },
      },
      update: {
        status: next.enabled
          ? IntegrationStatus.ACTIVE
          : IntegrationStatus.DISABLED,
        configJson: next as unknown as Prisma.InputJsonValue,
      },
      create: {
        organizationId: ctx.organizationId,
        key: DEMO_SIMULATION_KEY,
        name: "Dev/Demo Controlled Failure Simulation",
        category: "Observability & Recovery",
        status: next.enabled
          ? IntegrationStatus.ACTIVE
          : IntegrationStatus.DISABLED,
        configJson: next as unknown as Prisma.InputJsonValue,
      },
    });
  } else {
    const mem = getMemoryStore() as unknown as {
      simulationByOrg?: Record<string, SimulationConfig>;
    };
    if (!mem.simulationByOrg) mem.simulationByOrg = {};
    mem.simulationByOrg[ctx.organizationId] = next;
  }

  await writeStructuredAudit(ctx, {
    actionKey: "simulation.configure",
    targetResource: targetAction ?? "all",
    outcome: AuditOutcome.VERIFIED,
    details: next.enabled
      ? `[DEV/DEMO] Enabled controlled failure simulation on ${targetAction}.`
      : "[DEV/DEMO] Reset failure simulation controls to healthy.",
    metadata: {
      simulated: true,
      enabled: next.enabled,
      targetActionKey: targetAction,
    },
  });

  return next;
}

export function classifyFailure(
  error: unknown,
  options?: {
    actionKey?: string;
    isSimulated?: boolean;
    hasFallback?: boolean;
  }
): FailureClassification {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  const lower = msg.toLowerCase();

  if (error instanceof AuthorizationError || /\b(forbidden|unauthorized|lacks|403|401|separation of duties|expired)\b/.test(lower)) {
    return "AUTHORIZATION_REQUIRED";
  }
  if (
    /\b(clarification required|missing|unresolved|not specified|no products selected|uncovered)\b/.test(
      lower
    )
  ) {
    return "CLARIFICATION_REQUIRED";
  }
  if (
    /\b(blocked by policy|immutable|cannot be deleted|rejected|cancelled|invalid input|validation failed)\b/.test(
      lower
    )
  ) {
    return "TERMINAL";
  }
  if (
    options?.isSimulated ||
    /\b(timeout|timed out|etimedout|econnreset|rate limit|429|503|504|temporarily unavailable)\b/.test(
      lower
    )
  ) {
    return options?.hasFallback ? "RECOVERABLE" : "RETRYABLE";
  }
  if (options?.hasFallback) {
    return "RECOVERABLE";
  }
  return "TERMINAL";
}

export interface FallbackExecutionResult {
  fallbackAction: string;
  output: Record<string, unknown>;
}

const FALLBACK_SUPPORT_MAP: Record<
  string,
  { fallbackAction: string; requiredPermission: "dashboard:read" | "payments:read" }
> = {
  "analytics.compareRevenue": {
    fallbackAction: "ledger.ordersDirectCompareFallback",
    requiredPermission: "dashboard:read",
  },
  "analytics.getRevenue": {
    fallbackAction: "ledger.ordersDirectAggregateFallback",
    requiredPermission: "dashboard:read",
  },
  "analytics.rankProducts": {
    fallbackAction: "ledger.orderItemsRankFallback",
    requiredPermission: "dashboard:read",
  },
  "payments.analyzeFailures": {
    fallbackAction: "ledger.paymentsDirectAggregateFallback",
    requiredPermission: "payments:read",
  },
};

export function hasAuthorizedFallback(actionKey: string): boolean {
  return actionKey in FALLBACK_SUPPORT_MAP;
}

/**
 * Executes an authorized read-only fallback against authoritative database records.
 * Never fabricates results or bypasses tenant/RBAC boundaries.
 */
export async function executeAuthorizedFallback(
  ctx: AuthContext,
  actionKey: string,
  params: Record<string, unknown>
): Promise<FallbackExecutionResult | null> {
  const spec = FALLBACK_SUPPORT_MAP[actionKey];
  if (!spec) return null;
  if (!hasPermission(ctx.role, spec.requiredPermission)) {
    throw new AuthorizationError(
      `Forbidden fallback '${spec.fallbackAction}': Role '${ctx.roleLabel}' lacks ${spec.requiredPermission}.`,
      403
    );
  }

  const refDate = getSeedReferenceDate();

  if (
    actionKey === "analytics.compareRevenue" ||
    actionKey === "analytics.getRevenue"
  ) {
    const windowDays = Number(params.windowDays ?? 30) || 30;
    const currentStart = new Date(refDate.getTime() - windowDays * 86400 * 1000);
    const previousStart = new Date(refDate.getTime() - windowDays * 2 * 86400 * 1000);

    const rows =
      isDatabaseConfigured() && prisma
        ? await prisma.order.findMany({
            where: {
              organizationId: ctx.organizationId,
              placedAt: { gte: previousStart },
              status: { not: OrderStatus.CANCELLED },
            },
            select: { totalPaise: true, placedAt: true },
          })
        : getMemoryStore().orders
            .filter(
              (o) =>
                o.organizationId === ctx.organizationId &&
                o.status !== OrderStatus.CANCELLED &&
                o.placedAt >= previousStart
            )
            .map((o) => ({ totalPaise: o.totalPaise, placedAt: o.placedAt }));

    let currentRevenuePaise = 0;
    let previousRevenuePaise = 0;
    let currentOrdersCount = 0;
    let previousOrdersCount = 0;
    for (const r of rows) {
      if (r.placedAt >= currentStart) {
        currentRevenuePaise += r.totalPaise;
        currentOrdersCount += 1;
      } else {
        previousRevenuePaise += r.totalPaise;
        previousOrdersCount += 1;
      }
    }
    const deltaPaise = currentRevenuePaise - previousRevenuePaise;
    const deltaPct =
      previousRevenuePaise > 0
        ? Number(((deltaPaise / previousRevenuePaise) * 100).toFixed(1))
        : 0;

    return {
      fallbackAction: spec.fallbackAction,
      output: {
        windowDays,
        currency: "INR",
        currentRevenuePaise,
        previousRevenuePaise,
        deltaPaise,
        deltaPct,
        currentOrdersCount,
        previousOrdersCount,
        recoveredViaFallback: true,
        fallbackAction: spec.fallbackAction,
      },
    };
  }

  if (actionKey === "analytics.rankProducts") {
    const order = params.order === "desc" ? "desc" : "asc";
    const limit = Math.min(Number(params.limit ?? 5) || 5, 25);
    const windowDays = Number(params.windowDays ?? 30) || 30;
    const windowStart = new Date(refDate.getTime() - windowDays * 86400 * 1000);

    const agg = new Map<
      string,
      {
        productId: string;
        sku: string;
        name: string;
        category: string;
        unitsSold: number;
        revenuePaise: number;
      }
    >();

    if (isDatabaseConfigured() && prisma) {
      const [products, items] = await Promise.all([
        prisma.product.findMany({
          where: { organizationId: ctx.organizationId },
          select: { id: true, sku: true, name: true, category: true },
        }),
        prisma.orderItem.findMany({
          where: {
            order: {
              organizationId: ctx.organizationId,
              placedAt: { gte: windowStart },
              status: { not: OrderStatus.CANCELLED },
            },
          },
          select: { productId: true, quantity: true, lineTotalPaise: true },
        }),
      ]);
      for (const p of products) {
        agg.set(p.id, {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          unitsSold: 0,
          revenuePaise: 0,
        });
      }
      for (const it of items) {
        const entry = agg.get(it.productId);
        if (entry) {
          entry.unitsSold += it.quantity;
          entry.revenuePaise += it.lineTotalPaise;
        }
      }
    }

    const sorted = Array.from(agg.values()).sort((a, b) =>
      order === "asc"
        ? a.revenuePaise - b.revenuePaise
        : b.revenuePaise - a.revenuePaise
    );

    return {
      fallbackAction: spec.fallbackAction,
      output: {
        windowDays,
        order,
        products: sorted.slice(0, limit),
        recoveredViaFallback: true,
        fallbackAction: spec.fallbackAction,
      },
    };
  }

  if (actionKey === "payments.analyzeFailures") {
    const windowDays = Number(params.windowDays ?? 7) || 7;
    const fromDate =
      typeof params.fromIso === "string"
        ? new Date(params.fromIso)
        : new Date(refDate.getTime() - windowDays * 86400 * 1000);
    const toDate =
      typeof params.toIso === "string" ? new Date(params.toIso) : refDate;

    const failedRows =
      isDatabaseConfigured() && prisma
        ? await prisma.payment.findMany({
            where: {
              organizationId: ctx.organizationId,
              status: PaymentStatus.FAILED,
              attemptedAt: { gte: fromDate, lte: toDate },
            },
            include: {
              order: {
                select: {
                  orderNumber: true,
                  customer: { select: { name: true } },
                },
              },
            },
            orderBy: { attemptedAt: "desc" },
          })
        : [];

    const causeMap = new Map<string, { count: number; totalPaise: number }>();
    let failedVolumePaise = 0;
    for (const r of failedRows) {
      failedVolumePaise += r.amountPaise;
      const code = r.failureCode ?? "GATEWAY_ERROR";
      const cur = causeMap.get(code) ?? { count: 0, totalPaise: 0 };
      cur.count += 1;
      cur.totalPaise += r.amountPaise;
      causeMap.set(code, cur);
    }

    const causes = Array.from(causeMap.entries())
      .map(([cause, val]) => ({
        cause,
        count: val.count,
        totalPaise: val.totalPaise,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      fallbackAction: spec.fallbackAction,
      output: {
        analysis: {
          windowDays,
          failedCount: failedRows.length,
          failedVolumePaise,
          causes,
        },
        sampleFailedPayments: failedRows.slice(0, 15).map((r) => ({
          id: r.id,
          transactionRef: r.transactionRef,
          orderNumber: r.order.orderNumber,
          customerName: r.order.customer.name,
          gateway: r.gateway,
          methodLabel: r.methodLabel,
          amountPaise: r.amountPaise,
          status: r.status,
          failureCode: r.failureCode,
          failureReason: r.failureReason,
          attemptedAt: r.attemptedAt.toISOString(),
        })),
        recoveredViaFallback: true,
        fallbackAction: spec.fallbackAction,
      },
    };
  }

  return null;
}

export interface ReconcileResult {
  reconciled: boolean;
  output?: Record<string, unknown>;
  message: string;
}

/**
 * Reconciles uncertain or interrupted writes BEFORE attempting another write.
 * Uses idempotency keys and workflow linkage in PostgreSQL to eliminate duplicates.
 */
export async function reconcileUncertainWrite(
  ctx: AuthContext,
  workflowId: string,
  stepKey: string,
  actionKey: string
): Promise<ReconcileResult> {
  if (!isDatabaseConfigured() || !prisma) {
    return { reconciled: false, message: "No database configured for reconciliation." };
  }

  const idemPrefix = `${workflowId}:${stepKey}`;

  if (actionKey === "purchaseOrders.createDraft") {
    const pos = await prisma.purchaseOrder.findMany({
      where: {
        organizationId: ctx.organizationId,
        OR: [
          { workflowId },
          { idempotencyKey: { startsWith: idemPrefix } },
        ],
      },
      include: {
        supplier: { select: { name: true } },
        items: { include: { product: { select: { sku: true, name: true } } } },
      },
    });
    if (pos.length > 0) {
      const formatted = pos.map((p) => ({
        id: p.id,
        poNumber: p.poNumber,
        supplierId: p.supplierId,
        supplierName: p.supplier.name,
        itemsSummary: p.items
          .map((i) => `${i.product.sku} (${i.quantity})`)
          .join(", "),
        items: p.items.map((i) => ({
          productId: i.productId,
          sku: i.product.sku,
          productName: i.product.name,
          quantity: i.quantity,
          unitCostPaise: i.unitCostPaise,
          lineTotalPaise: i.lineTotalPaise,
        })),
        totalPaise: p.totalPaise,
        status: p.status,
        requiresManagerApproval: p.requiresManagerApproval,
        notes: p.notes,
        createdAt: p.createdAt.toISOString(),
      }));
      const primary = formatted[0];
      return {
        reconciled: true,
        output: {
          purchaseOrder: primary,
          purchaseOrders: formatted,
          purchaseOrderId: primary.id,
          purchaseOrderIds: formatted.map((p) => p.id),
          poNumber: primary.poNumber,
          poNumbers: formatted.map((p) => p.poNumber),
          supplierId: primary.supplierId,
          supplierName: primary.supplierName,
          totalPaise: formatted.reduce((s, p) => s + p.totalPaise, 0),
        },
        message: `Reconciled existing persisted draft PO(s) [${formatted.map((p) => p.poNumber).join(", ")}] without creating duplicates.`,
      };
    }
  }

  if (actionKey === "purchaseOrders.requestApproval") {
    const approval = await prisma.approval.findFirst({
      where: {
        organizationId: ctx.organizationId,
        workflowId,
      },
      orderBy: { createdAt: "desc" },
    });
    if (approval) {
      const params = (approval.actionParamsJson ?? {}) as {
        purchaseOrderId?: string;
        purchaseOrderIds?: string[];
      };
      return {
        reconciled: true,
        output: {
          approvalId: approval.id,
          status: approval.status,
          targetActionKey: approval.actionKey,
          parameterHash: approval.parameterHash,
          purchaseOrderId: params.purchaseOrderId ?? "",
          purchaseOrderIds: params.purchaseOrderIds ?? (params.purchaseOrderId ? [params.purchaseOrderId] : []),
          estimatedCostPaise: approval.estimatedCostPaise ?? 0,
          whatIfPreview: approval.whatIfPreviewJson,
        },
        message: `Reconciled interrupted approval '${approval.id}' (${approval.status}) without duplicating Approval record.`,
      };
    }
  }

  if (actionKey === "reports.generate") {
    const report = await prisma.report.findFirst({
      where: {
        organizationId: ctx.organizationId,
        OR: [{ idempotencyKey: idemPrefix }, { workflowId }],
      },
      orderBy: { createdAt: "desc" },
    });
    if (report) {
      return {
        reconciled: true,
        output: {
          report: {
            ...report,
            createdAt: report.createdAt.toISOString(),
          },
          reportId: report.id,
          reportNumber: report.reportNumber,
        },
        message: `Reconciled persisted report '${report.reportNumber}' cleanly without duplicate generation.`,
      };
    }
  }

  return {
    reconciled: false,
    message: `No existing write artifact found for '${actionKey}' (${idemPrefix}).`,
  };
}

export async function sleepWithJitter(baseMs: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 45);
  await new Promise((r) => setTimeout(r, baseMs + jitter));
}

export { ApprovalStatus };

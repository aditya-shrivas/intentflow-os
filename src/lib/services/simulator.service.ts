import { PaymentStatus, PurchaseOrderStatus } from "@prisma/client";
import { z } from "zod";
import { hasPermission, type AuthContext, type Permission, AuthorizationError } from "@/lib/auth/rbac";
import { getActionById } from "@/lib/actions/registry";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { resolveRelativeDateInterval } from "@/lib/intent/date-resolver";
import { buildApplicationContext } from "@/lib/intent/context-engine";
import { planAndPersistWorkflow } from "@/lib/workflow/planner";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";
import { listSuppliersWithComparison } from "@/lib/services/suppliers.service";
import { listPayments } from "@/lib/services/payments.service";
import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";

export const SupplierStrategySchema = z.enum([
  "lowest_cost",
  "shortest_lead_time",
  "balanced",
]);

export type SupplierStrategy = z.infer<typeof SupplierStrategySchema>;

export const ProcurementSimulationInputSchema = z.object({
  horizonDays: z.number().int().min(1).max(30).default(7),
  maxBudgetInr: z.number().min(0).max(1_000_000_000).default(500_000),
  safetyStockMultiplierPct: z.number().int().min(0).max(200).default(100),
  maxLeadTimeDays: z.number().int().min(1).max(60).optional(),
  preferredSupplierIds: z.array(z.string().max(80)).max(25).default([]),
  selectedProductIds: z.array(z.string().max(80)).max(100).default([]),
  customQuantities: z.record(z.string(), z.number().int().min(1).max(100_000)).default({}),
  strategy: SupplierStrategySchema.default("balanced"),
});

export type ProcurementSimulationInput = z.infer<
  typeof ProcurementSimulationInputSchema
>;

export const PaymentSimulationInputSchema = z.object({
  windowDays: z.number().int().min(1).max(90).default(7),
  minAmountInr: z.number().min(0).max(1_000_000_000).optional(),
  maxAmountInr: z.number().min(0).max(1_000_000_000).optional(),
  gateway: z.string().max(40).optional(),
  failureCategory: z.string().max(80).optional(),
  selectedPaymentIds: z.array(z.string().max(80)).max(100).default([]),
  reportScope: z.enum(["failed_only", "all_gateway_attempts"]).default("failed_only"),
});

export type PaymentSimulationInput = z.infer<typeof PaymentSimulationInputSchema>;

export const WorkflowImpactInputSchema = z.object({
  objective: z.string().min(3).max(800),
  domain: z.enum(["procurement", "payments", "revenue", "support"]).default("procurement"),
  horizonDays: z.number().int().min(1).max(30).optional(),
  maxBudgetInr: z.number().min(0).optional(),
  selectedRecordIds: z.array(z.string().max(80)).max(50).default([]),
});

export interface SimulatedSkuDecision {
  productId: string;
  sku: string;
  name: string;
  category: string;
  currentStock: number;
  reorderPoint: number;
  safetyStockApplied: number;
  dailyRunRate: number;
  daysUntilStockout: number;
  projectedDemand: number;
  forecastShortageQty: number;
  suggestedOrderQty: number;
  eligibleSuppliersCount: number;
  chosenSupplierId: string | null;
  chosenSupplierName: string | null;
  chosenSupplierUnitPaise: number | null;
  chosenSupplierLeadTimeDays: number | null;
  estimatedLineCostPaise: number;
  covered: boolean;
  exclusionReason: string | null;
}

export interface ProcurementSimulationResult {
  mode: "procurement";
  isPreviewOnly: true;
  snapshotTimestamp: string;
  dataSource: "database" | "local-seeded-fallback";
  currency: "INR";
  config: ProcurementSimulationInput;
  summary: {
    atRiskSkuCount: number;
    coveredSkuCount: number;
    excludedSkuCount: number;
    totalForecastShortageUnits: number;
    coveredShortageUnits: number;
    maxBudgetPaise: number;
    estimatedTotalCostPaise: number;
    remainingBudgetPaise: number;
    budgetUtilizationPct: number;
    avgLeadTimeDays: number;
    maxLeadTimeDays: number;
    eligibleSuppliersUsed: number;
  };
  skuDecisions: SimulatedSkuDecision[];
  supplierBreakdown: Array<{
    supplierId: string;
    supplierName: string;
    leadTimeDays: number;
    skuCount: number;
    totalUnits: number;
    estimatedCostPaise: number;
  }>;
  missingDataNotices: string[];
  assumptions: string[];
  risks: string[];
  requiredPermissions: Permission[];
  requiredApprovals: string[];
  userAuthorizedForConversion: boolean;
}

export interface PaymentSimulationResult {
  mode: "payments";
  isPreviewOnly: true;
  snapshotTimestamp: string;
  dataSource: "database" | "local-seeded-fallback";
  currency: "INR";
  config: PaymentSimulationInput;
  dateRange: {
    label: string;
    fromIso: string;
    toIso: string;
    timezone: string;
  };
  summary: {
    totalAttemptsInScope: number;
    matchingFailedCount: number;
    matchingFailedVolumePaise: number;
    failureRatePct: number | null;
    failureRateDenominatorNote: string;
  };
  commonCauses: Array<{ cause: string; count: number; volumePaise: number }>;
  gatewayDistribution: Array<{
    gateway: string;
    attemptsCount: number;
    failedCount: number;
    failedVolumePaise: number;
  }>;
  matchedTransactions: Array<{
    id: string;
    transactionRef: string;
    orderNumber: string;
    customerName: string;
    gateway: string;
    amountPaise: number;
    failureReason: string | null;
    attemptedAt: string;
  }>;
  proposedReportPreview: {
    title: string;
    category: "PAYMENT_AUDIT";
    willPersistDuringSimulation: false;
  };
  proposedNotificationAudience: string;
  requiredPermissions: Permission[];
  userAuthorizedForReportWorkflow: boolean;
}

export interface WorkflowImpactSimulationResult {
  mode: "workflow_impact";
  isPreviewOnly: true;
  snapshotTimestamp: string;
  objective: string;
  proposedActions: Array<{
    actionId: string;
    domain: string;
    description: string;
    riskLevel: string;
    approvalRequired: boolean;
    verificationMethod: string;
    requiredPermissions: string[];
    userAuthorized: boolean;
    estimatedCostMs: number;
    possibleRecoveryPath: string;
  }>;
  distinctions: {
    estimatedTotalCostMs: number;
    databaseFactsNotice: string;
    modelProposedNotice: string;
    executedResultsNotice: string;
  };
  affectedRecordsSummary: string;
  expectedStateChanges: string[];
  approvalRequirements: string[];
}

function chooseSupplierCandidate(
  candidates: Array<{
    supplierId: string;
    supplierName: string;
    supplierUnitPaise: number;
    minOrderQuantity: number;
    leadTimeDays: number;
    isPreferredMapping: boolean;
    reliabilityPct: number;
  }>,
  strategy: SupplierStrategy
) {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    if (strategy === "lowest_cost") {
      if (a.supplierUnitPaise !== b.supplierUnitPaise) {
        return a.supplierUnitPaise - b.supplierUnitPaise;
      }
      return a.leadTimeDays - b.leadTimeDays;
    }
    if (strategy === "shortest_lead_time") {
      if (a.leadTimeDays !== b.leadTimeDays) {
        return a.leadTimeDays - b.leadTimeDays;
      }
      return a.supplierUnitPaise - b.supplierUnitPaise;
    }
    // Balanced strategy: normalize unit cost + lead time penalty + reliability bonus (deterministic)
    const scoreA =
      a.supplierUnitPaise / 1000 + a.leadTimeDays * 40 - a.reliabilityPct * 0.5;
    const scoreB =
      b.supplierUnitPaise / 1000 + b.leadTimeDays * 40 - b.reliabilityPct * 0.5;
    return scoreA - scoreB;
  });
  return sorted[0] ?? null;
}

/**
 * Pure deterministic evaluator reusable cleanly in both API and unit tests.
 */
export function evaluateProcurementSimulation(params: {
  input: ProcurementSimulationInput;
  ctx: AuthContext;
  snapshotTimestamp: string;
  dataSource: "database" | "local-seeded-fallback";
  items: Array<{
    productId: string;
    sku: string;
    name: string;
    category: string;
    stockOnHand: number;
    reorderPoint: number;
    safetyStock: number;
    dailyRunRate: number;
    daysUntilStockout: number;
  }>;
  mappings: Array<{
    productId: string;
    supplierId: string;
    supplierName: string;
    supplierUnitPaise: number;
    minOrderQuantity: number;
    leadTimeDays: number;
    isPreferredMapping: boolean;
    reliabilityPct: number;
  }>;
}): ProcurementSimulationResult {
  const { input, ctx, snapshotTimestamp, dataSource, items, mappings } = params;
  const maxBudgetPaise = Math.round(input.maxBudgetInr * 100);
  const missingDataNotices: string[] = [];

  if (items.length === 0) {
    missingDataNotices.push("No inventory records found for this organization.");
  }
  if (mappings.length === 0) {
    missingDataNotices.push("No SupplierProduct catalog mappings available.");
  }

  // Scope products: explicit selection or forecast-at-risk within configured horizon
  const scopedItems =
    input.selectedProductIds.length > 0
      ? items.filter((i) => input.selectedProductIds.includes(i.productId))
      : items.filter(
          (i) =>
            i.daysUntilStockout <= input.horizonDays ||
            i.stockOnHand <= i.reorderPoint
        );

  // Sort most urgent stockout runway first for deterministic budget allocation
  const prioritizedItems = [...scopedItems].sort(
    (a, b) => a.daysUntilStockout - b.daysUntilStockout
  );

  let remainingBudgetPaise = maxBudgetPaise;
  const skuDecisions: SimulatedSkuDecision[] = [];
  const supplierAgg = new Map<
    string,
    {
      supplierId: string;
      supplierName: string;
      leadTimeDays: number;
      skuCount: number;
      totalUnits: number;
      estimatedCostPaise: number;
    }
  >();

  for (const item of prioritizedItems) {
    const projectedDemand = Math.ceil(item.dailyRunRate * input.horizonDays);
    const safetyStockApplied = Math.round(
      (item.safetyStock * input.safetyStockMultiplierPct) / 100
    );
    const forecastShortageQty = Math.max(
      0,
      projectedDemand + safetyStockApplied - item.stockOnHand
    );
    const rawOrderQty =
      input.customQuantities[item.productId] ??
      (forecastShortageQty > 0
        ? forecastShortageQty
        : Math.max(0, item.reorderPoint - item.stockOnHand));

    let productMappings = mappings.filter((m) => m.productId === item.productId);
    if (input.preferredSupplierIds.length > 0) {
      productMappings = productMappings.filter((m) =>
        input.preferredSupplierIds.includes(m.supplierId)
      );
    }
    if (input.maxLeadTimeDays !== undefined) {
      productMappings = productMappings.filter(
        (m) => m.leadTimeDays <= input.maxLeadTimeDays!
      );
    }

    if (rawOrderQty <= 0) {
      skuDecisions.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        category: item.category,
        currentStock: item.stockOnHand,
        reorderPoint: item.reorderPoint,
        safetyStockApplied,
        dailyRunRate: item.dailyRunRate,
        daysUntilStockout: item.daysUntilStockout,
        projectedDemand,
        forecastShortageQty: 0,
        suggestedOrderQty: 0,
        eligibleSuppliersCount: productMappings.length,
        chosenSupplierId: null,
        chosenSupplierName: null,
        chosenSupplierUnitPaise: null,
        chosenSupplierLeadTimeDays: null,
        estimatedLineCostPaise: 0,
        covered: true,
        exclusionReason: null,
      });
      continue;
    }

    const chosen = chooseSupplierCandidate(productMappings, input.strategy);
    if (!chosen) {
      skuDecisions.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        category: item.category,
        currentStock: item.stockOnHand,
        reorderPoint: item.reorderPoint,
        safetyStockApplied,
        dailyRunRate: item.dailyRunRate,
        daysUntilStockout: item.daysUntilStockout,
        projectedDemand,
        forecastShortageQty,
        suggestedOrderQty: rawOrderQty,
        eligibleSuppliersCount: 0,
        chosenSupplierId: null,
        chosenSupplierName: null,
        chosenSupplierUnitPaise: null,
        chosenSupplierLeadTimeDays: null,
        estimatedLineCostPaise: 0,
        covered: false,
        exclusionReason:
          input.maxLeadTimeDays !== undefined ||
          input.preferredSupplierIds.length > 0
            ? "No eligible supplier matching lead-time or supplier filter."
            : "No eligible SupplierProduct price mapping.",
      });
      continue;
    }

    const effectiveQty = Math.max(rawOrderQty, chosen.minOrderQuantity);
    const lineCostPaise = effectiveQty * chosen.supplierUnitPaise;

    if (lineCostPaise > remainingBudgetPaise) {
      skuDecisions.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        category: item.category,
        currentStock: item.stockOnHand,
        reorderPoint: item.reorderPoint,
        safetyStockApplied,
        dailyRunRate: item.dailyRunRate,
        daysUntilStockout: item.daysUntilStockout,
        projectedDemand,
        forecastShortageQty,
        suggestedOrderQty: effectiveQty,
        eligibleSuppliersCount: productMappings.length,
        chosenSupplierId: chosen.supplierId,
        chosenSupplierName: chosen.supplierName,
        chosenSupplierUnitPaise: chosen.supplierUnitPaise,
        chosenSupplierLeadTimeDays: chosen.leadTimeDays,
        estimatedLineCostPaise: lineCostPaise,
        covered: false,
        exclusionReason: `Excluded by budget limit (line cost ₹${(
          lineCostPaise / 100
        ).toLocaleString("en-IN")} > remaining ₹${(
          remainingBudgetPaise / 100
        ).toLocaleString("en-IN")}).`,
      });
      continue;
    }

    remainingBudgetPaise -= lineCostPaise;
    skuDecisions.push({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      category: item.category,
      currentStock: item.stockOnHand,
      reorderPoint: item.reorderPoint,
      safetyStockApplied,
      dailyRunRate: item.dailyRunRate,
      daysUntilStockout: item.daysUntilStockout,
      projectedDemand,
      forecastShortageQty,
      suggestedOrderQty: effectiveQty,
      eligibleSuppliersCount: productMappings.length,
      chosenSupplierId: chosen.supplierId,
      chosenSupplierName: chosen.supplierName,
      chosenSupplierUnitPaise: chosen.supplierUnitPaise,
      chosenSupplierLeadTimeDays: chosen.leadTimeDays,
      estimatedLineCostPaise: lineCostPaise,
      covered: true,
      exclusionReason: null,
    });

    const curSup = supplierAgg.get(chosen.supplierId) ?? {
      supplierId: chosen.supplierId,
      supplierName: chosen.supplierName,
      leadTimeDays: chosen.leadTimeDays,
      skuCount: 0,
      totalUnits: 0,
      estimatedCostPaise: 0,
    };
    curSup.skuCount += 1;
    curSup.totalUnits += effectiveQty;
    curSup.estimatedCostPaise += lineCostPaise;
    supplierAgg.set(chosen.supplierId, curSup);
  }

  const coveredWithSpend = skuDecisions.filter(
    (s) => s.covered && s.estimatedLineCostPaise > 0
  );
  const excludedSkus = skuDecisions.filter((s) => !s.covered);
  const estimatedTotalCostPaise = maxBudgetPaise - remainingBudgetPaise;
  const leadTimes = coveredWithSpend
    .map((s) => s.chosenSupplierLeadTimeDays ?? 0)
    .filter((d) => d > 0);

  const reqPerms: Permission[] = [
    "inventory:read",
    "suppliers:read",
    "purchase_orders:draft",
  ];

  const risks: string[] = [
    "Preview only: stock on hand and supplier pricing are revalidated before workflow execution.",
  ];
  if (excludedSkus.length > 0) {
    risks.push(
      `${excludedSkus.length} SKU(s) remain uncovered under current budget or supplier constraints.`
    );
  }
  if (estimatedTotalCostPaise >= 50_000_000) {
    risks.push(
      "Estimated spend >= ₹5,00,000 triggers mandatory dual-control separation of duties on approval."
    );
  }

  return {
    mode: "procurement",
    isPreviewOnly: true,
    snapshotTimestamp,
    dataSource,
    currency: "INR",
    config: input,
    summary: {
      atRiskSkuCount: prioritizedItems.length,
      coveredSkuCount: skuDecisions.filter((s) => s.covered).length,
      excludedSkuCount: excludedSkus.length,
      totalForecastShortageUnits: skuDecisions.reduce(
        (sum, s) => sum + s.forecastShortageQty,
        0
      ),
      coveredShortageUnits: skuDecisions
        .filter((s) => s.covered)
        .reduce((sum, s) => sum + s.forecastShortageQty, 0),
      maxBudgetPaise,
      estimatedTotalCostPaise,
      remainingBudgetPaise,
      budgetUtilizationPct:
        maxBudgetPaise > 0
          ? Number(((estimatedTotalCostPaise / maxBudgetPaise) * 100).toFixed(1))
          : 0,
      avgLeadTimeDays:
        leadTimes.length > 0
          ? Number(
              (
                leadTimes.reduce((s, v) => s + v, 0) / leadTimes.length
              ).toFixed(1)
            )
          : 0,
      maxLeadTimeDays: leadTimes.length > 0 ? Math.max(...leadTimes) : 0,
      eligibleSuppliersUsed: supplierAgg.size,
    },
    skuDecisions,
    supplierBreakdown: Array.from(supplierAgg.values()).sort(
      (a, b) => b.estimatedCostPaise - a.estimatedCostPaise
    ),
    missingDataNotices,
    assumptions: [
      `Daily consumption velocity held constant across ${input.horizonDays}-day horizon.`,
      `Safety stock scaled by ${input.safetyStockMultiplierPct}% (${input.strategy.replace(/_/g, " ")} selection).`,
      "Purchase orders stay in APPROVED draft state upon approval; vendor submission is excluded.",
    ],
    risks,
    requiredPermissions: reqPerms,
    requiredApprovals: ["purchaseOrders.approveDraft (Manager or Administrator)"],
    userAuthorizedForConversion: reqPerms.every((p) => hasPermission(ctx.role, p)),
  };
}

export async function runProcurementSimulation(
  ctx: AuthContext,
  rawInput: unknown
): Promise<ProcurementSimulationResult> {
  if (!hasPermission(ctx.role, "inventory:read") || !hasPermission(ctx.role, "suppliers:read")) {
    throw new AuthorizationError(
      `Forbidden: Role '${ctx.roleLabel}' lacks inventory/supplier read permission for procurement simulation.`,
      403
    );
  }
  const input = ProcurementSimulationInputSchema.parse(rawInput ?? {});
  const invRes = await listInventoryWithForecast(ctx.organizationId);
  const scopedIds =
    input.selectedProductIds.length > 0
      ? input.selectedProductIds
      : invRes.items
          .filter(
            (i) =>
              i.daysUntilStockout <= input.horizonDays ||
              i.stockOnHand <= i.reorderPoint
          )
          .map((i) => i.productId);

  const supRes = await listSuppliersWithComparison(ctx.organizationId, {
    productIds: scopedIds,
  });
  const supNameMap = new Map(
    supRes.suppliers.map((s) => [
      s.id,
      { name: s.name, reliabilityPct: s.reliabilityPct },
    ])
  );

  return evaluateProcurementSimulation({
    input,
    ctx,
    snapshotTimestamp: new Date().toISOString(),
    dataSource: invRes.dataSource,
    items: invRes.items.map((i) => ({
      productId: i.productId,
      sku: i.sku,
      name: i.name,
      category: i.category,
      stockOnHand: i.stockOnHand,
      reorderPoint: i.reorderPoint,
      safetyStock: i.safetyStock,
      dailyRunRate: i.dailyRunRate,
      daysUntilStockout: i.daysUntilStockout,
    })),
    mappings: supRes.eligibleMappings.map((m) => ({
      productId: m.productId,
      supplierId: m.supplierId,
      supplierName: supNameMap.get(m.supplierId)?.name ?? m.supplierId,
      supplierUnitPaise: m.supplierUnitPaise,
      minOrderQuantity: m.minOrderQuantity,
      leadTimeDays: m.leadTimeDays,
      isPreferredMapping: m.isPreferredMapping,
      reliabilityPct: supNameMap.get(m.supplierId)?.reliabilityPct ?? 90,
    })),
  });
}

export async function compareProcurementScenarios(
  ctx: AuthContext,
  scenarioAInput: unknown,
  scenarioBInput: unknown
) {
  const [scenarioA, scenarioB] = await Promise.all([
    runProcurementSimulation(ctx, scenarioAInput),
    runProcurementSimulation(ctx, scenarioBInput),
  ]);

  return {
    mode: "compare_procurement" as const,
    snapshotTimestamp: scenarioA.snapshotTimestamp,
    scenarioA,
    scenarioB,
    deltas: {
      estimatedCostDiffPaise:
        scenarioB.summary.estimatedTotalCostPaise -
        scenarioA.summary.estimatedTotalCostPaise,
      coveredSkuDiff:
        scenarioB.summary.coveredSkuCount - scenarioA.summary.coveredSkuCount,
      excludedSkuDiff:
        scenarioB.summary.excludedSkuCount - scenarioA.summary.excludedSkuCount,
      coveredShortageUnitsDiff:
        scenarioB.summary.coveredShortageUnits -
        scenarioA.summary.coveredShortageUnits,
      avgLeadTimeDiffDays: Number(
        (
          scenarioB.summary.avgLeadTimeDays - scenarioA.summary.avgLeadTimeDays
        ).toFixed(1)
      ),
      budgetUtilizationDiffPct: Number(
        (
          scenarioB.summary.budgetUtilizationPct -
          scenarioA.summary.budgetUtilizationPct
        ).toFixed(1)
      ),
    },
  };
}

export async function runPaymentSimulation(
  ctx: AuthContext,
  rawInput: unknown
): Promise<PaymentSimulationResult> {
  if (!hasPermission(ctx.role, "payments:read")) {
    throw new AuthorizationError(
      `Forbidden: Role '${ctx.roleLabel}' lacks 'payments:read' permission.`,
      403
    );
  }
  const input = PaymentSimulationInputSchema.parse(rawInput ?? {});
  const interval = resolveRelativeDateInterval(
    input.windowDays <= 1
      ? "today"
      : input.windowDays <= 7
      ? "last_7_days"
      : "this_month"
  );
  const refDate = getSeedReferenceDate();
  const windowStart = new Date(
    refDate.getTime() - input.windowDays * 86400 * 1000
  );

  const allRes = await listPayments(ctx.organizationId, {
    windowDays: input.windowDays,
    limit: 1500,
  });

  const inScope = allRes.payments.filter((p) => {
    const dt = new Date(p.attemptedAt);
    if (dt < windowStart) return false;
    if (
      input.gateway &&
      input.gateway !== "ALL" &&
      p.gateway !== input.gateway
    ) {
      return false;
    }
    if (
      input.minAmountInr !== undefined &&
      p.amountPaise < Math.round(input.minAmountInr * 100)
    ) {
      return false;
    }
    if (
      input.maxAmountInr !== undefined &&
      p.amountPaise > Math.round(input.maxAmountInr * 100)
    ) {
      return false;
    }
    if (
      input.selectedPaymentIds.length > 0 &&
      !input.selectedPaymentIds.includes(p.id)
    ) {
      return false;
    }
    return true;
  });

  const matchingFailed = inScope.filter((p) => {
    if (p.status !== PaymentStatus.FAILED) return false;
    if (
      input.failureCategory &&
      input.failureCategory !== "ALL" &&
      (p.failureReason ?? "UNSPECIFIED") !== input.failureCategory
    ) {
      return false;
    }
    return true;
  });

  const totalAttemptsInScope = inScope.length;
  const matchingFailedVolumePaise = matchingFailed.reduce(
    (s, p) => s + p.amountPaise,
    0
  );
  const failureRatePct =
    totalAttemptsInScope > 0
      ? Number(
          ((matchingFailed.length / totalAttemptsInScope) * 100).toFixed(1)
        )
      : null;

  const byCause = new Map<string, { count: number; volumePaise: number }>();
  const byGateway = new Map<
    string,
    { attemptsCount: number; failedCount: number; failedVolumePaise: number }
  >();
  for (const p of inScope) {
    const gw = byGateway.get(p.gateway) ?? {
      attemptsCount: 0,
      failedCount: 0,
      failedVolumePaise: 0,
    };
    gw.attemptsCount += 1;
    if (p.status === PaymentStatus.FAILED) {
      if (
        !input.failureCategory ||
        input.failureCategory === "ALL" ||
        (p.failureReason ?? "UNSPECIFIED") === input.failureCategory
      ) {
        gw.failedCount += 1;
        gw.failedVolumePaise += p.amountPaise;
      }
    }
    byGateway.set(p.gateway, gw);
  }
  for (const f of matchingFailed) {
    const key = f.failureReason ?? "UNSPECIFIED";
    const cur = byCause.get(key) ?? { count: 0, volumePaise: 0 };
    cur.count += 1;
    cur.volumePaise += f.amountPaise;
    byCause.set(key, cur);
  }

  const reqPerms: Permission[] = [
    "payments:read",
    "payments:analyze",
    "reports:create",
    "notifications:send",
  ];

  return {
    mode: "payments",
    isPreviewOnly: true,
    snapshotTimestamp: new Date().toISOString(),
    dataSource: allRes.dataSource,
    currency: "INR",
    config: input,
    dateRange: {
      label: `Trailing ${input.windowDays} days`,
      fromIso: windowStart.toISOString(),
      toIso: interval.toIso,
      timezone: interval.timezone,
    },
    summary: {
      totalAttemptsInScope,
      matchingFailedCount: matchingFailed.length,
      matchingFailedVolumePaise,
      failureRatePct,
      failureRateDenominatorNote:
        totalAttemptsInScope > 0
          ? `${matchingFailed.length} matching failed transactions / ${totalAttemptsInScope} total payment attempts in filtered window`
          : "No payment attempts in filtered scope (cannot divide by zero)",
    },
    commonCauses: Array.from(byCause.entries())
      .map(([cause, v]) => ({ cause, ...v }))
      .sort((a, b) => b.count - a.count),
    gatewayDistribution: Array.from(byGateway.entries()).map(([gateway, v]) => ({
      gateway,
      ...v,
    })),
    matchedTransactions: matchingFailed.slice(0, 25).map((p) => ({
      id: p.id,
      transactionRef: p.transactionRef,
      orderNumber: p.orderNumber,
      customerName: p.customerName,
      gateway: p.gateway,
      amountPaise: p.amountPaise,
      failureReason: p.failureReason,
      attemptedAt: p.attemptedAt,
    })),
    proposedReportPreview: {
      title: `Payment Failure Simulation Preview (${input.windowDays}d · ${matchingFailed.length} declines)`,
      category: "PAYMENT_AUDIT",
      willPersistDuringSimulation: false,
    },
    proposedNotificationAudience: "Finance Department (in-app notification on live execution)",
    requiredPermissions: reqPerms,
    userAuthorizedForReportWorkflow: reqPerms.every((p) =>
      hasPermission(ctx.role, p)
    ),
  };
}

export async function runWorkflowImpactPreview(
  ctx: AuthContext,
  rawInput: unknown
): Promise<WorkflowImpactSimulationResult> {
  const input = WorkflowImpactInputSchema.parse(rawInput ?? {});
  const domainCaps: Record<typeof input.domain, string[]> = {
    procurement: [
      "inventory.identifyShortages",
      "suppliers.compare",
      "purchaseOrders.createDraft",
      "purchaseOrders.requestApproval",
      "purchaseOrders.approveDraft",
    ],
    payments: [
      "payments.analyzeFailures",
      "reports.generate",
      "reports.verify",
      "notifications.notifyDepartment",
    ],
    revenue: [
      "analytics.compareRevenue",
      "analytics.rankProducts",
      "reports.generate",
    ],
    support: ["support.searchTickets", "support.assignTicket"],
  };

  const fallbackMap: Record<string, string> = {
    "analytics.compareRevenue": "ledger.ordersDirectCompareFallback",
    "analytics.rankProducts": "ledger.orderItemsRankFallback",
    "payments.analyzeFailures": "ledger.paymentsDirectAggregateFallback",
  };

  const proposedActions = domainCaps[input.domain]
    .map((id) => getActionById(id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a))
    .map((a) => ({
      actionId: a.actionId,
      domain: a.domain,
      description: a.description,
      riskLevel: a.riskLevel,
      approvalRequired: a.approvalRequired,
      verificationMethod:
        a.actionId === "reports.verify"
          ? "Live PostgreSQL report content re-check"
          : a.actionId === "purchaseOrders.approveDraft"
          ? "PO APPROVED state + line total verification"
          : "Independent PostgreSQL postcondition check",
      requiredPermissions: a.requiredPermissions,
      userAuthorized: a.requiredPermissions.every((p) =>
        hasPermission(ctx.role, p)
      ),
      estimatedCostMs: a.estimatedCostMs,
      possibleRecoveryPath:
        fallbackMap[a.actionId] ??
        (a.retryBehavior === "IDEMPOTENT_RETRY"
          ? "Bounded exponential-backoff retry (read-only)"
          : "Idempotency checkpoint + safe pause/reconcile"),
    }));

  const estimatedTotalCostMs = proposedActions.reduce(
    (sum, a) => sum + a.estimatedCostMs,
    0
  );

  const existingDraftsCount =
    isDatabaseConfigured() && prisma && input.domain === "procurement"
      ? await prisma.purchaseOrder.count({
          where: {
            organizationId: ctx.organizationId,
            status: PurchaseOrderStatus.PENDING_APPROVAL,
          },
        })
      : 0;

  return {
    mode: "workflow_impact",
    isPreviewOnly: true,
    snapshotTimestamp: new Date().toISOString(),
    objective: input.objective,
    proposedActions,
    distinctions: {
      estimatedTotalCostMs,
      databaseFactsNotice: `Verified against live ${ctx.organizationName} records (${existingDraftsCount} currently pending approval POs).`,
      modelProposedNotice:
        "Simulation proposes structured steps only; no workflow, PO, report, or notification is written yet.",
      executedResultsNotice:
        "Actual measured timings and outputs are created only after you convert & explicitly execute the reviewed workflow.",
    },
    affectedRecordsSummary:
      input.domain === "procurement"
        ? `At-risk SKUs (horizon ${input.horizonDays ?? 7}d) & SupplierProduct catalog`
        : input.domain === "payments"
        ? "Tenant-scoped failed Payment attempts & aggregate causes"
        : input.domain === "revenue"
        ? "Order revenue windows & SKU sales rankings"
        : "Unresolved High/Critical SupportTickets & eligible support assignees",
    expectedStateChanges:
      input.domain === "procurement"
        ? [
            "Creates grouped supplier PO drafts in PENDING_APPROVAL.",
            "Pauses workflow in AWAITING_APPROVAL for Manager/Admin review.",
            "Transitions drafts to APPROVED on approval (never submits automatically).",
          ]
        : input.domain === "payments"
        ? [
            "Generates a verified PAYMENT_AUDIT Report in PostgreSQL.",
            "Creates in-app Finance department Notifications.",
          ]
        : input.domain === "revenue"
        ? ["Produces comparative revenue & lowest-SKU report and adaptive workspace."]
        : ["Assigns high-priority open tickets cleanly and verifies database ownership."],
    approvalRequirements: proposedActions
      .filter((a) => a.approvalRequired)
      .map((a) => `${a.actionId} (${a.riskLevel})`),
  };
}

/**
 * Safely converts a validated simulation preview into a PLANNED workflow via existing planner.
 * Revalidates live database state & permissions; NEVER auto-executes or auto-submits POs.
 */
export async function convertSimulationToReviewedWorkflow(
  ctx: AuthContext,
  input: {
    mode: "procurement" | "payments";
    procurement?: ProcurementSimulationInput;
    payments?: PaymentSimulationInput;
    snapshotTimestamp?: string;
    expectedCoveredCount?: number;
    expectedCostPaise?: number;
  }
) {
  const buildCtx = await buildApplicationContext(ctx, {
    currentRoute: "/simulator",
    selectedRecordIds:
      input.mode === "procurement"
        ? input.procurement?.selectedProductIds ?? []
        : input.payments?.selectedPaymentIds ?? [],
  });

  if (input.mode === "procurement") {
    if (!hasPermission(ctx.role, "purchase_orders:draft")) {
      throw new AuthorizationError(
        `Forbidden: Role '${ctx.roleLabel}' lacks 'purchase_orders:draft' permission to plan procurement drafts.`,
        403
      );
    }
    const revalidated = await runProcurementSimulation(
      ctx,
      input.procurement ?? {}
    );
    const driftWarnings: string[] = [];
    if (
      typeof input.expectedCoveredCount === "number" &&
      input.expectedCoveredCount !== revalidated.summary.coveredSkuCount
    ) {
      driftWarnings.push(
        `Live stock/supplier state changed: covered SKUs shifted from ${input.expectedCoveredCount} to ${revalidated.summary.coveredSkuCount}.`
      );
    }
    if (
      typeof input.expectedCostPaise === "number" &&
      input.expectedCostPaise !== revalidated.summary.estimatedTotalCostPaise
    ) {
      driftWarnings.push(
        `Live procurement cost shifted from ₹${(input.expectedCostPaise / 100).toLocaleString("en-IN")} to ₹${(revalidated.summary.estimatedTotalCostPaise / 100).toLocaleString("en-IN")}.`
      );
    }

    const coveredProductIds = revalidated.skuDecisions
      .filter((s) => s.covered && s.suggestedOrderQty > 0)
      .map((s) => s.productId);

    const planned = await planAndPersistWorkflow(ctx, {
      structuredIntent: {
        originalObjective: `Identify products likely to run out of stock in the next ${revalidated.config.horizonDays} days, compare suitable suppliers (${revalidated.config.strategy.replace(/_/g, " ")}), create draft purchase orders under ₹${revalidated.config.maxBudgetInr.toLocaleString("en-IN")} budget and request manager approval.`,
        detectedLanguage: "en",
        normalizedEnglishObjective: `Forecast stockouts (${revalidated.config.horizonDays}d), compare eligible suppliers, create PO drafts within ₹${revalidated.config.maxBudgetInr}, request Manager approval.`,
        intentCategory: "PROCUREMENT",
        businessDomain: "Inventory",
        entities: [],
        relativeDateToken: "next_7_days",
        dateRange: {
          windowDays: revalidated.config.horizonDays,
          label: `Next ${revalidated.config.horizonDays} days`,
          timezone: "Asia/Kolkata",
        },
        filters: {
          maxDaysUntilStockout: revalidated.config.horizonDays,
        },
        selectedRecordIds: coveredProductIds,
        requestedOperation: "simulation_converted_procurement_draft_approval",
        requestedOperations: [],
        expectedOutcome:
          "Supplier-grouped PO drafts created and paused for mandatory Manager approval (no automatic submission).",
        requiredCapabilities: [
          "inventory.identifyShortages",
          "suppliers.compare",
          "purchaseOrders.createDraft",
          "purchaseOrders.requestApproval",
          "purchaseOrders.approveDraft",
        ],
        missingInformation: [],
        isAmbiguous: false,
        needsClarification: false,
        clarificationQuestion: null,
        unsupportedReason: null,
        isFullyActionable: true,
        hasPartialOrBlockedOperations: false,
        confidence: 1,
        uncertaintyNotes: null,
      },
      context: buildCtx,
    });

    return {
      workflow: planned,
      revalidatedSummary: revalidated.summary,
      driftWarnings,
      requiresExplicitExecution: true as const,
    };
  }

  // Payments conversion
  if (
    !hasPermission(ctx.role, "payments:analyze") ||
    !hasPermission(ctx.role, "reports:create")
  ) {
    throw new AuthorizationError(
      `Forbidden: Role '${ctx.roleLabel}' lacks payment analysis / report permissions.`,
      403
    );
  }
  const revalidatedPay = await runPaymentSimulation(ctx, input.payments ?? {});
  const planned = await planAndPersistWorkflow(ctx, {
    structuredIntent: {
      originalObjective: `Analyze failed payments from the last ${revalidatedPay.config.windowDays} days${revalidatedPay.config.minAmountInr ? ` above ₹${revalidatedPay.config.minAmountInr}` : ""}, identify common causes, generate a report and notify the finance department.`,
      detectedLanguage: "en",
      normalizedEnglishObjective: `Analyze failed payments (${revalidatedPay.config.windowDays}d), generate audit report, notify Finance.`,
      intentCategory: "ANALYSIS",
      businessDomain: "Payments",
      entities: [],
      relativeDateToken: "last_7_days",
      dateRange: {
        windowDays: revalidatedPay.config.windowDays,
        fromIso: revalidatedPay.dateRange.fromIso,
        toIso: revalidatedPay.dateRange.toIso,
        label: revalidatedPay.dateRange.label,
        timezone: "Asia/Kolkata",
      },
      filters: {
        status: "FAILED",
        ...(revalidatedPay.config.minAmountInr
          ? { minAmountInr: revalidatedPay.config.minAmountInr }
          : {}),
      },
      selectedRecordIds: revalidatedPay.config.selectedPaymentIds,
      requestedOperation: "simulation_converted_payment_investigation",
      requestedOperations: [],
      expectedOutcome:
        "Verified payment failure analysis report and Finance in-app notification.",
      requiredCapabilities: [
        "payments.analyzeFailures",
        "reports.generate",
        "reports.verify",
        "notifications.notifyDepartment",
      ],
      missingInformation: [],
      isAmbiguous: false,
      needsClarification: false,
      clarificationQuestion: null,
      unsupportedReason: null,
      isFullyActionable: true,
      hasPartialOrBlockedOperations: false,
      confidence: 1,
      uncertaintyNotes: null,
    },
    context: buildCtx,
  });

  return {
    workflow: planned,
    revalidatedSummary: revalidatedPay.summary,
    driftWarnings: [],
    requiresExplicitExecution: true as const,
  };
}

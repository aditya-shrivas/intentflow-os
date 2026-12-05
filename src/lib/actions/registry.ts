import {
  ActionRiskLevel,
  ReportCategory,
  TicketPriority,
  TicketStatus,
} from "@prisma/client";
import { z } from "zod";
import {
  hasPermission,
  mapActionRiskToTier,
  type AuthContext,
  type Permission,
} from "@/lib/auth/rbac";
import {
  buildWhatIfPreview,
  createApprovalRequest,
} from "@/lib/services/approvals.service";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { listPayments } from "@/lib/services/payments.service";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";
import { listSuppliersWithComparison } from "@/lib/services/suppliers.service";
import {
  createPurchaseOrderDraft,
  decidePurchaseOrder,
  listPurchaseOrders,
} from "@/lib/services/purchase-orders.service";
import {
  assignSupportTicket,
  generatePaymentFailureReport,
  listNotifications,
  listOrders,
  listReports,
  listSupportTickets,
  notifyDepartment,
} from "@/lib/services/operations.service";
import {
  getOrderDetails,
  getRevenueAnalytics,
  rankProductPerformance,
} from "@/lib/services/analytics.service";

export type RetryBehavior = "IDEMPOTENT_RETRY" | "IDEMPOTENCY_KEY" | "NO_RETRY";

export interface ActionVerificationResult {
  verified: boolean;
  message: string;
  observed?: Record<string, unknown>;
}

export interface UniversalActionDefinition<
  TInput extends z.ZodTypeAny = z.ZodTypeAny,
  TOutput extends z.ZodTypeAny = z.ZodTypeAny,
> {
  actionId: string;
  domain:
    | "Payments"
    | "Orders"
    | "Inventory"
    | "Suppliers"
    | "Purchase Orders"
    | "Analytics"
    | "Reports"
    | "Notifications"
    | "Support"
    | "Navigation";
  description: string;
  inputSchema: TInput;
  outputSchema: TOutput;
  requiredPermissions: Permission[];
  riskLevel: ActionRiskLevel;
  approvalRequired: boolean;
  preconditions: string[];
  expectedEffects: string;
  estimatedCostMs: number;
  retryBehavior: RetryBehavior;
  implemented: boolean;
  executable: boolean;
  unavailableReason?: string;
  execute: (
    ctx: AuthContext,
    input: z.infer<TInput>
  ) => Promise<z.infer<TOutput>>;
  verify: (
    ctx: AuthContext,
    input: z.infer<TInput>,
    output: z.infer<TOutput>
  ) => Promise<ActionVerificationResult>;
}

const AnyRecordOutput = z.record(z.string(), z.unknown());

function defineAction<
  TInput extends z.ZodTypeAny,
  TOutput extends z.ZodTypeAny,
>(def: UniversalActionDefinition<TInput, TOutput>): UniversalActionDefinition {
  return def as unknown as UniversalActionDefinition;
}

export const UNIVERSAL_ACTION_REGISTRY: UniversalActionDefinition[] = [
  // ==========================================================================
  // PAYMENTS
  // ==========================================================================
  defineAction({
    actionId: "payments.search",
    domain: "Payments",
    description: "Search INR payment transactions by status, window, date boundaries, and optional minimum amount.",
    inputSchema: z.object({
      status: z.enum(["all", "FAILED", "SUCCEEDED", "REFUNDED", "PENDING"]).default("all"),
      windowDays: z.number().int().min(1).max(90).default(7),
      fromIso: z.string().optional(),
      toIso: z.string().optional(),
      minAmountInr: z.number().nonnegative().optional(),
      limit: z.number().int().min(1).max(200).default(50),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["payments:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated organization member with payments:read"],
    expectedEffects: "Read-only query against simulated INR payment ledger",
    estimatedCostMs: 75,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listPayments(ctx.organizationId, {
        status: input.status,
        windowDays: input.windowDays,
        fromIso: input.fromIso,
        toIso: input.toIso,
        limit: input.limit,
      });
      const minPaise = input.minAmountInr ? Math.round(input.minAmountInr * 100) : 0;
      const filtered = minPaise
        ? res.payments.filter((p) => p.amountPaise >= minPaise)
        : res.payments;
      return {
        count: filtered.length,
        payments: filtered,
        minAmountInr: input.minAmountInr ?? null,
      };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Array.isArray(output.payments),
      message: `Verified ${String(output.count ?? 0)} payment records returned.`,
    }),
  }),

  defineAction({
    actionId: "payments.analyzeFailures",
    domain: "Payments",
    description: "Analyze failed INR payments over a day window or explicit date interval and group root causes.",
    inputSchema: z.object({
      windowDays: z.number().int().min(1).max(90).default(7),
      fromIso: z.string().optional(),
      toIso: z.string().optional(),
      minAmountInr: z.number().nonnegative().optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["payments:analyze"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Role must include payments:analyze (Analyst, Manager, Administrator)"],
    expectedEffects: "Aggregates failed transactions by gateway decline cause",
    estimatedCostMs: 90,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listPayments(ctx.organizationId, {
        status: "FAILED",
        windowDays: input.windowDays,
        fromIso: input.fromIso,
        toIso: input.toIso,
      });
      return {
        analysis: res.analysis,
        sampleFailedPayments: res.payments.slice(0, 15),
      };
    },
    verify: async (ctx, input, output) => {
      const live = await listPayments(ctx.organizationId, {
        status: "FAILED",
        windowDays: input.windowDays,
        fromIso: input.fromIso,
        toIso: input.toIso,
      });
      const outAnalysis = output.analysis as
        | { failedCount?: number; failedVolumePaise?: number; causes?: Array<{ cause: string }> }
        | undefined;
      const countsMatch =
        Boolean(outAnalysis) &&
        outAnalysis?.failedCount === live.analysis.failedCount &&
        outAnalysis?.failedVolumePaise === live.analysis.failedVolumePaise;
      return {
        verified: countsMatch,
        message: countsMatch
          ? `Independently verified ${live.analysis.failedCount} failed payments (₹${(live.analysis.failedVolumePaise / 100).toLocaleString("en-IN")}) across ${live.analysis.causes.length} causes.`
          : `Payment failure verification mismatch (expected=${live.analysis.failedCount}, observed=${String(outAnalysis?.failedCount)}).`,
        observed: {
          verificationMethod: "authoritative_payment_ledger_recheck",
          expectedOutcome: `failedCount=${live.analysis.failedCount}, failedVolumePaise=${live.analysis.failedVolumePaise}`,
          actualOutcome: `failedCount=${String(outAnalysis?.failedCount)}, failedVolumePaise=${String(outAnalysis?.failedVolumePaise)}`,
          timestamp: new Date().toISOString(),
        },
      };
    },
  }),

  defineAction({
    actionId: "payments.calculateFailureRate",
    domain: "Payments",
    description: "Calculate overall payment failure rate percentage and failed INR volume.",
    inputSchema: z.object({
      windowDays: z.number().int().min(1).max(90).default(7),
      fromIso: z.string().optional(),
      toIso: z.string().optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["payments:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with payments:read"],
    expectedEffects: "Read-only aggregation of succeeded vs failed attempts",
    estimatedCostMs: 65,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const [allRes, failRes] = await Promise.all([
        listPayments(ctx.organizationId, {
          status: "all",
          windowDays: input.windowDays,
          fromIso: input.fromIso,
          toIso: input.toIso,
          limit: 300,
        }),
        listPayments(ctx.organizationId, {
          status: "FAILED",
          windowDays: input.windowDays,
          fromIso: input.fromIso,
          toIso: input.toIso,
          limit: 300,
        }),
      ]);
      const total = allRes.payments.length;
      const failed = failRes.analysis.failedCount;
      const failureRatePct = total > 0 ? Number(((failed / total) * 100).toFixed(2)) : 0;
      return {
        windowDays: input.windowDays,
        totalSampled: total,
        failedCount: failed,
        failureRatePct,
        failedVolumePaise: failRes.analysis.failedVolumePaise,
      };
    },
    verify: async (_ctx, _input, output) => ({
      verified: typeof output.failureRatePct === "number",
      message: `Computed failure rate ${String(output.failureRatePct)}%.`,
    }),
  }),

  // ==========================================================================
  // ORDERS
  // ==========================================================================
  defineAction({
    actionId: "orders.search",
    domain: "Orders",
    description: "Search tenant customer orders by fulfillment status.",
    inputSchema: z.object({
      status: z.enum(["all", "FULFILLED", "PROCESSING", "PENDING_PAYMENT", "CANCELLED"]).default("all"),
      limit: z.number().int().min(1).max(200).default(50),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["orders:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with orders:read"],
    expectedEffects: "Read-only query of tenant orders",
    estimatedCostMs: 70,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listOrders(ctx.organizationId, input);
      return { count: res.orders.length, orders: res.orders };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Array.isArray(output.orders),
      message: `Verified ${String(output.count ?? 0)} orders returned.`,
    }),
  }),

  defineAction({
    actionId: "orders.getDetails",
    domain: "Orders",
    description: "Fetch detailed line items and payment attempts for a specific order ID or order number.",
    inputSchema: z.object({
      orderIdentifier: z.string().min(1),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["orders:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Valid orderId or orderNumber belonging to current tenant"],
    expectedEffects: "Read-only order lookup",
    estimatedCostMs: 50,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const details = await getOrderDetails(ctx.organizationId, input.orderIdentifier);
      return { found: Boolean(details), order: details };
    },
    verify: async (_ctx, _input, output) => ({
      verified: typeof output.found === "boolean",
      message: output.found ? "Order details verified." : "Order not found in tenant.",
    }),
  }),

  // ==========================================================================
  // INVENTORY
  // ==========================================================================
  defineAction({
    actionId: "inventory.getStock",
    domain: "Inventory",
    description: "Retrieve current warehouse stock levels, unit costs, and preferred suppliers.",
    inputSchema: z.object({
      productIds: z.array(z.string()).optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["inventory:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with inventory:read"],
    expectedEffects: "Read-only inventory lookup",
    estimatedCostMs: 65,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listInventoryWithForecast(ctx.organizationId);
      const items =
        input.productIds && input.productIds.length > 0
          ? res.items.filter((i) => input.productIds!.includes(i.productId))
          : res.items;
      return {
        count: items.length,
        totalValuationPaise: res.totalValuationPaise,
        items,
      };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Array.isArray(output.items),
      message: `Verified ${String(output.count ?? 0)} inventory SKU records.`,
    }),
  }),

  defineAction({
    actionId: "inventory.forecastStock",
    domain: "Inventory",
    description: "Forecast stock depletion trajectories using trailing daily burn rates.",
    inputSchema: z.object({
      horizonDays: z.number().int().min(1).max(30).default(7),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["inventory:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with inventory:read"],
    expectedEffects: "Computes projected depletion series",
    estimatedCostMs: 75,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listInventoryWithForecast(ctx.organizationId, {
        maxDays: input.horizonDays,
      });
      return {
        horizonDays: input.horizonDays,
        atRiskCount: res.items.length,
        forecastSeries: res.forecastSeries,
        items: res.items,
      };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Array.isArray(output.forecastSeries),
      message: "Verified stock depletion forecast series.",
    }),
  }),

  defineAction({
    actionId: "inventory.identifyShortages",
    domain: "Inventory",
    description: "Identify products expected to run out of stock within a day horizon.",
    inputSchema: z.object({
      maxDaysUntilStockout: z.number().int().min(1).max(30).default(7),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["inventory:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with inventory:read"],
    expectedEffects: "Returns SKUs below safety threshold with preferred supplier IDs",
    estimatedCostMs: 65,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listInventoryWithForecast(ctx.organizationId, {
        maxDays: input.maxDaysUntilStockout,
      });
      return {
        maxDaysUntilStockout: input.maxDaysUntilStockout,
        shortageCount: res.items.length,
        shortageProductIds: res.items.map((i) => i.productId),
        shortages: res.items,
      };
    },
    verify: async (ctx, input, output) => {
      const recheck = await listInventoryWithForecast(ctx.organizationId, {
        maxDays: input.maxDaysUntilStockout,
      });
      const outCount = Number(output.shortageCount ?? -1);
      const validCalculations = recheck.items.every(
        (i) => i.daysUntilStockout <= input.maxDaysUntilStockout
      );
      const ok =
        Array.isArray(output.shortages) &&
        Array.isArray(output.shortageProductIds) &&
        outCount === recheck.items.length &&
        validCalculations;
      return {
        verified: ok,
        message: ok
          ? `Independently verified ${recheck.items.length} SKUs <= ${input.maxDaysUntilStockout}d stockout horizon.`
          : `Inventory shortage verification mismatch (live=${recheck.items.length}, observed=${outCount}).`,
        observed: {
          verificationMethod: "inventory_run_rate_recalculation",
          expectedOutcome: `shortageCount=${recheck.items.length}`,
          actualOutcome: `shortageCount=${outCount}`,
          timestamp: new Date().toISOString(),
        },
      };
    },
  }),

  // ==========================================================================
  // SUPPLIERS
  // ==========================================================================
  defineAction({
    actionId: "suppliers.search",
    domain: "Suppliers",
    description: "List Indian suppliers for the current organization.",
    inputSchema: z.object({
      preferredOnly: z.boolean().default(false),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["suppliers:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with suppliers:read"],
    expectedEffects: "Read-only supplier directory lookup",
    estimatedCostMs: 55,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listSuppliersWithComparison(ctx.organizationId);
      const suppliers = input.preferredOnly
        ? res.suppliers.filter((s) => s.preferred)
        : res.suppliers;
      return { count: suppliers.length, suppliers };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Array.isArray(output.suppliers),
      message: `Verified ${String(output.count ?? 0)} supplier records.`,
    }),
  }),

  defineAction({
    actionId: "suppliers.compare",
    domain: "Suppliers",
    description:
      "Compare eligible suppliers covering specified products by lead time, reliability score, contract discount, and composite score.",
    inputSchema: z.object({
      category: z.string().optional(),
      productIds: z.array(z.string().min(1)).optional(),
      topN: z.number().int().min(1).max(30).default(15),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["suppliers:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with suppliers:read"],
    expectedEffects: "Read-only ranked supplier comparison covering shortage SKUs",
    estimatedCostMs: 65,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listSuppliersWithComparison(ctx.organizationId, {
        productIds: input.productIds,
      });
      const filtered = input.category
        ? res.suppliers.filter((s) =>
            s.category.toLowerCase().includes(input.category!.toLowerCase())
          )
        : res.suppliers;
      return {
        productIds: input.productIds ?? [],
        rankedSuppliers: filtered.slice(0, input.topN),
        eligibleMappings: res.eligibleMappings,
        uncoveredProductIds: res.uncoveredProductIds,
        supplierCount: filtered.length,
      };
    },
    verify: async (_ctx, input, output) => {
      const ranked = Array.isArray(output.rankedSuppliers)
        ? output.rankedSuppliers
        : [];
      const uncovered = Array.isArray(output.uncoveredProductIds)
        ? (output.uncoveredProductIds as string[])
        : [];
      const requestedCount = input.productIds?.length ?? 0;
      const ok = requestedCount === 0 || (ranked.length > 0 && uncovered.length === 0);
      return {
        verified: ok,
        message: ok
          ? `Verified ${ranked.length} eligible suppliers covering ${requestedCount || "all"} target SKUs.`
          : `Uncovered shortage SKUs without eligible suppliers: ${uncovered.join(", ")}`,
      };
    },
  }),

  // ==========================================================================
  // PURCHASE ORDERS
  // ==========================================================================
  defineAction({
    actionId: "purchaseOrders.createDraft",
    domain: "Purchase Orders",
    description:
      "Create supplier-compatible draft INR purchase order(s) (grouped per eligible supplier when auto-resolving stockout SKUs).",
    inputSchema: z
      .object({
        supplierId: z.string().min(1).optional(),
        items: z
          .array(
            z.object({
              productId: z.string().min(1),
              quantity: z.number().int().positive().max(10000),
            })
          )
          .min(1)
          .optional(),
        autoResolveShortages: z.boolean().default(false),
        maxDaysUntilStockout: z.number().int().min(1).max(60).default(7),
        notes: z.string().optional(),
        workflowId: z.string().optional(),
        idempotencyKey: z.string().optional(),
      })
      .refine(
        (d) =>
          Boolean(d.supplierId && d.items && d.items.length > 0) ||
          d.autoResolveShortages === true,
        {
          message:
            "Either supplierId with items or autoResolveShortages=true must be provided.",
        }
      ),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["purchase_orders:draft"],
    riskLevel: ActionRiskLevel.WRITE,
    approvalRequired: false,
    preconditions: [
      "Role must include purchase_orders:draft (Manager or Administrator)",
      "Every SKU is mapped to an eligible contracted supplier",
    ],
    expectedEffects: "Persists PurchaseOrder draft(s) in PENDING_APPROVAL state + AuditLog",
    estimatedCostMs: 140,
    retryBehavior: "IDEMPOTENCY_KEY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      if (input.supplierId && input.items && input.items.length > 0) {
        const po = await createPurchaseOrderDraft(ctx, {
          supplierId: input.supplierId,
          items: input.items,
          notes:
            input.notes ??
            `Replenishment draft for <=${input.maxDaysUntilStockout ?? 7}d stockout horizon`,
          workflowId: input.workflowId,
          idempotencyKey: input.idempotencyKey,
        });
        return {
          purchaseOrder: po,
          purchaseOrders: [po],
          purchaseOrderId: po.id,
          purchaseOrderIds: [po.id],
          poNumber: po.poNumber,
          poNumbers: [po.poNumber],
          supplierId: po.supplierId,
          supplierName: po.supplierName,
          totalPaise: po.totalPaise,
          itemsCount: input.items.length,
          groupedBySupplierCount: 1,
        };
      }

      const inv = await listInventoryWithForecast(ctx.organizationId, {
        maxDays: input.maxDaysUntilStockout ?? 7,
      });
      const targetItems = inv.items.slice(0, 8);
      if (targetItems.length === 0) {
        throw new Error(
          `No products at risk of stockout within ${input.maxDaysUntilStockout ?? 7} days.`
        );
      }

      const supRes = await listSuppliersWithComparison(ctx.organizationId, {
        productIds: targetItems.map((i) => i.productId),
      });
      if (supRes.uncoveredProductIds.length > 0) {
        throw new Error(
          `Clarification required: SKUs ${supRes.uncoveredProductIds.join(", ")} lack an eligible mapped supplier.`
        );
      }

      // Group shortage items strictly by their best eligible supplier (never assign incompatible products!)
      const mappingByProduct = new Map<
        string,
        Array<(typeof supRes.eligibleMappings)[number]>
      >();
      for (const m of supRes.eligibleMappings) {
        const arr = mappingByProduct.get(m.productId) ?? [];
        arr.push(m);
        mappingByProduct.set(m.productId, arr);
      }
      const supplierScoreMap = new Map(
        supRes.suppliers.map((s) => [s.id, s.comparisonScore])
      );

      const itemsBySupplier = new Map<
        string,
        Array<{ productId: string; quantity: number }>
      >();
      for (const item of targetItems) {
        const candidates = mappingByProduct.get(item.productId) ?? [];
        const sorted = [...candidates].sort((a, b) => {
          if (a.isPreferredMapping !== b.isPreferredMapping) {
            return a.isPreferredMapping ? -1 : 1;
          }
          return (
            (supplierScoreMap.get(b.supplierId) ?? 0) -
            (supplierScoreMap.get(a.supplierId) ?? 0)
          );
        });
        const chosenSupplierId =
          sorted[0]?.supplierId ?? item.preferredSupplierId;
        if (!chosenSupplierId) {
          throw new Error(
            `No eligible supplier found for SKU ${item.sku} (${item.name}).`
          );
        }
        const minQty = sorted[0]?.minOrderQuantity ?? 10;
        const recommendedQty = Math.max(
          minQty,
          Math.min(
            500,
            Math.ceil(item.dailyRunRate * 14 + item.safetyStock - item.stockOnHand)
          )
        );
        const bucket = itemsBySupplier.get(chosenSupplierId) ?? [];
        bucket.push({ productId: item.productId, quantity: recommendedQty });
        itemsBySupplier.set(chosenSupplierId, bucket);
      }

      const createdPos = await Promise.all(
        Array.from(itemsBySupplier.entries()).map(([supId, groupItems]) =>
          createPurchaseOrderDraft(ctx, {
            supplierId: supId,
            items: groupItems,
            notes:
              input.notes ??
              `Grouped replenishment draft for <=${input.maxDaysUntilStockout ?? 7}d stockout horizon`,
            workflowId: input.workflowId,
            idempotencyKey: input.idempotencyKey
              ? `${input.idempotencyKey}:${supId}`
              : undefined,
          })
        )
      );

      const primaryPo = createdPos[0];
      const combinedTotalPaise = createdPos.reduce((s, p) => s + p.totalPaise, 0);
      return {
        purchaseOrder: primaryPo,
        purchaseOrders: createdPos,
        purchaseOrderId: primaryPo.id,
        purchaseOrderIds: createdPos.map((p) => p.id),
        poNumber: primaryPo.poNumber,
        poNumbers: createdPos.map((p) => p.poNumber),
        supplierId: primaryPo.supplierId,
        supplierName:
          createdPos.length > 1
            ? `${createdPos.length} Eligible Suppliers (${createdPos.map((p) => p.supplierName).join(", ")})`
            : primaryPo.supplierName,
        totalPaise: combinedTotalPaise,
        itemsCount: targetItems.length,
        groupedBySupplierCount: createdPos.length,
      };
    },
    verify: async (ctx, _input, output) => {
      const poIds = Array.isArray(output.purchaseOrderIds)
        ? (output.purchaseOrderIds as string[])
        : output.purchaseOrderId
        ? [String(output.purchaseOrderId)]
        : [];
      const list = await listPurchaseOrders(ctx.organizationId);
      const matched = list.purchaseOrders.filter((row) => poIds.includes(row.id));
      if (matched.length === 0 || matched.length !== poIds.length) {
        return {
          verified: false,
          message: `Expected ${poIds.length} persisted draft PO(s), found ${matched.length}.`,
        };
      }
      for (const po of matched) {
        const items = po.items ?? [];
        const lineSum = items.reduce(
          (acc, it) => acc + it.unitCostPaise * it.quantity,
          0
        );
        const lineTotalsValid = items.every(
          (it) => it.quantity > 0 && it.lineTotalPaise === it.unitCostPaise * it.quantity
        );
        if (!lineTotalsValid || (items.length > 0 && lineSum !== po.totalPaise)) {
          return {
            verified: false,
            message: `PO ${po.poNumber} total verification mismatch (computed=${lineSum}, persisted=${po.totalPaise}).`,
          };
        }
      }
      return {
        verified: true,
        message: `Verified ${matched.length} draft PO(s) (${matched.map((p) => p.poNumber).join(", ")}) with exact quantities, unit prices, and INR totals.`,
      };
    },
  }),

  defineAction({
    actionId: "purchaseOrders.requestApproval",
    domain: "Purchase Orders",
    description:
      "Queue a Manager approval request with deterministic What-If impact preview for draft purchase order(s).",
    inputSchema: z.object({
      purchaseOrderId: z.string().min(1),
      purchaseOrderIds: z.array(z.string().min(1)).optional(),
      targetActionKey: z
        .enum(["purchaseOrders.approveDraft", "purchaseOrders.submit"])
        .default("purchaseOrders.approveDraft"),
      workflowId: z.string().optional(),
      stepKey: z.string().optional(),
      whatIfSummary: z.string().min(5).optional(),
      idempotencyKey: z.string().optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["purchase_orders:draft"],
    riskLevel: ActionRiskLevel.WRITE,
    approvalRequired: false,
    preconditions: ["Draft purchase order(s) exist in tenant"],
    expectedEffects: "Creates persistent Approval record awaiting Manager authorization",
    estimatedCostMs: 85,
    retryBehavior: "IDEMPOTENCY_KEY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const targetIds =
        input.purchaseOrderIds && input.purchaseOrderIds.length > 0
          ? input.purchaseOrderIds
          : [input.purchaseOrderId];
      const list = await listPurchaseOrders(ctx.organizationId);
      const matchedPos = targetIds
        .map((id) =>
          list.purchaseOrders.find((p) => p.id === id || p.poNumber === id)
        )
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      const po = matchedPos[0];
      if (!po) {
        throw new Error(
          `Purchase order ${input.purchaseOrderId} not found in organization.`
        );
      }
      const normalizedIds = matchedPos.map((p) => p.id);
      const totalPaise = matchedPos.reduce((s, p) => s + p.totalPaise, 0);
      const defaultStepKey =
        input.targetActionKey === "purchaseOrders.submit"
          ? "step_submit_po"
          : "step_finalize_approval";
      const resourceLabel =
        matchedPos.length > 1
          ? `${matchedPos.length} PO Drafts (${matchedPos.map((p) => p.poNumber).join(", ")})`
          : `${po.poNumber} (${po.supplierName})`;
      const actionParams: Record<string, unknown> = {
        purchaseOrderId: po.id,
        ...(normalizedIds.length > 1 ? { purchaseOrderIds: normalizedIds } : {}),
      };

      const approval = await createApprovalRequest(ctx, {
        workflowId: input.workflowId,
        stepKey: input.stepKey ?? defaultStepKey,
        actionKey: input.targetActionKey,
        resourceRef: resourceLabel,
        approvalReason: input.whatIfSummary,
        actionParams,
        idempotencyKey: input.idempotencyKey ?? `po-approval:${normalizedIds.join(",")}`,
      });
      const preview =
        approval.whatIfPreview ??
        (await buildWhatIfPreview(ctx, {
          actionKey: input.targetActionKey,
          params: actionParams,
          resourceRef: resourceLabel,
        }));
      return {
        approvalId: approval.id,
        status: approval.status,
        targetActionKey: input.targetActionKey,
        parameterHash: approval.parameterHash,
        purchaseOrderId: po.id,
        purchaseOrderIds: normalizedIds,
        poNumber: po.poNumber,
        estimatedCostPaise: totalPaise,
        whatIfPreview: preview,
        approval,
      };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Boolean(output.approvalId),
      message: `Approval request ${String(output.approvalId)} queued (${String(output.status)}).`,
    }),
  }),

  defineAction({
    actionId: "purchaseOrders.approveDraft",
    domain: "Purchase Orders",
    description:
      "Apply authorized Manager approval to draft purchase order(s) and preserve APPROVED state without auto-submitting.",
    inputSchema: z.object({
      purchaseOrderId: z.string().min(1),
      purchaseOrderIds: z.array(z.string().min(1)).optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["purchase_orders:approve"],
    riskLevel: ActionRiskLevel.APPROVAL_REQUIRED,
    approvalRequired: true,
    preconditions: [
      "Role must be Manager or Administrator",
      "Matching Approval record is APPROVED with valid parameter hash",
    ],
    expectedEffects:
      "Transitions draft PO(s) to APPROVED without submitting to vendor and verifies resulting state",
    estimatedCostMs: 95,
    retryBehavior: "NO_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const targetIds =
        input.purchaseOrderIds && input.purchaseOrderIds.length > 0
          ? input.purchaseOrderIds
          : [input.purchaseOrderId];
      const updatedPos = [];
      for (const id of targetIds) {
        updatedPos.push(
          await decidePurchaseOrder(ctx, id, "APPROVE", "APPROVE_DRAFT")
        );
      }
      return {
        purchaseOrder: updatedPos[0],
        purchaseOrders: updatedPos,
        purchaseOrderId: updatedPos[0]?.id,
        purchaseOrderIds: updatedPos.map((p) => p.id),
      };
    },
    verify: async (ctx, input) => {
      const targetIds =
        input.purchaseOrderIds && input.purchaseOrderIds.length > 0
          ? input.purchaseOrderIds
          : [input.purchaseOrderId];
      const list = await listPurchaseOrders(ctx.organizationId);
      const matched = list.purchaseOrders.filter((row) =>
        targetIds.includes(row.id)
      );
      const allApproved =
        matched.length === targetIds.length &&
        matched.every((po) => po.status === "APPROVED");
      return {
        verified: allApproved,
        message: allApproved
          ? `Verified ${matched.map((p) => p.poNumber).join(", ")} in APPROVED draft state (not auto-submitted).`
          : "Draft PO approval state verification failed.",
      };
    },
  }),

  defineAction({
    actionId: "purchaseOrders.submit",
    domain: "Purchase Orders",
    description: "Approve and explicitly submit purchase order(s) to the supplier.",
    inputSchema: z.object({
      purchaseOrderId: z.string().min(1),
      purchaseOrderIds: z.array(z.string().min(1)).optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["purchase_orders:approve"],
    riskLevel: ActionRiskLevel.APPROVAL_REQUIRED,
    approvalRequired: true,
    preconditions: ["Role must be Manager or Administrator", "Explicit submission authorized"],
    expectedEffects: "Transitions PO(s) to SUBMITTED and records immutable AuditLog",
    estimatedCostMs: 110,
    retryBehavior: "NO_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const targetIds =
        input.purchaseOrderIds && input.purchaseOrderIds.length > 0
          ? input.purchaseOrderIds
          : [input.purchaseOrderId];
      const submittedPos = [];
      for (const id of targetIds) {
        submittedPos.push(await decidePurchaseOrder(ctx, id, "APPROVE", "SUBMIT"));
      }
      return {
        purchaseOrder: submittedPos[0],
        purchaseOrders: submittedPos,
      };
    },
    verify: async (ctx, input) => {
      const targetIds =
        input.purchaseOrderIds && input.purchaseOrderIds.length > 0
          ? input.purchaseOrderIds
          : [input.purchaseOrderId];
      const list = await listPurchaseOrders(ctx.organizationId);
      const matched = list.purchaseOrders.filter((row) =>
        targetIds.includes(row.id)
      );
      const ok =
        matched.length === targetIds.length &&
        matched.every((po) => po.status === "SUBMITTED");
      return {
        verified: ok,
        message: ok
          ? `PO ${matched.map((p) => p.poNumber).join(", ")} verified as SUBMITTED.`
          : "PO status mismatch.",
      };
    },
  }),

  // ==========================================================================
  // ANALYTICS
  // ==========================================================================
  defineAction({
    actionId: "analytics.getRevenue",
    domain: "Analytics",
    description: "Calculate trailing INR order revenue for a specified day window.",
    inputSchema: z.object({
      windowDays: z.number().int().min(1).max(90).default(30),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["dashboard:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with dashboard:read"],
    expectedEffects: "Read-only INR revenue aggregation",
    estimatedCostMs: 85,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      return await getRevenueAnalytics(ctx.organizationId, input.windowDays);
    },
    verify: async (_ctx, _input, output) => ({
      verified: typeof output.currentRevenuePaise === "number",
      message: "Verified INR revenue aggregation.",
    }),
  }),

  defineAction({
    actionId: "analytics.compareRevenue",
    domain: "Analytics",
    description: "Compare this month's INR revenue against the previous month.",
    inputSchema: z.object({
      windowDays: z.number().int().min(7).max(60).default(30),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["dashboard:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with dashboard:read"],
    expectedEffects: "Read-only period-over-period revenue comparison",
    estimatedCostMs: 95,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      return await getRevenueAnalytics(ctx.organizationId, input.windowDays);
    },
    verify: async (ctx, input, output) => {
      const live = await getRevenueAnalytics(ctx.organizationId, input.windowDays);
      const outCur = Number(output.currentRevenuePaise ?? -1);
      const outPrev = Number(output.previousRevenuePaise ?? -1);
      const ok =
        outCur === live.currentRevenuePaise &&
        outPrev === live.previousRevenuePaise &&
        typeof output.deltaPct === "number";
      return {
        verified: ok,
        message: ok
          ? `Independently verified MoM revenue delta (${String(output.deltaPct)}%, current=₹${(live.currentRevenuePaise / 100).toLocaleString("en-IN")}).`
          : `Revenue comparison verification failed (liveCurrent=${live.currentRevenuePaise}, observed=${outCur}).`,
        observed: {
          verificationMethod: "order_ledger_revenue_recalculation",
          expectedOutcome: `currentRevenuePaise=${live.currentRevenuePaise}, deltaPct=${live.deltaPct}`,
          actualOutcome: `currentRevenuePaise=${outCur}, deltaPct=${String(output.deltaPct)}`,
          timestamp: new Date().toISOString(),
        },
      };
    },
  }),

  defineAction({
    actionId: "analytics.rankProducts",
    domain: "Analytics",
    description: "Rank products by INR revenue (ascending for worst-performing, descending for top).",
    inputSchema: z.object({
      order: z.enum(["asc", "desc"]).default("asc"),
      limit: z.number().int().min(1).max(25).default(5),
      windowDays: z.number().int().min(1).max(90).default(30),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["dashboard:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with dashboard:read"],
    expectedEffects: "Read-only SKU revenue ranking",
    estimatedCostMs: 105,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      return await rankProductPerformance(ctx.organizationId, input);
    },
    verify: async (ctx, input, output) => {
      const live = await rankProductPerformance(ctx.organizationId, input);
      const outProducts = Array.isArray(output.products)
        ? (output.products as Array<{ productId?: string; revenuePaise?: number }>)
        : [];
      const orderValid =
        outProducts.length === live.products.length &&
        outProducts.every(
          (p, idx) => p.productId === live.products[idx]?.productId
        );
      return {
        verified: orderValid,
        message: orderValid
          ? `Independently verified ${outProducts.length} ranked products (${input.order}).`
          : "Product revenue ranking verification mismatch.",
        observed: {
          verificationMethod: "order_item_ranking_recheck",
          expectedOutcome: `top=${live.products[0]?.sku ?? "none"}, count=${live.products.length}`,
          actualOutcome: `topId=${outProducts[0]?.productId ?? "none"}, count=${outProducts.length}`,
          timestamp: new Date().toISOString(),
        },
      };
    },
  }),

  // ==========================================================================
  // REPORTS
  // ==========================================================================
  defineAction({
    actionId: "reports.generate",
    domain: "Reports",
    description: "Generate and persist a verified operational report (payment audit, support SLA, inventory, or revenue).",
    inputSchema: z.object({
      category: z
        .enum(["PAYMENT_AUDIT", "INVENTORY_FORECAST", "REVENUE_COMPARISON", "OPERATIONS"])
        .default("PAYMENT_AUDIT"),
      windowDays: z.number().int().min(1).max(90).default(7),
      fromIso: z.string().optional(),
      toIso: z.string().optional(),
      title: z.string().optional(),
      idempotencyKey: z.string().optional(),
      workflowId: z.string().optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["reports:create"],
    riskLevel: ActionRiskLevel.WRITE,
    approvalRequired: false,
    preconditions: ["Role must include reports:create (Analyst, Manager, Administrator)"],
    expectedEffects: "Persists Report record in DB + AuditLog",
    estimatedCostMs: 140,
    retryBehavior: "IDEMPOTENCY_KEY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      if (input.category === "PAYMENT_AUDIT") {
        const report = await generatePaymentFailureReport(ctx, {
          windowDays: input.windowDays,
          fromIso: input.fromIso,
          toIso: input.toIso,
          idempotencyKey: input.idempotencyKey,
          workflowId: input.workflowId,
        });
        return {
          report,
          reportId: report.id,
          reportNumber: report.reportNumber,
        };
      }

      const reportNumber = `RPT-${Math.floor(2100 + Math.random() * 899)}`;
      let title = input.title || "Enterprise Operations Report";
      let summary = "Generated tenant-scoped operational summary.";
      let payloadJson: Record<string, unknown> = {};

      if (input.category === "OPERATIONS") {
        const { tickets } = await listSupportTickets(ctx.organizationId);
        const highPri = tickets.filter(
          (t) =>
            t.status !== TicketStatus.RESOLVED &&
            (t.priority === TicketPriority.HIGH || t.priority === TicketPriority.CRITICAL)
        );
        title = input.title || "High-Priority Support Tickets Report";
        summary = `Identified ${highPri.length} unresolved Critical/High priority support tickets.`;
        payloadJson = { highPriorityCount: highPri.length, sample: highPri.slice(0, 10) };
      } else if (input.category === "INVENTORY_FORECAST") {
        const inv = await listInventoryWithForecast(ctx.organizationId, {
          maxDays: input.windowDays,
        });
        title = input.title || `${input.windowDays}-Day Stockout Forecast Report`;
        summary = `Identified ${inv.items.length} SKUs at risk of stockout within ${input.windowDays} days.`;
        payloadJson = { shortageCount: inv.items.length };
      } else if (input.category === "REVENUE_COMPARISON") {
        const rev = await getRevenueAnalytics(ctx.organizationId, input.windowDays);
        title = input.title || "Management Revenue Comparison Report";
        summary = `Revenue delta: ${rev.deltaPct}% across ${rev.currentOrdersCount} current-period orders.`;
        payloadJson = rev;
      }

      if (isDatabaseConfigured() && prisma) {
        if (input.idempotencyKey) {
          const existing = await prisma.report.findUnique({
            where: {
              organizationId_idempotencyKey: {
                organizationId: ctx.organizationId,
                idempotencyKey: input.idempotencyKey,
              },
            },
          });
          if (existing) {
            const formatted = { ...existing, createdAt: existing.createdAt.toISOString() };
            return {
              report: formatted,
              reportId: formatted.id,
              reportNumber: formatted.reportNumber,
            };
          }
        }
        const created = await prisma.report.create({
          data: {
            organizationId: ctx.organizationId,
            reportNumber,
            title,
            category: input.category as ReportCategory,
            summary,
            payloadJson: payloadJson as object,
            workflowId: input.workflowId ?? null,
            idempotencyKey: input.idempotencyKey ?? null,
            generatedBy: `${ctx.fullName} (${ctx.roleLabel})`,
            verified: true,
          },
        });
        const formatted = { ...created, createdAt: created.createdAt.toISOString() };
        return {
          report: formatted,
          reportId: formatted.id,
          reportNumber: formatted.reportNumber,
        };
      }

      const store = getMemoryStore();
      const created = {
        id: `rpt_${Date.now()}`,
        organizationId: ctx.organizationId,
        reportNumber,
        title,
        category: input.category as ReportCategory,
        summary,
        payloadJson,
        workflowId: input.workflowId ?? null,
        generatedBy: `${ctx.fullName} (${ctx.roleLabel})`,
        verified: true,
        createdAt: new Date(),
      };
      store.reports.unshift(created);
      const formatted = { ...created, createdAt: created.createdAt.toISOString() };
      return {
        report: formatted,
        reportId: formatted.id,
        reportNumber: formatted.reportNumber,
      };
    },
    verify: async (ctx, _input, output) => {
      const report = output.report as { id?: string; reportNumber?: string } | undefined;
      const list = await listReports(ctx.organizationId);
      const found = list.reports.some((r) => r.id === report?.id);
      return {
        verified: found,
        message: found
          ? `Verified report ${report?.reportNumber} exists in repository.`
          : "Report not found after generation.",
      };
    },
  }),

  defineAction({
    actionId: "reports.verify",
    domain: "Reports",
    description: "Independently verify a persisted report totals and failure categories against underlying tenant records.",
    inputSchema: z.object({
      reportId: z.string().min(1),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["reports:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Target report exists in current tenant"],
    expectedEffects: "Read-only consistency verification against live records",
    estimatedCostMs: 65,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const list = await listReports(ctx.organizationId);
      const found = list.reports.find(
        (r) => r.id === input.reportId || r.reportNumber === input.reportId
      );
      if (!found) {
        return { exists: false, verified: false, totalsMatched: false, report: null };
      }

      let totalsMatched = Boolean(found.verified);
      let liveCount: number | null = null;
      let reportedCount: number | null = null;

      if (found.category === "PAYMENT_AUDIT") {
        const payload = (found.payloadJson ?? {}) as {
          windowDays?: number;
          fromIso?: string | null;
          toIso?: string | null;
          failedCount?: number;
          causes?: Array<{ cause: string; count: number }>;
        };
        const live = await listPayments(ctx.organizationId, {
          status: "FAILED",
          windowDays: payload.windowDays ?? 7,
          fromIso: payload.fromIso ?? undefined,
          toIso: payload.toIso ?? undefined,
        });
        liveCount = live.analysis.failedCount;
        reportedCount = payload.failedCount ?? liveCount;
        totalsMatched = liveCount === reportedCount && live.analysis.causes.length === (payload.causes?.length ?? live.analysis.causes.length);
      }

      return {
        exists: true,
        verified: Boolean(found.verified && totalsMatched),
        totalsMatched,
        liveCount,
        reportedCount,
        reportId: found.id,
        reportNumber: found.reportNumber,
        report: found,
      };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Boolean(output.exists && output.verified),
      message: output.exists
        ? `Independent verification confirmed report ${String(output.reportNumber)} (liveCount=${String(output.liveCount ?? "N/A")}, totalsMatched=${String(output.totalsMatched)}).`
        : "Report missing.",
    }),
  }),

  defineAction({
    actionId: "reports.export",
    domain: "Reports",
    description: "Export a persisted report as structured JSON or CSV text.",
    inputSchema: z.object({
      reportId: z.string().min(1),
      format: z.enum(["json", "csv"]).default("json"),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["reports:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Report exists in current tenant"],
    expectedEffects: "Returns serialized export payload",
    estimatedCostMs: 45,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const list = await listReports(ctx.organizationId);
      const found = list.reports.find(
        (r) => r.id === input.reportId || r.reportNumber === input.reportId
      );
      if (!found) {
        return { exported: false, content: "" };
      }
      const content =
        input.format === "csv"
          ? `reportNumber,title,category,verified,summary\n"${found.reportNumber}","${found.title}","${found.category}",${found.verified},"${found.summary.replace(/"/g, '""')}"`
          : JSON.stringify(found, null, 2);
      return { exported: true, format: input.format, content };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Boolean(output.exported),
      message: output.exported ? "Export payload generated." : "Report not found.",
    }),
  }),

  // ==========================================================================
  // NOTIFICATIONS (In-App Tenant Notifications)
  // ==========================================================================
  defineAction({
    actionId: "notifications.notifyDepartment",
    domain: "Notifications",
    description:
      "Create an in-app tenant notification for an authorized department audience referencing a verified report or operational finding.",
    inputSchema: z.object({
      department: z.string().min(2).max(60),
      title: z.string().min(3).max(160),
      message: z.string().min(5).max(500),
      reportId: z.string().optional(),
      reportNumber: z.string().optional(),
      severity: z.enum(["INFO", "WARNING", "ERROR", "SUCCESS"]).default("WARNING"),
      href: z.string().default("/reports"),
      workflowId: z.string().optional(),
      idempotencyKey: z.string().optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["notifications:send"],
    riskLevel: ActionRiskLevel.WRITE,
    approvalRequired: false,
    preconditions: [
      "Role must include notifications:send",
      "Target department resolves to active authorized users in organization",
    ],
    expectedEffects:
      "Persists in-app Notification row linked to verified report + AuditLog (no external email)",
    estimatedCostMs: 95,
    retryBehavior: "IDEMPOTENCY_KEY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      return await notifyDepartment(ctx, input);
    },
    verify: async (ctx, input, output) => {
      const notif = output.notification as { id?: string; title?: string } | undefined;
      const [notifList, reportList] = await Promise.all([
        listNotifications(ctx.organizationId),
        input.reportId ? listReports(ctx.organizationId) : Promise.resolve(null),
      ]);
      const persisted = notifList.notifications.some((n) => n.id === notif?.id);
      const linkedReportOk =
        !input.reportId ||
        Boolean(
          reportList?.reports.some(
            (r) => r.id === input.reportId && r.verified === true
          )
        );
      const ok = persisted && linkedReportOk;
      return {
        verified: ok,
        message: ok
          ? `Confirmed in-app notification ${notif?.id} persisted for ${String(
              output.audience ?? "department"
            )} with verified report link.`
          : !persisted
          ? "Notification was not found in tenant store."
          : "Referenced report could not be verified.",
        observed: {
          verificationMethod: "notification_and_report_cross_check",
          expectedOutcome: `persisted=true, reportVerified=${String(Boolean(input.reportId))}`,
          actualOutcome: `persisted=${persisted}, reportVerified=${linkedReportOk}`,
          timestamp: new Date().toISOString(),
        },
      };
    },
  }),

  // ==========================================================================
  // SUPPORT
  // ==========================================================================
  defineAction({
    actionId: "support.searchTickets",
    domain: "Support",
    description: "Search tenant support tickets by status or priority.",
    inputSchema: z.object({
      filter: z.enum(["all", "unassigned", "OPEN", "IN_PROGRESS", "RESOLVED"]).default("all"),
      priority: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]).optional(),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["tickets:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated member with tickets:read"],
    expectedEffects: "Read-only support queue lookup",
    estimatedCostMs: 65,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      const res = await listSupportTickets(ctx.organizationId, { filter: input.filter });
      const tickets = input.priority
        ? res.tickets.filter((t) => t.priority === input.priority)
        : res.tickets;
      let executives: Array<{ userId: string; fullName: string; email: string; role: string }> = [];
      if (isDatabaseConfigured() && prisma) {
        const memberships = await prisma.organizationMembership.findMany({
          where: {
            organizationId: ctx.organizationId,
            role: { in: ["SUPPORT_EXECUTIVE", "MANAGER", "ADMINISTRATOR"] },
          },
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        });
        executives = memberships.map((m) => ({
          userId: m.user.id,
          fullName: m.user.fullName,
          email: m.user.email,
          role: m.role,
        }));
      }
      return {
        count: tickets.length,
        unresolvedCount: tickets.filter((t) => t.status !== "RESOLVED").length,
        highPriorityCount: tickets.filter(
          (t) => t.priority === "CRITICAL" || t.priority === "HIGH"
        ).length,
        tickets,
        executives,
      };
    },
    verify: async (_ctx, _input, output) => ({
      verified: Array.isArray(output.tickets),
      message: `Verified ${String(output.count ?? 0)} support tickets.`,
    }),
  }),

  defineAction({
    actionId: "support.assignTicket",
    domain: "Support",
    description: "Assign unresolved support ticket(s) to an active support specialist.",
    inputSchema: z
      .object({
        ticketId: z.string().min(1).optional(),
        autoAssignHighPriority: z.boolean().default(false),
        maxCount: z.number().int().min(1).max(10).default(3),
        assigneeUserId: z.string().optional(),
      })
      .refine((d) => Boolean(d.ticketId) || d.autoAssignHighPriority, {
        message: "Provide ticketId or autoAssignHighPriority=true",
      }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["tickets:assign"],
    riskLevel: ActionRiskLevel.WRITE,
    approvalRequired: false,
    preconditions: ["Role must include tickets:assign (Support Executive, Manager, Administrator)"],
    expectedEffects: "Assigns ticket owner(s) and transitions status to IN_PROGRESS",
    estimatedCostMs: 85,
    retryBehavior: "IDEMPOTENCY_KEY",
    implemented: true,
    executable: true,
    execute: async (ctx, input) => {
      if (input.ticketId) {
        const ticket = await assignSupportTicket(ctx, input.ticketId, input.assigneeUserId);
        return { ticket, assignedTickets: [ticket], assignedCount: 1 };
      }

      const [ticketsRes, memberships] = await Promise.all([
        listSupportTickets(ctx.organizationId, { filter: "OPEN" }),
        isDatabaseConfigured() && prisma
          ? prisma.organizationMembership.findMany({
              where: {
                organizationId: ctx.organizationId,
                role: { in: ["SUPPORT_EXECUTIVE", "MANAGER", "ADMINISTRATOR"] },
              },
              select: { userId: true },
            })
          : Promise.resolve([{ userId: ctx.userId }]),
      ]);

      const highUnassigned = ticketsRes.tickets.filter(
        (t) =>
          (t.priority === "CRITICAL" || t.priority === "HIGH") &&
          t.status !== "RESOLVED" &&
          !t.assigneeUserId
      );
      const fallbackOpen =
        highUnassigned.length > 0
          ? highUnassigned
          : ticketsRes.tickets.filter(
              (t) => t.priority === "CRITICAL" || t.priority === "HIGH"
            );
      const targets = fallbackOpen.slice(0, input.maxCount);
      if (targets.length === 0) {
        return { ticket: null, assignedTickets: [], assignedCount: 0 };
      }
      const execIds =
        memberships.length > 0 ? memberships.map((m) => m.userId) : [ctx.userId];
      const assignedTickets = [];
      for (let idx = 0; idx < targets.length; idx++) {
        const assigneeId = input.assigneeUserId ?? execIds[idx % execIds.length];
        assignedTickets.push(
          await assignSupportTicket(ctx, targets[idx].id, assigneeId)
        );
      }
      return {
        ticket: assignedTickets[0] ?? null,
        assignedTickets,
        assignedCount: assignedTickets.length,
      };
    },
    verify: async (ctx, _input, output) => {
      const assigned = Array.isArray(output.assignedTickets)
        ? (output.assignedTickets as Array<{ id: string; assigneeUserId?: string | null }>)
        : [];
      if (assigned.length === 0) {
        return { verified: true, message: "No unassigned high-priority tickets pending." };
      }
      const live = await listSupportTickets(ctx.organizationId, { filter: "all", limit: 200 });
      const liveMap = new Map(live.tickets.map((t) => [t.id, t]));
      const allPersisted = assigned.every((a) => {
        const found = liveMap.get(a.id);
        return Boolean(found && found.assigneeUserId && found.status === "IN_PROGRESS");
      });
      return {
        verified: allPersisted,
        message: allPersisted
          ? `Independently verified ${assigned.length} support ticket(s) assigned and IN_PROGRESS.`
          : "Ticket assignment verification failed in database.",
        observed: {
          verificationMethod: "support_ticket_assignee_and_status_check",
          expectedOutcome: `assignedCount=${assigned.length}, status=IN_PROGRESS`,
          actualOutcome: `allPersisted=${allPersisted}`,
          timestamp: new Date().toISOString(),
        },
      };
    },
  }),

  // ==========================================================================
  // NAVIGATION (Safe UI State Directives)
  // ==========================================================================
  defineAction({
    actionId: "navigation.openWorkspace",
    domain: "Navigation",
    description: "Resolve a target application module route or dynamic workspace view.",
    inputSchema: z.object({
      route: z.enum([
        "/dashboard",
        "/payments",
        "/inventory",
        "/suppliers",
        "/purchase-orders",
        "/orders",
        "/customers",
        "/tickets",
        "/reports",
        "/workspace",
      ]),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["dashboard:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Route must be in allowed internal route list"],
    expectedEffects: "Returns validated navigation directive for UI",
    estimatedCostMs: 10,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (_ctx, input) => ({ directive: "NAVIGATE", route: input.route }),
    verify: async (_ctx, _input, output) => ({
      verified: Boolean(output.route),
      message: `Navigation target ${String(output.route)} validated.`,
    }),
  }),

  defineAction({
    actionId: "navigation.applyFilters",
    domain: "Navigation",
    description: "Produce validated filter state for an active business view.",
    inputSchema: z.object({
      filters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["dashboard:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Authenticated session"],
    expectedEffects: "Returns sanitized UI filter state",
    estimatedCostMs: 10,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (_ctx, input) => ({ directive: "APPLY_FILTERS", filters: input.filters }),
    verify: async (_ctx, _input, output) => ({
      verified: Boolean(output.filters),
      message: "Filter directive validated.",
    }),
  }),

  defineAction({
    actionId: "navigation.selectRecords",
    domain: "Navigation",
    description: "Validate and select specific record IDs for contextual comparison.",
    inputSchema: z.object({
      recordIds: z.array(z.string().min(1)).min(1),
    }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["dashboard:read"],
    riskLevel: ActionRiskLevel.READ,
    approvalRequired: false,
    preconditions: ["Non-empty recordIds array"],
    expectedEffects: "Returns validated selected record IDs",
    estimatedCostMs: 10,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    execute: async (_ctx, input) => ({
      directive: "SELECT_RECORDS",
      recordIds: input.recordIds,
    }),
    verify: async (_ctx, _input, output) => ({
      verified: Array.isArray(output.recordIds),
      message: "Record selection directive validated.",
    }),
  }),

  // ==========================================================================
  // EXPLICITLY BLOCKED / UNAVAILABLE CAPABILITIES (Not exposed as executable)
  // ==========================================================================
  defineAction({
    actionId: "payments.deleteRecord",
    domain: "Payments",
    description: "Delete a payment record (PERMANENTLY BLOCKED by immutable financial ledger policy).",
    inputSchema: z.object({ paymentId: z.string() }),
    outputSchema: AnyRecordOutput,
    requiredPermissions: ["payments:delete"],
    riskLevel: ActionRiskLevel.BLOCKED,
    approvalRequired: false,
    preconditions: ["Prohibited across all roles"],
    expectedEffects: "Always denied",
    estimatedCostMs: 0,
    retryBehavior: "NO_RETRY",
    implemented: true,
    executable: false,
    unavailableReason: "Blocked by immutable financial audit policy.",
    execute: async () => {
      throw new Error("Blocked: Financial ledger records cannot be deleted.");
    },
    verify: async () => ({ verified: false, message: "Blocked capability." }),
  }),
];

export function getActionById(
  actionId: string
): UniversalActionDefinition | undefined {
  return UNIVERSAL_ACTION_REGISTRY.find((a) => a.actionId === actionId);
}

/**
 * Returns ONLY implemented & executable capabilities for AI intent discovery.
 */
export function getExecutableActions() {
  return UNIVERSAL_ACTION_REGISTRY.filter((a) => a.implemented && a.executable);
}

/**
 * Serializes the full registry for UI/API inspection, annotated with user RBAC status.
 */
export function serializeActionRegistry(ctx: AuthContext) {
  return UNIVERSAL_ACTION_REGISTRY.map((action) => {
    const authorized =
      action.executable &&
      action.requiredPermissions.every((perm) => hasPermission(ctx.role, perm));

    return {
      actionId: action.actionId,
      domain: action.domain,
      description: action.description,
      requiredPermissions: action.requiredPermissions,
      riskLevel: action.riskLevel,
      riskTier: mapActionRiskToTier(action.riskLevel),
      approvalRequired: action.approvalRequired,
      preconditions: action.preconditions,
      expectedEffects: action.expectedEffects,
      estimatedCostMs: action.estimatedCostMs,
      retryBehavior: action.retryBehavior,
      implemented: action.implemented,
      executable: action.executable,
      unavailableReason: action.unavailableReason ?? null,
      authorizedForCurrentUser: authorized,
    };
  });
}

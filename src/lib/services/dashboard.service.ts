import { OrderStatus, PaymentStatus, PurchaseOrderStatus } from "@prisma/client";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";

export interface DashboardSummary {
  dataSource: "database" | "local-seeded-fallback";
  currency: "INR";
  kpis: {
    totalRevenuePaise: number;
    previousRevenuePaise: number;
    revenueDeltaPct: number;
    totalOrders: number;
    fulfilledOrders: number;
    processingOrders: number;
    paymentSuccessRatePct: number;
    failedPayments7dCount: number;
    failedPayments7dPaise: number;
    inventoryValuePaise: number;
    skuCount: number;
    stockoutRiskCount: number;
    pendingApprovalsCount: number;
  };
  revenueTrend: Array<{
    date: string;
    revenueRupees: number;
    previousMonthRupees: number;
    orders: number;
  }>;
  orderDistribution: Array<{
    status: string;
    count: number;
    fill: string;
  }>;
  paymentFailureCauses: Array<{
    cause: string;
    count: number;
    amountPaise: number;
  }>;
  recentPayments: Array<{
    id: string;
    transactionRef: string;
    orderNumber: string;
    customerName: string;
    amountPaise: number;
    methodLabel: string;
    status: string;
    failureReason: string | null;
    attemptedAt: string;
  }>;
}

const ORDER_STATUS_COLORS: Record<string, string> = {
  FULFILLED: "#22C55E",
  PROCESSING: "#6366F1",
  PENDING_PAYMENT: "#F59E0B",
  CANCELLED: "#EF4444",
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  FULFILLED: "Fulfilled",
  PROCESSING: "Processing",
  PENDING_PAYMENT: "Pending Payment",
  CANCELLED: "Cancelled",
};

export async function getDashboardSummary(
  organizationId: string
): Promise<DashboardSummary> {
  const refDate = getSeedReferenceDate();
  const d30Ago = new Date(refDate.getTime() - 30 * 86400 * 1000);
  const d60Ago = new Date(refDate.getTime() - 60 * 86400 * 1000);
  const d7Ago = new Date(refDate.getTime() - 7 * 86400 * 1000);

  if (isDatabaseConfigured() && prisma) {
    const [orders, payments, inventories, pendingPos] = await Promise.all([
      prisma.order.findMany({
        where: { organizationId },
        select: { status: true, totalPaise: true, placedAt: true },
      }),
      prisma.payment.findMany({
        where: { organizationId },
        include: {
          order: { select: { orderNumber: true, customer: { select: { name: true } } } },
        },
        orderBy: { attemptedAt: "desc" },
      }),
      prisma.inventory.findMany({
        where: { organizationId },
        include: { product: { select: { unitCostPaise: true } } },
      }),
      prisma.purchaseOrder.count({
        where: { organizationId, status: PurchaseOrderStatus.PENDING_APPROVAL },
      }),
    ]);

    return buildSummaryFromRecords({
      dataSource: "database",
      refDate,
      d30Ago,
      d60Ago,
      d7Ago,
      orders,
      payments: payments.map((p) => ({
        id: p.id,
        transactionRef: p.transactionRef,
        orderNumber: p.order.orderNumber,
        customerName: p.order.customer.name,
        amountPaise: p.amountPaise,
        methodLabel: p.methodLabel,
        status: p.status,
        failureReason: p.failureReason,
        attemptedAt: p.attemptedAt,
      })),
      inventories: inventories.map((inv) => ({
        stockOnHand: inv.stockOnHand,
        dailyRunRateTenths: inv.dailyRunRateTenths,
        unitCostPaise: inv.product.unitCostPaise,
      })),
      pendingApprovalsCount: pendingPos,
    });
  }

  // Fallback deterministic store
  const store = getMemoryStore();
  const orgOrders = store.orders.filter((o) => o.organizationId === organizationId);
  const orderMap = new Map(orgOrders.map((o) => [o.id, o]));
  const custMap = new Map(
    store.customers
      .filter((c) => c.organizationId === organizationId)
      .map((c) => [c.id, c.name])
  );
  const orgPayments = store.payments
    .filter((p) => p.organizationId === organizationId)
    .sort((a, b) => b.attemptedAt.getTime() - a.attemptedAt.getTime());
  const orgProducts = store.products.filter(
    (p) => p.organizationId === organizationId
  );
  const pendingApprovalsCount = store.purchaseOrders.filter(
    (po) =>
      po.organizationId === organizationId &&
      po.status === PurchaseOrderStatus.PENDING_APPROVAL
  ).length;

  return buildSummaryFromRecords({
    dataSource: "local-seeded-fallback",
    refDate,
    d30Ago,
    d60Ago,
    d7Ago,
    orders: orgOrders,
    payments: orgPayments.map((p) => {
      const o = orderMap.get(p.orderId);
      return {
        id: p.id,
        transactionRef: p.transactionRef,
        orderNumber: o?.orderNumber ?? "ORD-UNKNOWN",
        customerName: (o && custMap.get(o.customerId)) ?? "Customer",
        amountPaise: p.amountPaise,
        methodLabel: p.methodLabel,
        status: p.status,
        failureReason: p.failureReason,
        attemptedAt: p.attemptedAt,
      };
    }),
    inventories: orgProducts.map((p) => ({
      stockOnHand: p.stockOnHand,
      dailyRunRateTenths: p.dailyRunRateTenths,
      unitCostPaise: p.unitCostPaise,
    })),
    pendingApprovalsCount,
  });
}

function buildSummaryFromRecords(params: {
  dataSource: "database" | "local-seeded-fallback";
  refDate: Date;
  d30Ago: Date;
  d60Ago: Date;
  d7Ago: Date;
  orders: Array<{ status: OrderStatus; totalPaise: number; placedAt: Date }>;
  payments: Array<{
    id: string;
    transactionRef: string;
    orderNumber: string;
    customerName: string;
    amountPaise: number;
    methodLabel: string;
    status: PaymentStatus;
    failureReason: string | null;
    attemptedAt: Date;
  }>;
  inventories: Array<{
    stockOnHand: number;
    dailyRunRateTenths: number;
    unitCostPaise: number;
  }>;
  pendingApprovalsCount: number;
}): DashboardSummary {
  const { orders, payments, inventories, d30Ago, d60Ago, d7Ago, refDate } = params;

  let totalRevenuePaise = 0;
  let previousRevenuePaise = 0;
  let fulfilledOrders = 0;
  let processingOrders = 0;
  const distCounts: Record<string, number> = {
    FULFILLED: 0,
    PROCESSING: 0,
    PENDING_PAYMENT: 0,
    CANCELLED: 0,
  };

  for (const o of orders) {
    distCounts[o.status] = (distCounts[o.status] ?? 0) + 1;
    if (o.status === OrderStatus.FULFILLED) fulfilledOrders += 1;
    if (o.status === OrderStatus.PROCESSING) processingOrders += 1;

    if (o.status !== OrderStatus.CANCELLED) {
      if (o.placedAt >= d30Ago) {
        totalRevenuePaise += o.totalPaise;
      } else if (o.placedAt >= d60Ago && o.placedAt < d30Ago) {
        previousRevenuePaise += o.totalPaise;
      }
    }
  }

  const revenueDeltaPct =
    previousRevenuePaise > 0
      ? Number(
          (
            ((totalRevenuePaise - previousRevenuePaise) / previousRevenuePaise) *
            100
          ).toFixed(1)
        )
      : 0;

  const succeededPayments = payments.filter(
    (p) => p.status === PaymentStatus.SUCCEEDED
  ).length;
  const paymentSuccessRatePct =
    payments.length > 0
      ? Number(((succeededPayments / payments.length) * 100).toFixed(1))
      : 100;

  const failed7d = payments.filter(
    (p) => p.status === PaymentStatus.FAILED && p.attemptedAt >= d7Ago
  );
  const failedPayments7dPaise = failed7d.reduce(
    (sum, p) => sum + p.amountPaise,
    0
  );

  const causeMap = new Map<string, { count: number; amountPaise: number }>();
  for (const p of failed7d) {
    const cause = p.failureReason || "Unknown Error";
    const entry = causeMap.get(cause) ?? { count: 0, amountPaise: 0 };
    entry.count += 1;
    entry.amountPaise += p.amountPaise;
    causeMap.set(cause, entry);
  }
  const paymentFailureCauses = Array.from(causeMap.entries())
    .map(([cause, val]) => ({ cause, ...val }))
    .sort((a, b) => b.count - a.count);

  let inventoryValuePaise = 0;
  let stockoutRiskCount = 0;
  for (const inv of inventories) {
    inventoryValuePaise += inv.stockOnHand * inv.unitCostPaise;
    const dailyRate = Math.max(0.1, inv.dailyRunRateTenths / 10);
    const daysLeft = Math.floor(inv.stockOnHand / dailyRate);
    if (daysLeft <= 7) stockoutRiskCount += 1;
  }

  // Build 10-bucket (3-day each) revenue trend for trailing 30d vs previous 30d
  const revenueTrend: DashboardSummary["revenueTrend"] = [];
  for (let bucket = 9; bucket >= 0; bucket--) {
    const bucketEnd = new Date(refDate.getTime() - bucket * 3 * 86400 * 1000);
    const bucketStart = new Date(bucketEnd.getTime() - 3 * 86400 * 1000);
    const prevEnd = new Date(bucketEnd.getTime() - 30 * 86400 * 1000);
    const prevStart = new Date(bucketStart.getTime() - 30 * 86400 * 1000);

    let currSum = 0;
    let prevSum = 0;
    let currOrders = 0;
    for (const o of orders) {
      if (o.status === OrderStatus.CANCELLED) continue;
      if (o.placedAt >= bucketStart && o.placedAt < bucketEnd) {
        currSum += o.totalPaise;
        currOrders += 1;
      } else if (o.placedAt >= prevStart && o.placedAt < prevEnd) {
        prevSum += o.totalPaise;
      }
    }

    revenueTrend.push({
      date: bucketEnd.toLocaleDateString("en-IN", {
        month: "short",
        day: "numeric",
      }),
      revenueRupees: Math.round(currSum / 100),
      previousMonthRupees: Math.round(prevSum / 100),
      orders: currOrders,
    });
  }

  return {
    dataSource: params.dataSource,
    currency: "INR",
    kpis: {
      totalRevenuePaise,
      previousRevenuePaise,
      revenueDeltaPct,
      totalOrders: orders.length,
      fulfilledOrders,
      processingOrders,
      paymentSuccessRatePct,
      failedPayments7dCount: failed7d.length,
      failedPayments7dPaise,
      inventoryValuePaise,
      skuCount: inventories.length,
      stockoutRiskCount,
      pendingApprovalsCount: params.pendingApprovalsCount,
    },
    revenueTrend,
    orderDistribution: Object.entries(distCounts).map(([status, count]) => ({
      status: ORDER_STATUS_LABELS[status] ?? status,
      count,
      fill: ORDER_STATUS_COLORS[status] ?? "#94A3B8",
    })),
    paymentFailureCauses,
    recentPayments: payments.slice(0, 6).map((p) => ({
      ...p,
      attemptedAt: p.attemptedAt.toISOString(),
    })),
  };
}

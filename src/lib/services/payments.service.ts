import { AuditOutcome, PaymentStatus } from "@prisma/client";
import type { AuthContext } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";

export interface PaymentDTO {
  id: string;
  transactionRef: string;
  orderNumber: string;
  customerName: string;
  gateway: string;
  methodLabel: string;
  amountPaise: number;
  status: string;
  failureCode: string | null;
  failureReason: string | null;
  attemptedAt: string;
}

export interface PaymentFailureAnalysis {
  windowDays: number;
  failedCount: number;
  failedVolumePaise: number;
  causes: Array<{
    cause: string;
    code: string;
    count: number;
    amountPaise: number;
  }>;
}

export async function listPayments(
  organizationId: string,
  options?: {
    status?: string;
    windowDays?: number;
    fromIso?: string;
    toIso?: string;
    limit?: number;
  }
): Promise<{
  payments: PaymentDTO[];
  analysis: PaymentFailureAnalysis;
  dataSource: "database" | "local-seeded-fallback";
}> {
  const windowDays = options?.windowDays ?? 7;
  const limit = Math.min(options?.limit ?? 100, 300);
  const refDate = getSeedReferenceDate();
  const windowStart = options?.fromIso
    ? new Date(options.fromIso)
    : new Date(refDate.getTime() - windowDays * 86400 * 1000);
  const windowEnd = options?.toIso ? new Date(options.toIso) : refDate;

  if (isDatabaseConfigured() && prisma) {
    const statusFilter =
      options?.status && options.status !== "all"
        ? (options.status.toUpperCase() as PaymentStatus)
        : undefined;

    const [rows, failedWindowRows] = await Promise.all([
      prisma.payment.findMany({
        where: {
          organizationId,
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(options?.fromIso || options?.toIso
            ? { attemptedAt: { gte: windowStart, lte: windowEnd } }
            : {}),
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
        take: limit,
      }),
      prisma.payment.findMany({
        where: {
          organizationId,
          status: PaymentStatus.FAILED,
          attemptedAt: { gte: windowStart, lte: windowEnd },
        },
      }),
    ]);

    return {
      dataSource: "database",
      payments: rows.map((p) => ({
        id: p.id,
        transactionRef: p.transactionRef,
        orderNumber: p.order.orderNumber,
        customerName: p.order.customer.name,
        gateway: p.gateway,
        methodLabel: p.methodLabel,
        amountPaise: p.amountPaise,
        status: p.status,
        failureCode: p.failureCode,
        failureReason: p.failureReason,
        attemptedAt: p.attemptedAt.toISOString(),
      })),
      analysis: aggregateFailureCauses(failedWindowRows, windowDays),
    };
  }

  const store = getMemoryStore();
  const orderMap = new Map(
    store.orders
      .filter((o) => o.organizationId === organizationId)
      .map((o) => [o.id, o])
  );
  const custMap = new Map(
    store.customers
      .filter((c) => c.organizationId === organizationId)
      .map((c) => [c.id, c.name])
  );

  const orgPayments = store.payments
    .filter((p) => p.organizationId === organizationId)
    .sort((a, b) => b.attemptedAt.getTime() - a.attemptedAt.getTime());

  const filtered = orgPayments
    .filter((p) =>
      options?.status && options.status !== "all"
        ? p.status.toLowerCase() === options.status.toLowerCase()
        : true
    )
    .filter((p) =>
      options?.fromIso || options?.toIso
        ? p.attemptedAt >= windowStart && p.attemptedAt <= windowEnd
        : true
    );

  const failedWindow = orgPayments.filter(
    (p) =>
      p.status === PaymentStatus.FAILED &&
      p.attemptedAt >= windowStart &&
      p.attemptedAt <= windowEnd
  );

  return {
    dataSource: "local-seeded-fallback",
    payments: filtered.slice(0, limit).map((p) => {
      const ord = orderMap.get(p.orderId);
      return {
        id: p.id,
        transactionRef: p.transactionRef,
        orderNumber: ord?.orderNumber ?? "ORD-UNKNOWN",
        customerName: (ord && custMap.get(ord.customerId)) ?? "Customer",
        gateway: p.gateway,
        methodLabel: p.methodLabel,
        amountPaise: p.amountPaise,
        status: p.status,
        failureCode: p.failureCode,
        failureReason: p.failureReason,
        attemptedAt: p.attemptedAt.toISOString(),
      };
    }),
    analysis: aggregateFailureCauses(failedWindow, windowDays),
  };
}

function aggregateFailureCauses(
  failedRows: Array<{
    amountPaise: number;
    failureCode: string | null;
    failureReason: string | null;
  }>,
  windowDays: number
): PaymentFailureAnalysis {
  const map = new Map<
    string,
    { cause: string; code: string; count: number; amountPaise: number }
  >();
  let failedVolumePaise = 0;

  for (const row of failedRows) {
    failedVolumePaise += row.amountPaise;
    const cause = row.failureReason || "Unknown Decline";
    const code = row.failureCode || "unknown";
    const existing = map.get(code) ?? { cause, code, count: 0, amountPaise: 0 };
    existing.count += 1;
    existing.amountPaise += row.amountPaise;
    map.set(code, existing);
  }

  return {
    windowDays,
    failedCount: failedRows.length,
    failedVolumePaise,
    causes: Array.from(map.values()).sort((a, b) => b.count - a.count),
  };
}

export async function recordBlockedPaymentDeletion(
  ctx: AuthContext,
  paymentId: string
): Promise<void> {
  if (isDatabaseConfigured() && prisma) {
    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        actionKey: "payments.deleteRecord",
        targetResource: paymentId,
        outcome: AuditOutcome.BLOCKED,
        details: `Server RBAC policy blocked payment deletion attempt by ${ctx.roleLabel}. Financial ledger records are immutable.`,
      },
    });
    return;
  }

  const store = getMemoryStore();
  store.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    actorName: ctx.fullName,
    actorRole: ctx.role,
    actionKey: "payments.deleteRecord",
    targetResource: paymentId,
    outcome: AuditOutcome.BLOCKED,
    details: `Server RBAC policy blocked payment deletion attempt by ${ctx.roleLabel}. Financial ledger records are immutable.`,
    createdAt: new Date(),
  });
}

import { AuditOutcome, Prisma, Role } from "@prisma/client";
import type { AuthContext } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|apikey|api_key|authorization|cookie|credential|private_key|session|ssn|gstin)/i;

export function redactSensitiveValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    // Mask Bearer tokens or long credential-like strings
    if (/^Bearer\s+/i.test(value) || /^sk_|^AIza/i.test(value)) {
      return "[REDACTED_CREDENTIAL]";
    }
    return value.length > 500 ? `${value.slice(0, 500)}...[TRUNCATED]` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactSensitiveValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactSensitiveValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export interface StructuredAuditInput {
  actionKey: string;
  workflowId?: string | null;
  targetResource: string;
  outcome: AuditOutcome;
  details: string;
  metadata?: Record<string, unknown>;
}

export async function writeStructuredAudit(
  ctx: AuthContext,
  input: StructuredAuditInput
): Promise<void> {
  const safeMeta = input.metadata
    ? (redactSensitiveValue(input.metadata) as Record<string, unknown>)
    : null;

  if (isDatabaseConfigured() && prisma) {
    await prisma.auditLog
      .create({
        data: {
          organizationId: ctx.organizationId,
          userId: ctx.userId,
          actorName: ctx.fullName,
          actorRole: ctx.role,
          actionKey: input.actionKey,
          workflowId: input.workflowId ?? null,
          targetResource: input.targetResource,
          outcome: input.outcome,
          details: input.details,
          metadataJson: safeMeta
            ? (safeMeta as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
      })
      .catch(() => undefined);
    return;
  }

  const store = getMemoryStore();
  store.auditLogs.unshift({
    id: `aud_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    actorName: ctx.fullName,
    actorRole: ctx.role,
    actionKey: input.actionKey,
    targetResource: input.targetResource,
    outcome: input.outcome,
    details: input.details,
    createdAt: new Date(),
  });
}

export interface AuditLogFilterOptions {
  workflowId?: string;
  actor?: string;
  role?: Role | "ALL";
  actionKey?: string;
  outcome?: AuditOutcome | "ALL";
  recoveryOnly?: boolean;
  approvalOnly?: boolean;
  fromIso?: string;
  toIso?: string;
  search?: string;
  limit?: number;
}

export interface EnrichedAuditEventDTO {
  id: string;
  organizationId: string;
  workflowId: string | null;
  workflowCode: string | null;
  actorName: string;
  actorRole: string;
  actionKey: string;
  targetResource: string;
  outcome: string;
  details: string;
  metadataJson: Record<string, unknown> | null;
  createdAt: string;
}

export async function queryAuditCenter(
  ctx: AuthContext,
  filters: AuditLogFilterOptions = {}
): Promise<{
  events: EnrichedAuditEventDTO[];
  summary: {
    totalEvents: number;
    verifiedCount: number;
    blockedCount: number;
    failedCount: number;
    recoveredCount: number;
    approvalEventsCount: number;
  };
  dataSource: "database" | "local-seeded-fallback";
}> {
  const limit = Math.min(filters.limit ?? 150, 300);

  if (isDatabaseConfigured() && prisma) {
    const where: Prisma.AuditLogWhereInput = {
      organizationId: ctx.organizationId,
      ...(filters.workflowId
        ? {
            OR: [
              { workflowId: filters.workflowId },
              { workflow: { code: filters.workflowId } },
            ],
          }
        : {}),
      ...(filters.role && filters.role !== "ALL"
        ? { actorRole: filters.role }
        : {}),
      ...(filters.outcome && filters.outcome !== "ALL"
        ? { outcome: filters.outcome }
        : {}),
      ...(filters.actionKey
        ? { actionKey: { contains: filters.actionKey, mode: "insensitive" } }
        : {}),
      ...(filters.actor
        ? { actorName: { contains: filters.actor, mode: "insensitive" } }
        : {}),
      ...(filters.fromIso || filters.toIso
        ? {
            createdAt: {
              ...(filters.fromIso ? { gte: new Date(filters.fromIso) } : {}),
              ...(filters.toIso ? { lte: new Date(filters.toIso) } : {}),
            },
          }
        : {}),
    };

    const rows = await prisma.auditLog.findMany({
      where,
      include: { workflow: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    let mapped: EnrichedAuditEventDTO[] = rows.map((r) => ({
      id: r.id,
      organizationId: r.organizationId,
      workflowId: r.workflowId,
      workflowCode: r.workflow?.code ?? null,
      actorName: r.actorName,
      actorRole: r.actorRole,
      actionKey: r.actionKey,
      targetResource: r.targetResource,
      outcome: r.outcome,
      details: r.details,
      metadataJson:
        r.metadataJson && typeof r.metadataJson === "object"
          ? (redactSensitiveValue(r.metadataJson) as Record<string, unknown>)
          : null,
      createdAt: r.createdAt.toISOString(),
    }));

    if (filters.recoveryOnly) {
      mapped = mapped.filter(
        (e) =>
          e.actionKey.includes("recovery") ||
          e.actionKey.includes("reconcile") ||
          e.actionKey.includes("simulation") ||
          e.outcome === "RECOVERED"
      );
    }
    if (filters.approvalOnly) {
      mapped = mapped.filter(
        (e) =>
          e.actionKey.startsWith("approvals.") ||
          e.actionKey.includes("approve")
      );
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      mapped = mapped.filter(
        (e) =>
          e.actionKey.toLowerCase().includes(q) ||
          e.actorName.toLowerCase().includes(q) ||
          e.targetResource.toLowerCase().includes(q) ||
          e.details.toLowerCase().includes(q) ||
          (e.workflowId ?? "").toLowerCase().includes(q) ||
          (e.workflowCode ?? "").toLowerCase().includes(q)
      );
    }

    return {
      dataSource: "database",
      events: mapped,
      summary: {
        totalEvents: mapped.length,
        verifiedCount: mapped.filter(
          (e) => e.outcome === "VERIFIED" || e.outcome === "SUCCESS"
        ).length,
        blockedCount: mapped.filter(
          (e) => e.outcome === "BLOCKED" || e.outcome === "DENIED"
        ).length,
        failedCount: mapped.filter((e) => e.outcome === "FAILED").length,
        recoveredCount: mapped.filter(
          (e) => e.outcome === "RECOVERED" || e.actionKey.includes("recovery")
        ).length,
        approvalEventsCount: mapped.filter(
          (e) =>
            e.actionKey.startsWith("approvals.") ||
            e.actionKey.includes("approve")
        ).length,
      },
    };
  }

  const store = getMemoryStore();
  let mapped: EnrichedAuditEventDTO[] = store.auditLogs
    .filter((a) => a.organizationId === ctx.organizationId)
    .map((r) => ({
      id: r.id,
      organizationId: r.organizationId,
      workflowId: null,
      workflowCode: null,
      actorName: r.actorName,
      actorRole: r.actorRole,
      actionKey: r.actionKey,
      targetResource: r.targetResource,
      outcome: r.outcome,
      details: r.details,
      metadataJson: null,
      createdAt: r.createdAt.toISOString(),
    }));

  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    mapped = mapped.filter(
      (e) =>
        e.actionKey.toLowerCase().includes(q) ||
        e.actorName.toLowerCase().includes(q) ||
        e.details.toLowerCase().includes(q)
    );
  }

  return {
    dataSource: "local-seeded-fallback",
    events: mapped.slice(0, limit),
    summary: {
      totalEvents: mapped.length,
      verifiedCount: mapped.filter(
        (e) => e.outcome === "VERIFIED" || e.outcome === "SUCCESS"
      ).length,
      blockedCount: mapped.filter(
        (e) => e.outcome === "BLOCKED" || e.outcome === "DENIED"
      ).length,
      failedCount: mapped.filter((e) => e.outcome === "FAILED").length,
      recoveredCount: mapped.filter((e) => e.outcome === "RECOVERED").length,
      approvalEventsCount: mapped.filter((e) =>
        e.actionKey.startsWith("approvals.")
      ).length,
    },
  };
}

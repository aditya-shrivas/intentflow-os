import crypto from "crypto";
import {
  ActionRiskLevel,
  ApprovalStatus,
  AuditOutcome,
  Role,
  WorkflowStatus,
} from "@prisma/client";
import {
  assertCanDecideApproval,
  AuthorizationError,
  mapActionRiskToTier,
  ROLE_DISPLAY_LABEL,
  type AuthContext,
  type SecurityRiskTier,
} from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import {
  decidePurchaseOrder,
  listPurchaseOrders,
} from "@/lib/services/purchase-orders.service";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";
import { listSupportTickets } from "@/lib/services/operations.service";

export interface WhatIfPreview {
  proposedAction: string;
  currentState: string;
  expectedStateAfterExecution: string;
  affectedRecordIds: string[];
  estimatedCostPaise: number;
  risks: string[];
  riskTier: SecurityRiskTier;
  requiredRole: Role;
  approvalReason: string;
  expectedOutcome: string;
  isSimulated: boolean;
  parameterHash: string;
}

export interface ApprovalRecordDTO {
  id: string;
  organizationId: string;
  workflowId: string | null;
  workflowCode: string | null;
  workflowTitle: string | null;
  stepKey: string | null;
  actionKey: string;
  resourceRef: string;
  whatIfSummary: string;
  whatIfPreview: WhatIfPreview | null;
  actionParams: Record<string, unknown>;
  affectedRecordIds: string[];
  estimatedCostPaise: number;
  approvalReason: string;
  parameterHash: string | null;
  requiredRole: Role;
  requiredRoleLabel: string;
  riskLevel: ActionRiskLevel;
  riskTier: SecurityRiskTier;
  status: ApprovalStatus;
  requestedById: string | null;
  requestedByName: string;
  decidedById: string | null;
  decidedByName: string | null;
  decisionNotes: string | null;
  decidedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalStringify).join(",")}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify((value as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

export function computeParameterHash(
  actionKey: string,
  params: Record<string, unknown>,
  workflowVersion = 1
): string {
  // Ignore idempotencyKey when hashing functional action parameters
  const cleaned = { ...params };
  delete cleaned.idempotencyKey;
  return crypto
    .createHash("sha256")
    .update(`${actionKey}:v${workflowVersion}:${canonicalStringify(cleaned)}`)
    .digest("hex")
    .slice(0, 24);
}

export async function buildWhatIfPreview(
  ctx: AuthContext,
  input: {
    actionKey: string;
    params: Record<string, unknown>;
    resourceRef?: string;
  }
): Promise<WhatIfPreview> {
  const parameterHash = computeParameterHash(input.actionKey, input.params);

  if (
    input.actionKey === "purchaseOrders.submit" ||
    input.actionKey === "purchaseOrders.approveDraft" ||
    input.actionKey === "purchaseOrders.createDraft"
  ) {
    const rawIds = Array.isArray(input.params.purchaseOrderIds)
      ? (input.params.purchaseOrderIds as string[])
      : input.params.purchaseOrderId
      ? [String(input.params.purchaseOrderId)]
      : [];
    const { purchaseOrders } = await listPurchaseOrders(ctx.organizationId);
    const matchedPos = rawIds
      .map((id) => purchaseOrders.find((p) => p.id === id || p.poNumber === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    const po = matchedPos[0];

    let estimatedCostPaise = matchedPos.reduce((sum, item) => sum + item.totalPaise, 0);
    const affectedIds: string[] = matchedPos.map((p) => p.id);

    if (matchedPos.length === 0 && Array.isArray(input.params.items)) {
      const inv = await listInventoryWithForecast(ctx.organizationId);
      const prodMap = new Map(inv.items.map((i) => [i.productId, i]));
      for (const rawItem of input.params.items as Array<{
        productId?: string;
        quantity?: number;
      }>) {
        const prod = rawItem.productId ? prodMap.get(rawItem.productId) : undefined;
        if (prod) {
          estimatedCostPaise += prod.unitCostPaise * (rawItem.quantity ?? 1);
          affectedIds.push(prod.productId);
        }
      }
    }

    const isSubmit = input.actionKey === "purchaseOrders.submit";
    const isApproveDraft = input.actionKey === "purchaseOrders.approveDraft";
    const poSummaryLabel =
      matchedPos.length > 1
        ? `${matchedPos.length} grouped drafts (${matchedPos.map((p) => p.poNumber).join(", ")})`
        : po?.poNumber ?? (rawIds[0] || "Draft PO");

    return {
      proposedAction: isSubmit
        ? `Submit Purchase Order ${poSummaryLabel} (Simulated Vendor Dispatch)`
        : isApproveDraft
        ? `Approve Draft Purchase Order ${poSummaryLabel} (Preserve Approved Draft)`
        : "Create Draft Purchase Order",
      currentState:
        matchedPos.length > 0
          ? `${poSummaryLabel} is ${po?.status} (${matchedPos.map((p) => `${p.supplierName}: ${p.itemsSummary}`).join("; ")})`
          : "No Purchase Order created yet for selected shortage SKUs.",
      expectedStateAfterExecution: isSubmit
        ? "PO transitions to SUBMITTED (simulated internal workflow state; no external supplier payment or API dispatch performed)."
        : isApproveDraft
        ? "PO draft transitions to APPROVED and is preserved for explicit authorization/submission later (NOT auto-submitted)."
        : "Draft PO persisted in PENDING_APPROVAL state awaiting Manager sign-off.",
      affectedRecordIds: affectedIds,
      estimatedCostPaise,
      risks: isSubmit
        ? [
            "Financial commitment (simulated INR procurement spend).",
            "Requires Manager or Administrator authorization before submission.",
          ]
        : [
            "Formal draft sign-off for replenishment procurement (does NOT submit to vendor).",
            "Requires Manager or Administrator authorization.",
          ],
      riskTier: "HIGH",
      requiredRole: Role.MANAGER,
      approvalReason: isSubmit
        ? "Policy requires Manager approval before submitting purchase orders."
        : "Policy requires Manager approval to authorize replenishment purchase order draft(s).",
      expectedOutcome: isSubmit
        ? "Committed simulated spend logged in AuditLog; inventory replenishment tracked."
        : "Approved PO draft persisted in APPROVED state with independent verification.",
      isSimulated: true,
      parameterHash,
    };
  }

  if (input.actionKey === "support.assignTicket") {
    const ticketId = String(input.params.ticketId || "");
    const { tickets } = await listSupportTickets(ctx.organizationId);
    const found = tickets.find(
      (t) => t.id === ticketId || t.ticketNumber === ticketId
    );
    return {
      proposedAction: `Assign ticket ${found?.ticketNumber ?? ticketId}`,
      currentState: found
        ? `Status: ${found.status}, Priority: ${found.priority}, Assignee: ${found.assignee ?? "Unassigned"}`
        : "Ticket lookup pending",
      expectedStateAfterExecution:
        "Ticket assigned to authorized Support Executive and moved to IN_PROGRESS.",
      affectedRecordIds: found ? [found.id] : [],
      estimatedCostPaise: 0,
      risks: ["Changes customer SLA ownership."],
      riskTier: "MEDIUM",
      requiredRole: Role.SUPPORT_EXECUTIVE,
      approvalReason: "Ticket ownership change review.",
      expectedOutcome: "SLA timer tracked under assigned specialist.",
      isSimulated: false,
      parameterHash,
    };
  }

  return {
    proposedAction: input.resourceRef || input.actionKey,
    currentState: "Pending execution in tenant workspace.",
    expectedStateAfterExecution: `Executes ${input.actionKey} deterministically.`,
    affectedRecordIds: [],
    estimatedCostPaise: 0,
    risks: ["Authorized state mutation."],
    riskTier: "MEDIUM",
    requiredRole: Role.MANAGER,
    approvalReason: "Governance review requested before mutation.",
    expectedOutcome: "State verified and logged in AuditLog.",
    isSimulated: true,
    parameterHash,
  };
}

export async function createApprovalRequest(
  ctx: AuthContext,
  input: {
    workflowId?: string | null;
    stepKey?: string | null;
    actionKey: string;
    resourceRef: string;
    actionParams: Record<string, unknown>;
    requiredRole?: Role;
    riskLevel?: ActionRiskLevel;
    approvalReason?: string;
    expiresInHours?: number;
    idempotencyKey?: string;
  }
): Promise<ApprovalRecordDTO> {
  const preview = await buildWhatIfPreview(ctx, {
    actionKey: input.actionKey,
    params: input.actionParams,
    resourceRef: input.resourceRef,
  });

  const expiresAt = new Date(
    Date.now() + (input.expiresInHours ?? 24) * 3600 * 1000
  );
  const requiredRole = input.requiredRole ?? preview.requiredRole;
  const riskLevel = input.riskLevel ?? ActionRiskLevel.APPROVAL_REQUIRED;
  const approvalReason = input.approvalReason ?? preview.approvalReason;
  const whatIfSummary = `${preview.proposedAction} — ${preview.expectedStateAfterExecution}`;

  if (isDatabaseConfigured() && prisma) {
    if (input.idempotencyKey) {
      const existing = await prisma.approval.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: ctx.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: {
          workflow: { select: { code: true, title: true } },
          requestedBy: { select: { fullName: true } },
          decidedBy: { select: { fullName: true } },
        },
      });
      if (existing) {
        return mapDbApproval(existing);
      }
    }

    const created = await prisma.approval.create({
      data: {
        organizationId: ctx.organizationId,
        workflowId: input.workflowId ?? null,
        stepKey: input.stepKey ?? null,
        actionKey: input.actionKey,
        resourceRef: input.resourceRef,
        whatIfSummary,
        whatIfPreviewJson: preview as unknown as object,
        actionParamsJson: input.actionParams as object,
        affectedRecordIds: preview.affectedRecordIds as object,
        estimatedCostPaise: preview.estimatedCostPaise,
        approvalReason,
        parameterHash: preview.parameterHash,
        requiredRole,
        riskLevel,
        status: ApprovalStatus.PENDING,
        requestedById: ctx.userId,
        expiresAt,
        idempotencyKey: input.idempotencyKey ?? null,
      },
      include: {
        workflow: { select: { code: true, title: true } },
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        workflowId: input.workflowId ?? null,
        actionKey: "approvals.request",
        targetResource: created.id,
        outcome: AuditOutcome.PENDING,
        details: `Created approval request ${created.id} for ${input.actionKey} (${input.resourceRef}).`,
      },
    });

    return mapDbApproval(created);
  }

  const mem = getMemoryStore() as unknown as {
    approvals?: ApprovalRecordDTO[];
  };
  if (!mem.approvals) mem.approvals = [];

  if (input.idempotencyKey) {
    const dup = mem.approvals.find(
      (a) =>
        a.organizationId === ctx.organizationId &&
        a.parameterHash === preview.parameterHash &&
        a.workflowId === (input.workflowId ?? null) &&
        a.status === ApprovalStatus.PENDING
    );
    if (dup) return dup;
  }

  const record: ApprovalRecordDTO = {
    id: `apr_${Date.now()}_${Math.floor(Math.random() * 100)}`,
    organizationId: ctx.organizationId,
    workflowId: input.workflowId ?? null,
    workflowCode: null,
    workflowTitle: null,
    stepKey: input.stepKey ?? null,
    actionKey: input.actionKey,
    resourceRef: input.resourceRef,
    whatIfSummary,
    whatIfPreview: preview,
    actionParams: input.actionParams,
    affectedRecordIds: preview.affectedRecordIds,
    estimatedCostPaise: preview.estimatedCostPaise,
    approvalReason,
    parameterHash: preview.parameterHash,
    requiredRole,
    requiredRoleLabel: ROLE_DISPLAY_LABEL[requiredRole],
    riskLevel,
    riskTier: mapActionRiskToTier(riskLevel),
    status: ApprovalStatus.PENDING,
    requestedById: ctx.userId,
    requestedByName: ctx.fullName,
    decidedById: null,
    decidedByName: null,
    decisionNotes: null,
    decidedAt: null,
    expiresAt: expiresAt.toISOString(),
    createdAt: new Date().toISOString(),
  };
  mem.approvals.unshift(record);
  return record;
}

export async function expireOverdueApprovals(organizationId: string) {
  const now = new Date();
  if (isDatabaseConfigured() && prisma) {
    await prisma.approval.updateMany({
      where: {
        organizationId,
        status: ApprovalStatus.PENDING,
        expiresAt: { lt: now },
      },
      data: {
        status: ApprovalStatus.EXPIRED,
        decisionNotes: "Automatically expired after approval window elapsed.",
      },
    });
    return;
  }

  const mem = getMemoryStore() as unknown as {
    approvals?: ApprovalRecordDTO[];
  };
  (mem.approvals ?? []).forEach((a) => {
    if (
      a.organizationId === organizationId &&
      a.status === ApprovalStatus.PENDING &&
      a.expiresAt &&
      new Date(a.expiresAt) < now
    ) {
      a.status = ApprovalStatus.EXPIRED;
      a.decisionNotes = "Automatically expired after approval window elapsed.";
    }
  });
}

export async function listApprovals(
  ctx: AuthContext,
  options?: { status?: string }
): Promise<{
  approvals: ApprovalRecordDTO[];
  counts: Record<string, number>;
  dataSource: "database" | "local-seeded-fallback";
}> {
  await expireOverdueApprovals(ctx.organizationId);

  if (isDatabaseConfigured() && prisma) {
    const rows = await prisma.approval.findMany({
      where: { organizationId: ctx.organizationId },
      include: {
        workflow: { select: { code: true, title: true } },
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const all = rows.map(mapDbApproval);
    const counts = countByStatus(all);
    const filtered =
      options?.status && options.status !== "ALL"
        ? all.filter((a) => a.status === options.status)
        : all;

    return { approvals: filtered, counts, dataSource: "database" };
  }

  const mem = getMemoryStore() as unknown as {
    approvals?: ApprovalRecordDTO[];
  };
  const all = (mem.approvals ?? []).filter(
    (a) => a.organizationId === ctx.organizationId
  );
  const counts = countByStatus(all);
  const filtered =
    options?.status && options.status !== "ALL"
      ? all.filter((a) => a.status === options.status)
      : all;

  return { approvals: filtered, counts, dataSource: "local-seeded-fallback" };
}

export async function decideApproval(
  ctx: AuthContext,
  approvalId: string,
  input: {
    decision: "APPROVE" | "REJECT" | "CANCEL";
    decisionNotes?: string;
    enforceSeparationOfDuties?: boolean;
  }
): Promise<ApprovalRecordDTO> {
  await expireOverdueApprovals(ctx.organizationId);

  if (isDatabaseConfigured() && prisma) {
    const existing = await prisma.approval.findFirst({
      where: { id: approvalId, organizationId: ctx.organizationId },
    });
    if (!existing) {
      throw new AuthorizationError(
        "Approval not found in current organization.",
        404
      );
    }
    if (existing.status !== ApprovalStatus.PENDING) {
      throw new AuthorizationError(
        `Approval ${approvalId} is already ${existing.status}.`,
        409
      );
    }

    if (input.decision === "CANCEL") {
      const isRequester = existing.requestedById === ctx.userId;
      const isPrivileged =
        ctx.role === Role.MANAGER || ctx.role === Role.ADMINISTRATOR;
      if (!isRequester && !isPrivileged) {
        throw new AuthorizationError(
          "Only the requester, Manager, or Administrator can cancel an approval.",
          403
        );
      }
    } else {
      assertCanDecideApproval(ctx, {
        organizationId: existing.organizationId,
        requiredRole: existing.requiredRole,
        requestedById: existing.requestedById,
        estimatedCostPaise: existing.estimatedCostPaise,
        enforceSeparationOfDuties: input.enforceSeparationOfDuties,
      });
    }

    const nextStatus =
      input.decision === "APPROVE"
        ? ApprovalStatus.APPROVED
        : input.decision === "REJECT"
        ? ApprovalStatus.REJECTED
        : ApprovalStatus.CANCELLED;

    // Transactional atomic transition to prevent duplicate concurrent decisions
    const updated = await prisma.approval.updateMany({
      where: {
        id: existing.id,
        organizationId: ctx.organizationId,
        status: ApprovalStatus.PENDING,
      },
      data: {
        status: nextStatus,
        decidedById: ctx.userId,
        decidedAt: new Date(),
        decisionNotes: input.decisionNotes ?? null,
      },
    });

    if (updated.count === 0) {
      throw new AuthorizationError(
        "Concurrent approval decision detected; state already changed.",
        409
      );
    }

    if (
      existing.workflowId &&
      (nextStatus === ApprovalStatus.REJECTED ||
        nextStatus === ApprovalStatus.CANCELLED)
    ) {
      await prisma.workflow.updateMany({
        where: {
          id: existing.workflowId,
          organizationId: ctx.organizationId,
          status: WorkflowStatus.AWAITING_APPROVAL,
        },
        data: {
          status:
            nextStatus === ApprovalStatus.CANCELLED
              ? WorkflowStatus.CANCELLED
              : WorkflowStatus.BLOCKED,
        },
      });
      if (existing.stepKey) {
        await prisma.workflowStep.updateMany({
          where: {
            workflowId: existing.workflowId,
            stepKey: existing.stepKey,
          },
          data: {
            status: "BLOCKED",
            errorText: `Approval '${existing.id}' was ${nextStatus} by ${ctx.fullName}.`,
          },
        });
      }
      if (
        nextStatus === ApprovalStatus.REJECTED &&
        (existing.actionKey === "purchaseOrders.approveDraft" ||
          existing.actionKey === "purchaseOrders.submit")
      ) {
        const rawParams = (existing.actionParamsJson ?? {}) as {
          purchaseOrderId?: string;
          purchaseOrderIds?: string[];
        };
        const poIds = Array.isArray(rawParams.purchaseOrderIds)
          ? rawParams.purchaseOrderIds
          : rawParams.purchaseOrderId
          ? [rawParams.purchaseOrderId]
          : [];
        for (const pid of poIds) {
          await decidePurchaseOrder(ctx, pid, "REJECT", "APPROVE_DRAFT").catch(
            () => undefined
          );
        }
      }
    }

    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        workflowId: existing.workflowId,
        actionKey: `approvals.${input.decision.toLowerCase()}`,
        targetResource: existing.id,
        outcome:
          nextStatus === ApprovalStatus.APPROVED
            ? AuditOutcome.VERIFIED
            : AuditOutcome.BLOCKED,
        details: `${input.decision} by ${ctx.fullName} (${ctx.roleLabel}) for ${existing.resourceRef}${
          input.decisionNotes ? `: ${input.decisionNotes}` : ""
        }`,
      },
    });

    const refreshed = await prisma.approval.findUniqueOrThrow({
      where: { id: existing.id },
      include: {
        workflow: { select: { code: true, title: true } },
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
    });
    return mapDbApproval(refreshed);
  }

  // Fallback memory store
  const mem = getMemoryStore() as unknown as {
    approvals?: ApprovalRecordDTO[];
  };
  const existing = (mem.approvals ?? []).find(
    (a) => a.id === approvalId && a.organizationId === ctx.organizationId
  );
  if (!existing) {
    throw new AuthorizationError("Approval not found in organization.", 404);
  }
  if (existing.status !== ApprovalStatus.PENDING) {
    throw new AuthorizationError(
      `Approval ${approvalId} is already ${existing.status}.`,
      409
    );
  }

  if (input.decision !== "CANCEL") {
    assertCanDecideApproval(ctx, {
      organizationId: existing.organizationId,
      requiredRole: existing.requiredRole,
      requestedById: existing.requestedById,
      estimatedCostPaise: existing.estimatedCostPaise,
      enforceSeparationOfDuties: input.enforceSeparationOfDuties,
    });
  }

  existing.status =
    input.decision === "APPROVE"
      ? ApprovalStatus.APPROVED
      : input.decision === "REJECT"
      ? ApprovalStatus.REJECTED
      : ApprovalStatus.CANCELLED;
  existing.decidedById = ctx.userId;
  existing.decidedByName = ctx.fullName;
  existing.decidedAt = new Date().toISOString();
  existing.decisionNotes = input.decisionNotes ?? null;

  return existing;
}

export async function invalidateApprovalsForChangedParams(
  organizationId: string,
  workflowId: string,
  stepKey: string,
  newParamsHash: string
) {
  if (isDatabaseConfigured() && prisma) {
    await prisma.approval.updateMany({
      where: {
        organizationId,
        workflowId,
        stepKey,
        status: { in: [ApprovalStatus.PENDING, ApprovalStatus.APPROVED] },
        NOT: { parameterHash: newParamsHash },
      },
      data: {
        status: ApprovalStatus.CANCELLED,
        decisionNotes:
          "Invalidated automatically because action parameters changed.",
      },
    });
    return;
  }

  const mem = getMemoryStore() as unknown as {
    approvals?: ApprovalRecordDTO[];
  };
  (mem.approvals ?? []).forEach((a) => {
    if (
      a.organizationId === organizationId &&
      a.workflowId === workflowId &&
      a.stepKey === stepKey &&
      (a.status === ApprovalStatus.PENDING ||
        a.status === ApprovalStatus.APPROVED) &&
      a.parameterHash !== newParamsHash
    ) {
      a.status = ApprovalStatus.CANCELLED;
      a.decisionNotes =
        "Invalidated automatically because action parameters changed.";
    }
  });
}

function countByStatus(rows: ApprovalRecordDTO[]): Record<string, number> {
  const counts: Record<string, number> = {
    ALL: rows.length,
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
    EXPIRED: 0,
    CANCELLED: 0,
  };
  for (const r of rows) {
    counts[r.status] = (counts[r.status] ?? 0) + 1;
  }
  return counts;
}

function mapDbApproval(row: {
  id: string;
  organizationId: string;
  workflowId: string | null;
  stepKey: string | null;
  actionKey: string;
  resourceRef: string;
  whatIfSummary: string;
  whatIfPreviewJson: unknown;
  actionParamsJson: unknown;
  affectedRecordIds: unknown;
  estimatedCostPaise: number | null;
  approvalReason: string | null;
  parameterHash: string | null;
  requiredRole: Role;
  riskLevel: ActionRiskLevel;
  status: ApprovalStatus;
  requestedById: string | null;
  decidedById: string | null;
  decisionNotes: string | null;
  decidedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  workflow?: { code: string; title: string } | null;
  requestedBy?: { fullName: string } | null;
  decidedBy?: { fullName: string } | null;
}): ApprovalRecordDTO {
  return {
    id: row.id,
    organizationId: row.organizationId,
    workflowId: row.workflowId,
    workflowCode: row.workflow?.code ?? null,
    workflowTitle: row.workflow?.title ?? null,
    stepKey: row.stepKey,
    actionKey: row.actionKey,
    resourceRef: row.resourceRef,
    whatIfSummary: row.whatIfSummary,
    whatIfPreview: (row.whatIfPreviewJson as WhatIfPreview | null) ?? null,
    actionParams: (row.actionParamsJson as Record<string, unknown>) ?? {},
    affectedRecordIds: Array.isArray(row.affectedRecordIds)
      ? (row.affectedRecordIds as string[])
      : [],
    estimatedCostPaise: row.estimatedCostPaise ?? 0,
    approvalReason:
      row.approvalReason ?? "Requires authorized governance approval.",
    parameterHash: row.parameterHash,
    requiredRole: row.requiredRole,
    requiredRoleLabel: ROLE_DISPLAY_LABEL[row.requiredRole],
    riskLevel: row.riskLevel,
    riskTier: mapActionRiskToTier(row.riskLevel),
    status: row.status,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy?.fullName ?? "IntentFlow Planner",
    decidedById: row.decidedById,
    decidedByName: row.decidedBy?.fullName ?? null,
    decisionNotes: row.decisionNotes,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

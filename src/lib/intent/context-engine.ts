import { z } from "zod";
import { ROLE_PERMISSIONS, type AuthContext } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";

export const ClientContextInputSchema = z.object({
  currentRoute: z.string().max(120).default("/intent"),
  selectedRecordIds: z.array(z.string().max(80)).max(50).default([]),
  activeFilters: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .default({}),
  previousIntentId: z.string().max(80).nullable().optional(),
  previousWorkflowId: z.string().max(80).nullable().optional(),
});

export type ClientContextInput = z.infer<typeof ClientContextInputSchema>;

export interface ApplicationContext {
  currentRoute: string;
  user: {
    userId: string;
    fullName: string;
    email: string;
    role: string;
    roleLabel: string;
    permissions: string[];
  };
  organization: {
    organizationId: string;
    organizationName: string;
    currency: "INR";
  };
  selectedRecordIds: string[];
  activeFilters: Record<string, string | number | boolean | null>;
  previousIntent: {
    id: string;
    rawPrompt: string;
    extractedDomain: string;
    status: string;
    filters?: Record<string, unknown>;
  } | null;
  previousWorkflow: {
    id: string;
    code: string;
    title: string;
    status: string;
  } | null;
}

export async function buildApplicationContext(
  authCtx: AuthContext,
  rawClientContext?: Partial<ClientContextInput>
): Promise<ApplicationContext> {
  const clientCtx = ClientContextInputSchema.parse(rawClientContext ?? {});
  const allowedPerms = Array.from(ROLE_PERMISSIONS[authCtx.role] ?? []);

  let previousIntent: ApplicationContext["previousIntent"] = null;
  let previousWorkflow: ApplicationContext["previousWorkflow"] = null;

  if (isDatabaseConfigured() && prisma) {
    const intentRow = clientCtx.previousIntentId
      ? await prisma.intent.findFirst({
          where: {
            id: clientCtx.previousIntentId,
            organizationId: authCtx.organizationId,
          },
        })
      : await prisma.intent.findFirst({
          where: {
            organizationId: authCtx.organizationId,
            userId: authCtx.userId,
          },
          orderBy: { createdAt: "desc" },
        });

    if (intentRow) {
      const sj = intentRow.structuredJson as Record<string, unknown> | null;
      previousIntent = {
        id: intentRow.id,
        rawPrompt: intentRow.rawPrompt,
        extractedDomain: intentRow.extractedDomain,
        status: intentRow.status,
        filters:
          sj && typeof sj.filters === "object" && sj.filters !== null
            ? (sj.filters as Record<string, unknown>)
            : undefined,
      };
    }

    if (clientCtx.previousWorkflowId) {
      const wf = await prisma.workflow.findFirst({
        where: {
          id: clientCtx.previousWorkflowId,
          organizationId: authCtx.organizationId,
        },
      });
      if (wf) {
        previousWorkflow = {
          id: wf.id,
          code: wf.code,
          title: wf.title,
          status: wf.status,
        };
      }
    }
  } else {
    const mem = getMemoryStore() as unknown as {
      intents?: Array<{
        id: string;
        organizationId: string;
        userId: string | null;
        rawPrompt: string;
        extractedDomain: string;
        status: string;
        structuredJson: Record<string, unknown>;
      }>;
    };
    const intents = (mem.intents ?? []).filter(
      (i) => i.organizationId === authCtx.organizationId
    );
    const match = clientCtx.previousIntentId
      ? intents.find((i) => i.id === clientCtx.previousIntentId)
      : intents[0];

    if (match) {
      previousIntent = {
        id: match.id,
        rawPrompt: match.rawPrompt,
        extractedDomain: match.extractedDomain,
        status: match.status,
        filters:
          typeof match.structuredJson?.filters === "object"
            ? (match.structuredJson.filters as Record<string, unknown>)
            : undefined,
      };
    }
  }

  // Prevent cross-tenant ID leakage from client-supplied selectedRecordIds
  let sanitizedSelectedIds = clientCtx.selectedRecordIds;
  if (sanitizedSelectedIds.length > 0 && isDatabaseConfigured() && prisma) {
    const [otherProds, otherPayments, otherOrders, otherPOs, otherTickets] =
      await Promise.all([
        prisma.product.findMany({
          where: {
            id: { in: sanitizedSelectedIds },
            organizationId: { not: authCtx.organizationId },
          },
          select: { id: true },
        }),
        prisma.payment.findMany({
          where: {
            id: { in: sanitizedSelectedIds },
            organizationId: { not: authCtx.organizationId },
          },
          select: { id: true },
        }),
        prisma.order.findMany({
          where: {
            id: { in: sanitizedSelectedIds },
            organizationId: { not: authCtx.organizationId },
          },
          select: { id: true },
        }),
        prisma.purchaseOrder.findMany({
          where: {
            id: { in: sanitizedSelectedIds },
            organizationId: { not: authCtx.organizationId },
          },
          select: { id: true },
        }),
        prisma.supportTicket.findMany({
          where: {
            id: { in: sanitizedSelectedIds },
            organizationId: { not: authCtx.organizationId },
          },
          select: { id: true },
        }),
      ]);
    const foreignIds = new Set([
      ...otherProds.map((r) => r.id),
      ...otherPayments.map((r) => r.id),
      ...otherOrders.map((r) => r.id),
      ...otherPOs.map((r) => r.id),
      ...otherTickets.map((r) => r.id),
    ]);
    if (foreignIds.size > 0) {
      sanitizedSelectedIds = sanitizedSelectedIds.filter((id) => !foreignIds.has(id));
    }
  }

  return {
    currentRoute: clientCtx.currentRoute,
    user: {
      userId: authCtx.userId,
      fullName: authCtx.fullName,
      email: authCtx.email,
      role: authCtx.role,
      roleLabel: authCtx.roleLabel,
      permissions: allowedPerms,
    },
    organization: {
      organizationId: authCtx.organizationId,
      organizationName: authCtx.organizationName,
      currency: "INR",
    },
    selectedRecordIds: sanitizedSelectedIds,
    activeFilters: clientCtx.activeFilters,
    previousIntent,
    previousWorkflow,
  };
}

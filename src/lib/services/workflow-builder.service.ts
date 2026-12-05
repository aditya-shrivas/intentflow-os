import { ActionRiskLevel, AuditOutcome, StepStatus, WorkflowStatus } from "@prisma/client";
import { z } from "zod";
import { AuthorizationError, hasPermission, type AuthContext } from "@/lib/auth/rbac";
import { getExecutableActions, getActionById } from "@/lib/actions/registry";
import { getIntegrationStudioCatalog } from "@/lib/services/integrations.service";
import { writeStructuredAudit } from "@/lib/services/audit.service";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { optimizeWorkflowPlan } from "@/lib/workflow/optimizer";
import { validateWorkflowGraph } from "@/lib/workflow/planner";
import { getPersistedWorkflow } from "@/lib/workflow/engine";
import type {
  PersistedWorkflowView,
  PlannedWorkflowStep,
  WorkflowGraphPlan,
} from "@/lib/workflow/types";

export const IMMUTABLE_HISTORICAL_CODES = new Set([
  "WF-2059",
  "WF-1435",
  "WF-9889",
  "WF-6618",
]);

export interface BuilderParamSpec {
  name: string;
  type: "string" | "number" | "boolean" | "enum" | "array" | "object";
  required: boolean;
  enumValues?: string[];
  description?: string;
}

export interface BuilderActionCatalogItem {
  actionId: string;
  domain: string;
  group: string;
  description: string;
  expectedEffects: string;
  riskLevel: string;
  requiredPermissions: string[];
  approvalRequired: boolean;
  verificationSupported: boolean;
  estimatedCostMs: number;
  paramsSchema: BuilderParamSpec[];
}

export const DraftStepInputSchema = z.object({
  stepKey: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-zA-Z0-9_]+$/, "stepKey must be alphanumeric/underscore"),
  actionId: z.string().trim().min(2).max(80),
  label: z.string().trim().min(2).max(120),
  params: z.record(z.string(), z.unknown()).default({}),
  dependsOn: z.array(z.string().max(64)).max(15).default([]),
  inputRefs: z.array(z.string().max(120)).max(20).default([]),
  producesKeys: z.array(z.string().max(60)).max(20).default([]),
  isMandatory: z.boolean().optional(),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
});

export const DraftGraphPayloadSchema = z.object({
  workflowId: z.string().max(80).optional(),
  objective: z.string().trim().min(5, "Explicit business objective (>= 5 chars) is required.").max(600),
  title: z.string().trim().min(3).max(120).optional(),
  expectedVersion: z.number().int().min(0).optional(),
  steps: z.array(DraftStepInputSchema).min(1).max(20),
});

export type DraftGraphPayload = z.infer<typeof DraftGraphPayloadSchema>;

function mapActionDomainToGroup(domain: string, actionId: string): string {
  if (actionId === "reports.verify") return "Verification";
  if (domain === "Purchase Orders") return "Procurement";
  if (domain === "Analytics") return "Revenue";
  return domain;
}

export function extractZodParamSpecs(schema: z.ZodTypeAny): BuilderParamSpec[] {
  const unwrapped = schema instanceof z.ZodDefault ? schema.unwrap() : schema;
  if (!(unwrapped instanceof z.ZodObject)) return [];
  const shape = unwrapped.shape as Record<string, z.ZodTypeAny>;
  return Object.entries(shape).map(([name, fieldSchema]) => {
    let cur: z.ZodTypeAny = fieldSchema;
    let required = true;
    while (
      cur instanceof z.ZodOptional ||
      cur instanceof z.ZodDefault ||
      cur instanceof z.ZodNullable
    ) {
      if (cur instanceof z.ZodOptional || cur instanceof z.ZodDefault) {
        required = false;
      }
      cur = cur.unwrap() as z.ZodTypeAny;
    }

    let type: BuilderParamSpec["type"] = "string";
    let enumValues: string[] | undefined;

    if (cur instanceof z.ZodBoolean) {
      type = "boolean";
    } else if (cur instanceof z.ZodNumber) {
      type = "number";
    } else if (cur instanceof z.ZodEnum) {
      type = "enum";
      enumValues = Object.values((cur as z.ZodEnum<Record<string, string>>).enum);
    } else if (cur instanceof z.ZodArray) {
      type = "array";
    } else if (cur instanceof z.ZodObject || cur instanceof z.ZodRecord) {
      type = "object";
    }

    return {
      name,
      type,
      required,
      ...(enumValues ? { enumValues } : {}),
    };
  });
}

function scanParamsForUnsafeCode(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^(https?|javascript|data):\/\//i.test(trimmed) || /^javascript:/i.test(trimmed)) {
      return "External or executable URLs are forbidden in workflow parameters.";
    }
    if (
      /(<script\b|\beval\s*\(|new\s+Function\b|child_process|\bdrop\s+table\b|\bdelete\s+from\b|\btruncate\s+table\b)/i.test(
        trimmed
      )
    ) {
      return "Executable code, HTML scripts, shell, or raw SQL patterns are forbidden.";
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = scanParamsForUnsafeCode(item);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) {
      const hit = scanParamsForUnsafeCode(v);
      if (hit) return hit;
    }
  }
  return null;
}

export async function getBuilderActionPalette(
  ctx: AuthContext
): Promise<BuilderActionCatalogItem[]> {
  const catalog = await getIntegrationStudioCatalog(ctx).catch(() => null);
  const disabledSet = new Set(
    (catalog?.actions ?? []).filter((a) => !a.enabled).map((a) => a.actionId)
  );

  return getExecutableActions()
    .filter(
      (def) =>
        def.implemented &&
        def.executable &&
        def.riskLevel !== ActionRiskLevel.BLOCKED &&
        !disabledSet.has(def.actionId) &&
        def.requiredPermissions.every((p) => hasPermission(ctx.role, p))
    )
    .map((def) => ({
      actionId: def.actionId,
      domain: def.domain,
      group: mapActionDomainToGroup(def.domain, def.actionId),
      description: def.description,
      expectedEffects: def.expectedEffects,
      riskLevel: def.riskLevel,
      requiredPermissions: def.requiredPermissions,
      approvalRequired: def.approvalRequired,
      verificationSupported: def.actionId !== "navigation.openWorkspace",
      estimatedCostMs: def.estimatedCostMs,
      paramsSchema: extractZodParamSpecs(def.inputSchema),
    }));
}

export async function validateVisualDraftGraph(
  ctx: AuthContext,
  rawInput: unknown
) {
  const input = DraftGraphPayloadSchema.parse(rawInput);
  const catalog = await getIntegrationStudioCatalog(ctx).catch(() => null);
  const disabledSet = new Set(
    (catalog?.actions ?? []).filter((a) => !a.enabled).map((a) => a.actionId)
  );

  const issues: string[] = [];
  const totalEdges = input.steps.reduce((s, st) => s + st.dependsOn.length, 0);
  if (totalEdges > 60) {
    issues.push("Graph complexity limit exceeded (maximum 60 dependency edges).");
  }

  for (const st of input.steps) {
    if (disabledSet.has(st.actionId)) {
      issues.push(
        `Action '${st.actionId}' is disabled by Integration Studio security policy.`
      );
    }
    if (st.dependsOn.includes(st.stepKey)) {
      issues.push(`Self-dependency detected on step '${st.stepKey}'.`);
    }
    const unsafeMsg = scanParamsForUnsafeCode(st.params);
    if (unsafeMsg) {
      issues.push(`Unsafe parameter in '${st.stepKey}': ${unsafeMsg}`);
    }
    if (st.actionId === "navigation.openWorkspace" && typeof st.params.route === "string") {
      if (!st.params.route.startsWith("/")) {
        issues.push(`Invalid navigation route '${st.params.route}': must be an internal path starting with '/'.`);
      }
    }
  }

  // Governance protections:
  const hasPoCreate = input.steps.some((s) => s.actionId === "purchaseOrders.createDraft");
  const hasPoApprove = input.steps.some(
    (s) =>
      s.actionId === "purchaseOrders.requestApproval" ||
      s.actionId === "purchaseOrders.approveDraft"
  );
  const hasPoSubmit = input.steps.some((s) => s.actionId === "purchaseOrders.submit");
  if (hasPoCreate && !hasPoApprove) {
    issues.push(
      "Governance violation: Creating Purchase Order drafts requires an approval gate step (purchaseOrders.requestApproval or purchaseOrders.approveDraft)."
    );
  }
  if (hasPoSubmit) {
    const explicitSubmitIntent = /\b(submit|dispatch|send\s+(?:po|purchase\s+order)\s+to\s+supplier)\b/i.test(
      input.objective
    );
    if (!explicitSubmitIntent) {
      issues.push(
        "Unrequested sensitive operation: purchaseOrders.submit is blocked unless the explicit draft objective requests vendor submission."
      );
    }
    if (!hasPoApprove) {
      issues.push(
        "Governance violation: purchaseOrders.submit cannot bypass mandatory Manager approval."
      );
    }
  }

  // Verification preservation for mutating/reporting drafts
  const hasReportGen = input.steps.some((s) => s.actionId === "reports.generate");
  const hasReportVerify = input.steps.some((s) => s.actionId === "reports.verify");
  if (hasReportGen && !hasReportVerify) {
    issues.push(
      "Verification protection: drafts containing 'reports.generate' must retain 'reports.verify' for independent report verification."
    );
  }

  // If editing an existing workflow, ensure mandatory hard constraints aren't stripped
  if (input.workflowId) {
    const existing = await getPersistedWorkflow(ctx, input.workflowId);
    if (existing) {
      if (
        IMMUTABLE_HISTORICAL_CODES.has(existing.code) ||
        existing.status !== WorkflowStatus.PLANNED
      ) {
        issues.push(
          `Workflow ${existing.code} (${existing.status}) is immutable. Use Clone as Draft to edit safely.`
        );
      }
      const nextActions = new Set(input.steps.map((s) => s.actionId));
      for (const origStep of existing.originalPlan.steps) {
        if (
          origStep.isHardConstraint &&
          (origStep.actionId.includes("Approval") ||
            origStep.actionId === "purchaseOrders.approveDraft" ||
            origStep.actionId === "reports.verify") &&
          !nextActions.has(origStep.actionId)
        ) {
          issues.push(
            `Cannot remove mandatory governance/verification step '${origStep.actionId}'.`
          );
        }
      }
    }
  }

  const candidateSteps: PlannedWorkflowStep[] = input.steps.map((st, idx) => {
    const def = getActionById(st.actionId);
    return {
      stepKey: st.stepKey,
      actionId: st.actionId,
      label: st.label,
      params: st.params,
      dependsOn: Array.from(new Set(st.dependsOn)),
      inputRefs: st.inputRefs,
      producesKeys: st.producesKeys,
      expectedEffects: def?.expectedEffects ?? "Registered capability",
      requiredPermissions: def?.requiredPermissions ?? [],
      riskLevel: def?.riskLevel ?? ActionRiskLevel.READ,
      approvalRequired: def?.approvalRequired ?? false,
      estimatedCostMs: def?.estimatedCostMs ?? 120,
      verificationRequired: def ? def.actionId !== "navigation.openWorkspace" : false,
      isHardConstraint:
        st.isMandatory ??
        Boolean(
          def &&
            (def.approvalRequired ||
              def.riskLevel === ActionRiskLevel.WRITE ||
              def.actionId === "reports.verify")
        ),
      orderIndex: idx,
    };
  });

  const plan: WorkflowGraphPlan = {
    title: (input.title || input.objective).slice(0, 120),
    organizationId: ctx.organizationId,
    intentId: null,
    steps: candidateSteps,
  };

  const graphCheck = validateWorkflowGraph(ctx, plan);
  issues.push(...graphCheck.issues);

  if (issues.length > 0) {
    return {
      valid: false,
      issues,
      originalPlan: plan,
      optimizedPlan: plan,
      optimization: null,
    };
  }

  const { optimizedPlan, optimization } = optimizeWorkflowPlan(plan);
  const optCheck = validateWorkflowGraph(ctx, optimizedPlan);
  if (!optCheck.valid) {
    return {
      valid: false,
      issues: optCheck.issues,
      originalPlan: plan,
      optimizedPlan,
      optimization: null,
    };
  }

  return {
    valid: true,
    issues: [] as string[],
    originalPlan: plan,
    optimizedPlan,
    optimization,
  };
}

export async function cloneWorkflowAsDraft(
  ctx: AuthContext,
  sourceWorkflowId: string
): Promise<PersistedWorkflowView> {
  const source = await getPersistedWorkflow(ctx, sourceWorkflowId);
  if (!source) {
    throw new AuthorizationError(
      "Source workflow not found in your organization.",
      404
    );
  }

  // Re-validate actions & RBAC for the cloning actor (never copy unauthorized steps or prior approvals!)
  const cleanSteps = source.optimizedPlan.steps.filter((st) => {
    const def = getActionById(st.actionId);
    return (
      def &&
      def.implemented &&
      def.executable &&
      def.riskLevel !== ActionRiskLevel.BLOCKED &&
      def.requiredPermissions.every((p) => hasPermission(ctx.role, p))
    );
  });

  const cleanStepKeys = new Set(cleanSteps.map((s) => s.stepKey));
  const sanitizedSteps: PlannedWorkflowStep[] = cleanSteps.map((st, idx) => ({
    ...st,
    dependsOn: st.dependsOn.filter((d) => cleanStepKeys.has(d)),
    inputRefs: st.inputRefs.filter((r) => cleanStepKeys.has(r.split(".")[0] ?? "")),
    orderIndex: idx,
  }));

  const cloneTitle = `Draft (from ${source.code}): ${source.title}`.slice(0, 120);
  const plan: WorkflowGraphPlan = {
    title: cloneTitle,
    organizationId: ctx.organizationId,
    intentId: null,
    steps: sanitizedSteps,
  };

  const { optimizedPlan, optimization } = optimizeWorkflowPlan(plan);
  const code = `WF-${Math.floor(1000 + Math.random() * 8999)}`;
  const nowIso = new Date().toISOString();
  const initialEvents = [
    {
      timestamp: nowIso,
      level: "info" as const,
      message: `Cloned clean editable draft from ${source.code} (${ctx.fullName}); stripped prior execution claims, approvals, and verification states.`,
    },
  ];

  if (isDatabaseConfigured() && prisma) {
    const created = await prisma.workflow.create({
      data: {
        organizationId: ctx.organizationId,
        intentId: null,
        code,
        title: cloneTitle,
        status: WorkflowStatus.PLANNED,
        originalSteps: plan.steps.length,
        optimizedSteps: optimizedPlan.steps.length,
        durationMs: 0,
        verified: false,
      },
    });

    const stepIdByKey = new Map<string, string>();
    for (const s of optimizedPlan.steps) {
      const row = await prisma.workflowStep.create({
        data: {
          workflowId: created.id,
          stepKey: s.stepKey,
          label: s.label,
          actionKey: s.actionId,
          inputJson: s.params as object,
          status: StepStatus.PENDING,
          orderIndex: s.orderIndex,
          durationMs: 0,
        },
      });
      stepIdByKey.set(s.stepKey, row.id);
    }

    for (const s of optimizedPlan.steps) {
      const targetId = stepIdByKey.get(s.stepKey);
      if (!targetId) continue;
      for (const depKey of s.dependsOn) {
        const sourceId = stepIdByKey.get(depKey);
        if (sourceId) {
          await prisma.stepDependency.create({
            data: {
              workflowId: created.id,
              sourceStepId: sourceId,
              targetStepId: targetId,
            },
          });
        }
      }
    }

    await prisma.workflowCheckpoint.create({
      data: {
        organizationId: ctx.organizationId,
        workflowId: created.id,
        stepKey: "__PLAN__",
        idempotencyKey: `${created.id}:__PLAN__`,
        stateJson: {
          originalPlan: plan,
          optimizedPlan,
          optimization,
          events: initialEvents,
          navigationDirective: null,
          draftMeta: {
            draftVersion: 1,
            draftObjective: source.title,
            clonedFromWorkflowCode: source.code,
            ownerUserId: ctx.userId,
            nodePositions: {},
          },
        } as unknown as object,
      },
    });

    await writeStructuredAudit(ctx, {
      actionKey: "workflow.draft.clone",
      workflowId: created.id,
      targetResource: created.code,
      outcome: AuditOutcome.VERIFIED,
      details: `Cloned ${source.code} into new clean PLANNED draft ${created.code}.`,
      metadata: { sourceWorkflowId: source.id, sourceCode: source.code },
    });

    return (await getPersistedWorkflow(ctx, created.id))!;
  }

  // Local fallback memory store
  const mem = getMemoryStore() as unknown as {
    workflows?: PersistedWorkflowView[];
  };
  if (!mem.workflows) mem.workflows = [];
  const view: PersistedWorkflowView = {
    id: `wf_${Date.now()}`,
    code,
    title: cloneTitle,
    organizationId: ctx.organizationId,
    intentId: null,
    status: WorkflowStatus.PLANNED,
    originalStepsCount: plan.steps.length,
    optimizedStepsCount: optimizedPlan.steps.length,
    durationMs: 0,
    verified: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    originalPlan: plan,
    optimizedPlan,
    optimization,
    steps: optimizedPlan.steps.map((s, idx) => ({
      id: `wfs_${Date.now()}_${idx}`,
      stepKey: s.stepKey,
      label: s.label,
      actionKey: s.actionId,
      status: StepStatus.PENDING,
      durationMs: 0,
      errorText: null,
      orderIndex: s.orderIndex,
      inputJson: s.params,
      outputJson: null,
      dependsOn: s.dependsOn,
      riskLevel: s.riskLevel,
      requiredPermissions: s.requiredPermissions,
      estimatedCostMs: s.estimatedCostMs,
    })),
    verifications: [],
    events: initialEvents,
    navigationDirective: null,
  };
  mem.workflows.unshift(view);
  return view;
}

export async function createOrUpdateVisualDraft(
  ctx: AuthContext,
  rawInput: unknown
): Promise<{
  workflow: PersistedWorkflowView;
  draftVersion: number;
  validation: Awaited<ReturnType<typeof validateVisualDraftGraph>>;
}> {
  const input = DraftGraphPayloadSchema.parse(rawInput);
  const nodePositions: Record<string, { x: number; y: number }> = {};
  for (const s of input.steps) {
    if (s.position) nodePositions[s.stepKey] = s.position;
  }

  const nowIso = new Date().toISOString();
  const title = (input.title || input.objective).slice(0, 120);

  if (isDatabaseConfigured() && prisma) {
    if (input.workflowId) {
      const existing = await prisma.workflow.findFirst({
        where: { id: input.workflowId, organizationId: ctx.organizationId },
        include: {
          checkpoints: { where: { stepKey: "__PLAN__" }, take: 1 },
        },
      });
      if (!existing) {
        throw new AuthorizationError("Workflow draft not found in your organization.", 404);
      }
      if (
        IMMUTABLE_HISTORICAL_CODES.has(existing.code) ||
        existing.status !== WorkflowStatus.PLANNED
      ) {
        throw new AuthorizationError(
          `Workflow ${existing.code} (${existing.status}) is immutable. Clone it as a new draft first.`,
          409
        );
      }

      const planSnap = (existing.checkpoints[0]?.stateJson ?? {}) as Record<
        string,
        unknown
      >;
      const prevMeta = (planSnap.draftMeta ?? {}) as { draftVersion?: number };
      const currentVersion = prevMeta.draftVersion ?? 1;
      if (
        typeof input.expectedVersion === "number" &&
        input.expectedVersion !== currentVersion
      ) {
        throw new AuthorizationError(
          `Concurrent draft edit conflict: expected v${input.expectedVersion}, found v${currentVersion}. Reload workflow.`,
          409
        );
      }

      const validation = await validateVisualDraftGraph(ctx, input);
      if (!validation.valid || !validation.optimization) {
        throw new Error(`Visual draft validation failed: ${validation.issues.join(" | ")}`);
      }

      const nextVersion = currentVersion + 1;

      await prisma.$transaction(async (tx) => {
        await tx.stepDependency.deleteMany({ where: { workflowId: existing.id } });
        await tx.workflowStep.deleteMany({ where: { workflowId: existing.id } });

        await tx.workflow.update({
          where: { id: existing.id },
          data: {
            title,
            originalSteps: validation.originalPlan.steps.length,
            optimizedSteps: validation.optimizedPlan.steps.length,
          },
        });

        const stepIdByKey = new Map<string, string>();
        for (const s of validation.optimizedPlan.steps) {
          const row = await tx.workflowStep.create({
            data: {
              workflowId: existing.id,
              stepKey: s.stepKey,
              label: s.label,
              actionKey: s.actionId,
              inputJson: s.params as object,
              status: StepStatus.PENDING,
              orderIndex: s.orderIndex,
              durationMs: 0,
            },
          });
          stepIdByKey.set(s.stepKey, row.id);
        }

        for (const s of validation.optimizedPlan.steps) {
          const targetId = stepIdByKey.get(s.stepKey);
          if (!targetId) continue;
          for (const depKey of s.dependsOn) {
            const sourceId = stepIdByKey.get(depKey);
            if (sourceId) {
              await tx.stepDependency.create({
                data: {
                  workflowId: existing.id,
                  sourceStepId: sourceId,
                  targetStepId: targetId,
                },
              });
            }
          }
        }

        const events = [
          ...(Array.isArray(planSnap.events) ? planSnap.events : []),
          {
            timestamp: nowIso,
            level: "info",
            message: `Saved visual draft v${nextVersion} (${validation.optimizedPlan.steps.length} steps validated).`,
          },
        ];

        await tx.workflowCheckpoint.upsert({
          where: {
            organizationId_idempotencyKey: {
              organizationId: ctx.organizationId,
              idempotencyKey: `${existing.id}:__PLAN__`,
            },
          },
          update: {
            stateJson: {
              originalPlan: validation.originalPlan,
              optimizedPlan: validation.optimizedPlan,
              optimization: validation.optimization,
              events,
              navigationDirective: null,
              draftMeta: {
                draftVersion: nextVersion,
                draftObjective: input.objective,
                ownerUserId: ctx.userId,
                nodePositions,
              },
            } as unknown as object,
          },
          create: {
            organizationId: ctx.organizationId,
            workflowId: existing.id,
            stepKey: "__PLAN__",
            idempotencyKey: `${existing.id}:__PLAN__`,
            stateJson: {
              originalPlan: validation.originalPlan,
              optimizedPlan: validation.optimizedPlan,
              optimization: validation.optimization,
              events,
              navigationDirective: null,
              draftMeta: {
                draftVersion: nextVersion,
                draftObjective: input.objective,
                ownerUserId: ctx.userId,
                nodePositions,
              },
            } as unknown as object,
          },
        });
      });

      await writeStructuredAudit(ctx, {
        actionKey: "workflow.draft.saved",
        workflowId: existing.id,
        targetResource: existing.code,
        outcome: AuditOutcome.VERIFIED,
        details: `Updated visual draft ${existing.code} to v${nextVersion}.`,
        metadata: { draftVersion: nextVersion, stepsCount: validation.optimizedPlan.steps.length },
      });

      return {
        workflow: (await getPersistedWorkflow(ctx, existing.id))!,
        draftVersion: nextVersion,
        validation,
      };
    }

    // Create brand new PLANNED visual draft
    const validation = await validateVisualDraftGraph(ctx, input);
    if (!validation.valid || !validation.optimization) {
      throw new Error(`Visual draft validation failed: ${validation.issues.join(" | ")}`);
    }

    const code = `WF-${Math.floor(1000 + Math.random() * 8999)}`;
    const created = await prisma.workflow.create({
      data: {
        organizationId: ctx.organizationId,
        intentId: null,
        code,
        title,
        status: WorkflowStatus.PLANNED,
        originalSteps: validation.originalPlan.steps.length,
        optimizedSteps: validation.optimizedPlan.steps.length,
        durationMs: 0,
        verified: false,
      },
    });

    const stepIdByKey = new Map<string, string>();
    for (const s of validation.optimizedPlan.steps) {
      const row = await prisma.workflowStep.create({
        data: {
          workflowId: created.id,
          stepKey: s.stepKey,
          label: s.label,
          actionKey: s.actionId,
          inputJson: s.params as object,
          status: StepStatus.PENDING,
          orderIndex: s.orderIndex,
          durationMs: 0,
        },
      });
      stepIdByKey.set(s.stepKey, row.id);
    }
    for (const s of validation.optimizedPlan.steps) {
      const targetId = stepIdByKey.get(s.stepKey);
      if (!targetId) continue;
      for (const depKey of s.dependsOn) {
        const sourceId = stepIdByKey.get(depKey);
        if (sourceId) {
          await prisma.stepDependency.create({
            data: {
              workflowId: created.id,
              sourceStepId: sourceId,
              targetStepId: targetId,
            },
          });
        }
      }
    }

    const events = [
      {
        timestamp: nowIso,
        level: "info" as const,
        message: `Created visual draft ${code} v1 (${validation.optimizedPlan.steps.length} steps).`,
      },
    ];

    await prisma.workflowCheckpoint.create({
      data: {
        organizationId: ctx.organizationId,
        workflowId: created.id,
        stepKey: "__PLAN__",
        idempotencyKey: `${created.id}:__PLAN__`,
        stateJson: {
          originalPlan: validation.originalPlan,
          optimizedPlan: validation.optimizedPlan,
          optimization: validation.optimization,
          events,
          navigationDirective: null,
          draftMeta: {
            draftVersion: 1,
            draftObjective: input.objective,
            ownerUserId: ctx.userId,
            nodePositions,
          },
        } as unknown as object,
      },
    });

    await writeStructuredAudit(ctx, {
      actionKey: "workflow.draft.created",
      workflowId: created.id,
      targetResource: created.code,
      outcome: AuditOutcome.VERIFIED,
      details: `Created visual draft ${created.code} from Visual Workflow Builder.`,
      metadata: { objective: input.objective, stepsCount: validation.optimizedPlan.steps.length },
    });

    return {
      workflow: (await getPersistedWorkflow(ctx, created.id))!,
      draftVersion: 1,
      validation,
    };
  }

  throw new Error("PostgreSQL database required for draft persistence.");
}

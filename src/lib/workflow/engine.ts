import {
  ApprovalStatus,
  AuditOutcome,
  StepStatus,
  VerificationStatus,
  WorkflowStatus,
} from "@prisma/client";
import { hasPermission, type AuthContext } from "@/lib/auth/rbac";
import { getActionById } from "@/lib/actions/registry";
import {
  computeParameterHash,
  createApprovalRequest,
  expireOverdueApprovals,
  invalidateApprovalsForChangedParams,
} from "@/lib/services/approvals.service";
import { redactSensitiveValue, writeStructuredAudit } from "@/lib/services/audit.service";
import { getIntegrationStudioCatalog } from "@/lib/services/integrations.service";
import {
  inferPerfTaskKey,
  recordIntentWorkflowTelemetry,
} from "@/lib/services/performance.service";
import {
  classifyFailure,
  executeAuthorizedFallback,
  getSimulationConfig,
  hasAuthorizedFallback,
  isSimulationAllowed,
  READ_ONLY_SIMULATABLE_ACTIONS,
  reconcileUncertainWrite,
  sleepWithJitter,
  type RecoveryEventRecord,
  type SimulatableActionKey,
} from "@/lib/workflow/recovery";
import type {
  OptimizationResult,
  PersistedWorkflowView,
  RecoveryTraceEntry,
  WorkflowExecutionEvent,
  WorkflowGraphPlan,
} from "@/lib/workflow/types";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";

interface PlanCheckpointPayload {
  originalPlan: WorkflowGraphPlan;
  optimizedPlan: WorkflowGraphPlan;
  optimization: OptimizationResult;
  events: WorkflowExecutionEvent[];
  recoveryHistory?: RecoveryTraceEntry[];
  checkpointReusedSteps?: string[];
  navigationDirective: PersistedWorkflowView["navigationDirective"];
}

function getNestedValue(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in cur) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function resolveStepInputs(
  rawParams: Record<string, unknown>,
  outputsByStepKey: Map<string, Record<string, unknown>>
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(rawParams)) {
    if (typeof val === "string") {
      const exactMatch = val.match(/^\{\{([^}]+)\}\}$/);
      if (exactMatch) {
        const refPath = exactMatch[1].trim();
        const [srcStep, ...rest] = refPath.split(".");
        const stepOut = outputsByStepKey.get(srcStep);
        const extracted = getNestedValue(stepOut, rest.join("."));
        if (extracted === undefined) {
          throw new Error(
            `Unresolved runtime reference '{{${refPath}}}' (upstream step output missing).`
          );
        }
        resolved[key] = extracted;
        continue;
      }

      resolved[key] = val.replace(/\{\{([^}]+)\}\}/g, (_m, ref) => {
        const [srcStep, ...rest] = String(ref).trim().split(".");
        const stepOut = outputsByStepKey.get(srcStep);
        const extracted = getNestedValue(stepOut, rest.join("."));
        return extracted !== undefined ? String(extracted) : "";
      });
    } else {
      resolved[key] = val;
    }
  }
  return resolved;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Step '${label}' timed out after ${ms}ms.`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function listPersistedWorkflows(
  authCtx: AuthContext,
  limit = 20
): Promise<{
  workflows: Array<{
    id: string;
    code: string;
    title: string;
    status: WorkflowStatus;
    originalSteps: number;
    optimizedSteps: number;
    durationMs: number;
    verified: boolean;
    createdAt: string;
  }>;
  dataSource: "database" | "local-seeded-fallback";
}> {
  if (isDatabaseConfigured() && prisma) {
    const rows = await prisma.workflow.findMany({
      where: { organizationId: authCtx.organizationId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return {
      dataSource: "database",
      workflows: rows.map((w) => ({
        id: w.id,
        code: w.code,
        title: w.title,
        status: w.status,
        originalSteps: w.originalSteps,
        optimizedSteps: w.optimizedSteps,
        durationMs: w.durationMs,
        verified: w.verified,
        createdAt: w.createdAt.toISOString(),
      })),
    };
  }

  const mem = getMemoryStore() as unknown as {
    workflows?: PersistedWorkflowView[];
  };
  return {
    dataSource: "local-seeded-fallback",
    workflows: (mem.workflows ?? [])
      .filter((w) => w.organizationId === authCtx.organizationId)
      .slice(0, limit)
      .map((w) => ({
        id: w.id,
        code: w.code,
        title: w.title,
        status: w.status,
        originalSteps: w.originalStepsCount,
        optimizedSteps: w.optimizedStepsCount,
        durationMs: w.durationMs,
        verified: w.verified,
        createdAt: w.createdAt,
      })),
  };
}

export async function getPersistedWorkflow(
  authCtx: AuthContext,
  workflowId: string
): Promise<PersistedWorkflowView | null> {
  if (isDatabaseConfigured() && prisma) {
    const wf = await prisma.workflow.findFirst({
      where: { id: workflowId, organizationId: authCtx.organizationId },
      include: {
        steps: { orderBy: { orderIndex: "asc" } },
        dependencies: true,
        approvals: { orderBy: { createdAt: "desc" } },
        verifications: { orderBy: { createdAt: "asc" } },
        checkpoints: { where: { stepKey: "__PLAN__" }, take: 1 },
      },
    });
    if (!wf) return null;

    const planSnapshot = (wf.checkpoints[0]?.stateJson ?? null) as
      | PlanCheckpointPayload
      | null;
    const stepKeyById = new Map(wf.steps.map((s) => [s.id, s.stepKey]));

    const stepViews = wf.steps.map((s) => {
      const def = getActionById(s.actionKey);
      const deps = wf.dependencies
        .filter((d) => d.targetStepId === s.id)
        .map((d) => stepKeyById.get(d.sourceStepId))
        .filter((k): k is string => Boolean(k));

      return {
        id: s.id,
        stepKey: s.stepKey,
        label: s.label,
        actionKey: s.actionKey,
        status: s.status,
        durationMs: s.durationMs,
        errorText: s.errorText,
        orderIndex: s.orderIndex,
        inputJson: (s.inputJson as Record<string, unknown>) ?? null,
        outputJson: (s.outputJson as Record<string, unknown>) ?? null,
        dependsOn: deps,
        riskLevel: def?.riskLevel ?? "READ",
        requiredPermissions: def?.requiredPermissions ?? [],
        estimatedCostMs: def?.estimatedCostMs ?? 100,
      };
    });

    const completedOperations = stepViews
      .filter((s) => s.status === StepStatus.COMPLETED)
      .map((s) => ({ stepKey: s.stepKey, actionKey: s.actionKey, label: s.label }));
    const completedKeySet = new Set(completedOperations.map((c) => c.stepKey));
    const remainingOperations = stepViews
      .filter((s) => s.status !== StepStatus.COMPLETED)
      .map((s) => ({
        stepKey: s.stepKey,
        actionKey: s.actionKey,
        label: s.label,
        status: s.status,
      }));

    const brokenStep =
      stepViews.find(
        (s) =>
          s.status === StepStatus.FAILED ||
          s.status === StepStatus.BLOCKED ||
          (s.status === StepStatus.RUNNING && wf.status !== WorkflowStatus.RUNNING)
      ) ??
      (remainingOperations.length > 0 && wf.status !== WorkflowStatus.COMPLETED
        ? stepViews.find((s) => s.status === StepStatus.PENDING)
        : undefined);

    const rejectedApproval = wf.approvals.find(
      (a) =>
        a.status === ApprovalStatus.REJECTED ||
        a.status === ApprovalStatus.CANCELLED
    );
    const pendingApproval = wf.approvals.find(
      (a) => a.status === ApprovalStatus.PENDING
    );

    let unfinishedReason = "";
    if (brokenStep) {
      if (brokenStep.errorText) {
        unfinishedReason = brokenStep.errorText;
      } else if (brokenStep.status === StepStatus.RUNNING) {
        unfinishedReason = `Step '${brokenStep.stepKey}' (${brokenStep.actionKey}) remained stuck in RUNNING state without a completed checkpoint or output.`;
      } else if (rejectedApproval) {
        unfinishedReason = `Approval '${rejectedApproval.id}' was ${rejectedApproval.status}.`;
      } else if (pendingApproval) {
        unfinishedReason = `Waiting for authorized Manager approval on '${pendingApproval.actionKey}'.`;
      } else {
        const missingDeps = brokenStep.dependsOn.filter(
          (d) => !completedKeySet.has(d)
        );
        unfinishedReason =
          missingDeps.length > 0
            ? `Blocked waiting on unfinished upstream step(s): ${missingDeps.join(", ")}.`
            : `Step '${brokenStep.stepKey}' (${brokenStep.actionKey}) has status ${brokenStep.status}.`;
      }
    }

    const nextActionDef = brokenStep ? getActionById(brokenStep.actionKey) : undefined;
    const userLacksNextPerms = nextActionDef
      ? !nextActionDef.requiredPermissions.every((p) =>
          hasPermission(authCtx.role, p)
        )
      : false;

    const isHistorical =
      wf.code === "WF-2059" || wf.code === "WF-1435";
    const hasStaleRunningStep = stepViews.some(
      (s) => s.status === StepStatus.RUNNING && wf.status !== WorkflowStatus.RUNNING
    );
    const hasRecoverableStaleFailed =
      !isHistorical &&
      wf.status === WorkflowStatus.FAILED &&
      hasStaleRunningStep &&
      !rejectedApproval;
    const isTerminal =
      wf.status === WorkflowStatus.COMPLETED ||
      wf.status === WorkflowStatus.CANCELLED ||
      (wf.status === WorkflowStatus.FAILED && !hasRecoverableStaleFailed) ||
      wf.status === WorkflowStatus.BLOCKED;
    const canResume =
      !isTerminal &&
      !rejectedApproval &&
      !hasStaleRunningStep &&
      !userLacksNextPerms &&
      remainingOperations.length > 0 &&
      !(wf.status === WorkflowStatus.AWAITING_APPROVAL && Boolean(pendingApproval));

    const requiredIntervention = isTerminal
      ? wf.status === WorkflowStatus.COMPLETED
        ? null
        : "Terminal workflow state — start a new corrective objective if needed."
      : wf.status === WorkflowStatus.AWAITING_APPROVAL || Boolean(pendingApproval)
      ? "Awaiting authorized approval — continuation available after decision in /approvals."
      : hasStaleRunningStep
      ? isHistorical
        ? `Historical run halted in '${brokenStep?.stepKey}' (${brokenStep?.actionKey}); preserved intact. Submit a new objective in Intent Center.`
        : `Stalled RUNNING claim detected in '${brokenStep?.stepKey}' (${brokenStep?.actionKey}); safe reconciliation available on Resume.`
      : rejectedApproval
      ? `Approval ${rejectedApproval.status} — draft rejected; gated action blocked.`
      : userLacksNextPerms
      ? `Role '${authCtx.roleLabel}' lacks permission for remaining step '${brokenStep?.actionKey}'.`
      : null;

    const effectiveCanResume =
      canResume ||
      (hasStaleRunningStep &&
        !isHistorical &&
        !isTerminal &&
        !rejectedApproval &&
        !userLacksNextPerms);

    const fallbackPlan: WorkflowGraphPlan = {
      title: wf.title,
      organizationId: wf.organizationId,
      intentId: wf.intentId,
      steps: stepViews.map((sv) => ({
        stepKey: sv.stepKey,
        actionId: sv.actionKey,
        label: sv.label,
        params: sv.inputJson ?? {},
        dependsOn: sv.dependsOn,
        inputRefs: [],
        producesKeys: [],
        expectedEffects: "",
        requiredPermissions: sv.requiredPermissions,
        riskLevel: (getActionById(sv.actionKey)?.riskLevel ?? "READ"),
        approvalRequired: getActionById(sv.actionKey)?.approvalRequired ?? false,
        estimatedCostMs: sv.estimatedCostMs,
        verificationRequired: true,
        orderIndex: sv.orderIndex,
      })),
    };

    return {
      id: wf.id,
      code: wf.code,
      title: wf.title,
      organizationId: wf.organizationId,
      intentId: wf.intentId,
      status: wf.status,
      originalStepsCount: wf.originalSteps,
      optimizedStepsCount: wf.optimizedSteps,
      durationMs: wf.durationMs,
      verified: wf.verified,
      createdAt: wf.createdAt.toISOString(),
      updatedAt: wf.updatedAt.toISOString(),
      originalPlan: planSnapshot?.originalPlan ?? fallbackPlan,
      optimizedPlan: planSnapshot?.optimizedPlan ?? fallbackPlan,
      optimization: planSnapshot?.optimization ?? {
        algorithm: "dependency-heuristic",
        originalCost: 0,
        optimizedCost: 0,
        costSavingsPct: 0,
        estimatedOriginalMs: 0,
        estimatedOptimizedMs: 0,
        removedSteps: [],
        decisions: [],
        parallelGroups: [stepViews.map((s) => s.stepKey)],
      },
      steps: stepViews,
      verifications: wf.verifications.map((v) => ({
        id: v.id,
        stepKey: v.stepKey,
        assertionName: v.assertionName,
        status: v.status,
        expectedJson: (v.expectedJson as Record<string, unknown>) ?? null,
        observedJson: (v.observedJson as Record<string, unknown>) ?? null,
        message: v.message,
        createdAt: v.createdAt.toISOString(),
      })),
      events: planSnapshot?.events ?? [],
      recoveryHistory: planSnapshot?.recoveryHistory ?? [],
      checkpointReusedSteps: planSnapshot?.checkpointReusedSteps ?? [],
      navigationDirective: planSnapshot?.navigationDirective ?? null,
      diagnostics: {
        completedOperations,
        remainingOperations,
        unfinishedOrFailedStep: brokenStep
          ? {
              stepKey: brokenStep.stepKey,
              actionKey: brokenStep.actionKey,
              label: brokenStep.label,
              status: brokenStep.status,
              reason: unfinishedReason,
            }
          : null,
        pausedForApproval: wf.status === WorkflowStatus.AWAITING_APPROVAL,
        canResume: effectiveCanResume,
        requiredIntervention,
      },
    };
  }

  const mem = getMemoryStore() as unknown as {
    workflows?: PersistedWorkflowView[];
  };
  return (
    (mem.workflows ?? []).find(
      (w) => w.id === workflowId && w.organizationId === authCtx.organizationId
    ) ?? null
  );
}

async function appendWorkflowEvents(
  organizationId: string,
  workflowId: string,
  newEvents: WorkflowExecutionEvent[],
  navigationDirective?: PersistedWorkflowView["navigationDirective"],
  recoveryHistory?: RecoveryTraceEntry[],
  checkpointReusedSteps?: string[]
) {
  if (isDatabaseConfigured() && prisma) {
    const cp = await prisma.workflowCheckpoint.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId,
          idempotencyKey: `${workflowId}:__PLAN__`,
        },
      },
    });
    if (cp) {
      const payload = cp.stateJson as unknown as PlanCheckpointPayload;
      await prisma.workflowCheckpoint.update({
        where: { id: cp.id },
        data: {
          stateJson: {
            ...payload,
            events: [...(payload.events ?? []), ...newEvents].slice(-60),
            recoveryHistory: [
              ...(payload.recoveryHistory ?? []),
              ...(recoveryHistory ?? []),
            ].slice(-30),
            checkpointReusedSteps: Array.from(
              new Set([
                ...(payload.checkpointReusedSteps ?? []),
                ...(checkpointReusedSteps ?? []),
              ])
            ),
            navigationDirective:
              navigationDirective !== undefined
                ? navigationDirective
                : payload.navigationDirective,
          } as unknown as object,
        },
      });
    }
    return;
  }

  const mem = getMemoryStore() as unknown as {
    workflows?: PersistedWorkflowView[];
  };
  const wf = (mem.workflows ?? []).find(
    (w) => w.id === workflowId && w.organizationId === organizationId
  );
  if (wf) {
    wf.events.push(...newEvents);
    wf.recoveryHistory = [
      ...(wf.recoveryHistory ?? []),
      ...(recoveryHistory ?? []),
    ].slice(-30);
    wf.checkpointReusedSteps = Array.from(
      new Set([
        ...(wf.checkpointReusedSteps ?? []),
        ...(checkpointReusedSteps ?? []),
      ])
    );
    if (navigationDirective !== undefined) {
      wf.navigationDirective = navigationDirective;
    }
  }
}

export async function executeWorkflow(
  authCtx: AuthContext,
  workflowId: string,
  options?: {
    stepTimeoutMs?: number;
    simulateFailureActionKey?: string;
    staleClaimAgeMs?: number;
  }
): Promise<PersistedWorkflowView> {
  const wf = await getPersistedWorkflow(authCtx, workflowId);
  if (!wf) {
    throw new Error("Workflow not found in organization.");
  }

  // Never alter or run historical WF-2059 / WF-1435 or terminal states
  const isHistoricalPreserved =
    wf.code === "WF-2059" || wf.code === "WF-1435";
  const hasRecoverableRunningStep =
    !isHistoricalPreserved &&
    wf.status === WorkflowStatus.FAILED &&
    wf.steps.some((s) => s.status === StepStatus.RUNNING);

  if (
    wf.status === WorkflowStatus.COMPLETED ||
    wf.status === WorkflowStatus.CANCELLED ||
    (wf.status === WorkflowStatus.FAILED && !hasRecoverableRunningStep) ||
    wf.status === WorkflowStatus.BLOCKED ||
    (wf.diagnostics?.canResume === false &&
      !hasRecoverableRunningStep &&
      wf.status === WorkflowStatus.PARTIALLY_COMPLETED) ||
    isHistoricalPreserved
  ) {
    return wf;
  }

  const stepTimeoutMs = options?.stepTimeoutMs ?? 25000;
  const staleClaimAgeMs = options?.staleClaimAgeMs ?? 30000;
  const maxRecoveryAttempts = 3;
  const runStartedAt = Date.now();
  let verificationDurationMs = 0;
  let recoveryDurationMs = 0;
  let recoveryAttemptsCount = 0;
  let blockedUnauthorizedCount = 0;
  let fallbackUsed = false;

  const events: WorkflowExecutionEvent[] = [
    {
      timestamp: new Date().toISOString(),
      level: "info",
      message: `Started/resumed deterministic execution as ${authCtx.fullName} (${authCtx.roleLabel}).`,
    },
  ];
  const recoveryEvents: RecoveryEventRecord[] = [];
  const checkpointReusedSteps: string[] = [];

  // Load capability enable/disable config + controlled dev/demo failure simulation config
  const [catalog, simConfig] = await Promise.all([
    getIntegrationStudioCatalog(authCtx).catch(() => null),
    getSimulationConfig(authCtx.organizationId).catch(() => null),
  ]);
  const disabledActionSet = new Set(
    (catalog?.actions ?? [])
      .filter((a) => !a.enabled)
      .map((a) => a.actionId)
  );
  const simulatedTargetAction: SimulatableActionKey | null =
    isSimulationAllowed()
      ? (options?.simulateFailureActionKey as SimulatableActionKey | undefined) ??
        (simConfig?.enabled ? simConfig.targetActionKey : null)
      : null;

  if (isDatabaseConfigured() && prisma) {
    await prisma.workflow.update({
      where: { id: wf.id },
      data: { status: WorkflowStatus.RUNNING },
    });
  } else {
    wf.status = WorkflowStatus.RUNNING;
  }

  // Hydrate already-completed outputs for browser refresh / continuation
  const outputsByStepKey = new Map<string, Record<string, unknown>>();
  for (const s of wf.steps) {
    if (s.status === StepStatus.COMPLETED && s.outputJson) {
      outputsByStepKey.set(s.stepKey, s.outputJson);
    }
  }

  let pausedForApproval = false;
  let cancelledMidRun = false;
  let failedOrBlocked = false;
  let navigationDirective: PersistedWorkflowView["navigationDirective"] =
    wf.navigationDirective;

  const groups =
    wf.optimization.parallelGroups.length > 0
      ? wf.optimization.parallelGroups
      : [wf.steps.map((s) => s.stepKey)];

  for (const group of groups) {
    // Check cancellation at safe boundary before launching group
    if (isDatabaseConfigured() && prisma) {
      const current = await prisma.workflow.findUnique({
        where: { id: wf.id },
        select: { status: true },
      });
      if (current?.status === WorkflowStatus.CANCELLED) {
        cancelledMidRun = true;
        break;
      }
    } else if ((wf.status as WorkflowStatus) === WorkflowStatus.CANCELLED) {
      cancelledMidRun = true;
      break;
    }

    await Promise.all(
      group.map(async (stepKey) => {
        const step = wf.steps.find((s) => s.stepKey === stepKey);
        if (!step) return;

        // Skip already completed steps (supports continuation without duplicate writes!)
        if (step.status === StepStatus.COMPLETED) {
          checkpointReusedSteps.push(stepKey);
          events.push({
            timestamp: new Date().toISOString(),
            level: "info",
            stepKey,
            message: `Skipped already-completed step '${step.label}' (checkpoint reused).`,
          });
          return;
        }

        // Verify all dependencies completed
        const depsSatisfied = step.dependsOn.every((depKey) =>
          outputsByStepKey.has(depKey)
        );
        if (!depsSatisfied) {
          failedOrBlocked = true;
          const unmet = step.dependsOn.filter((d) => !outputsByStepKey.has(d));
          events.push({
            timestamp: new Date().toISOString(),
            level: "error",
            stepKey,
            message: `Halted '${step.label}' (${step.actionKey}): unmet upstream step output [${unmet.join(", ")}].`,
          });
          return;
        }

        const def = getActionById(step.actionKey);
        if (!def || !def.implemented || !def.executable || disabledActionSet.has(step.actionKey)) {
          failedOrBlocked = true;
          const msg = disabledActionSet.has(step.actionKey)
            ? `Action '${step.actionKey}' is disabled by Integration Studio policy.`
            : `Action '${step.actionKey}' is unavailable or blocked.`;
          await markStepStatus(authCtx, wf.id, step.id, stepKey, StepStatus.BLOCKED, 0, null, msg);
          events.push({
            timestamp: new Date().toISOString(),
            level: "error",
            stepKey,
            message: msg,
          });
          return;
        }

        // Atomic step claim + safe stale RUNNING reconciliation (never steal active claims!)
        if (isDatabaseConfigured() && prisma) {
          let claimed = await prisma.workflowStep.updateMany({
            where: { id: step.id, status: StepStatus.PENDING },
            data: { status: StepStatus.RUNNING },
          });
          if (claimed.count === 0) {
            const refreshed = await prisma.workflowStep.findUnique({
              where: { id: step.id },
            });
            if (refreshed?.status === StepStatus.COMPLETED && refreshed.outputJson) {
              outputsByStepKey.set(
                stepKey,
                refreshed.outputJson as Record<string, unknown>
              );
              checkpointReusedSteps.push(stepKey);
              return;
            }

            const ageMs = refreshed
              ? Date.now() - refreshed.updatedAt.getTime()
              : 0;
            if (
              refreshed?.status === StepStatus.RUNNING &&
              ageMs >= staleClaimAgeMs &&
              recoveryAttemptsCount < maxRecoveryAttempts
            ) {
              recoveryAttemptsCount += 1;
              const recStart = Date.now();
              // Reconcile uncertain write BEFORE retrying!
              const reconciled = await reconcileUncertainWrite(
                authCtx,
                wf.id,
                stepKey,
                step.actionKey
              );
              if (reconciled.reconciled && reconciled.output) {
                const resolvedForRec = resolveStepInputs(
                  step.inputJson ?? {},
                  outputsByStepKey
                );
                const verRes = await def.verify(
                  authCtx,
                  resolvedForRec,
                  reconciled.output
                );
                if (verRes.verified) {
                  outputsByStepKey.set(stepKey, reconciled.output);
                  await markStepStatus(
                    authCtx,
                    wf.id,
                    step.id,
                    stepKey,
                    StepStatus.COMPLETED,
                    Date.now() - recStart,
                    reconciled.output,
                    null
                  );
                  await prisma.workflowCheckpoint.upsert({
                    where: {
                      organizationId_idempotencyKey: {
                        organizationId: authCtx.organizationId,
                        idempotencyKey: `${wf.id}:${stepKey}`,
                      },
                    },
                    update: { stateJson: reconciled.output as object },
                    create: {
                      organizationId: authCtx.organizationId,
                      workflowId: wf.id,
                      stepKey,
                      idempotencyKey: `${wf.id}:${stepKey}`,
                      stateJson: reconciled.output as object,
                    },
                  });
                  recoveryDurationMs += Date.now() - recStart;
                  recoveryEvents.push({
                    id: `rec_${Date.now()}_${stepKey}`,
                    timestamp: new Date().toISOString(),
                    stepKey,
                    actionKey: step.actionKey,
                    classification: "RECOVERABLE",
                    strategy: "WRITE_RECONCILIATION",
                    attempt: recoveryAttemptsCount,
                    simulatedFault: false,
                    recovered: true,
                    message: reconciled.message,
                  });
                  await writeStructuredAudit(authCtx, {
                    actionKey: "workflow.recovery.reconcile",
                    workflowId: wf.id,
                    targetResource: stepKey,
                    outcome: AuditOutcome.RECOVERED,
                    details: reconciled.message,
                    metadata: { strategy: "WRITE_RECONCILIATION", stepKey },
                  });
                  events.push({
                    timestamp: new Date().toISOString(),
                    level: "success",
                    stepKey,
                    message: `Reconciled interrupted step '${step.label}' — ${reconciled.message}`,
                  });
                  return;
                }
              }

              // Safely release expired stale RUNNING claim without stealing active claims
              const released = await prisma.workflowStep.updateMany({
                where: {
                  id: step.id,
                  status: StepStatus.RUNNING,
                  updatedAt: refreshed.updatedAt,
                },
                data: { status: StepStatus.PENDING },
              });
              if (released.count > 0) {
                claimed = await prisma.workflowStep.updateMany({
                  where: { id: step.id, status: StepStatus.PENDING },
                  data: { status: StepStatus.RUNNING },
                });
                recoveryDurationMs += Date.now() - recStart;
                recoveryEvents.push({
                  id: `rec_${Date.now()}_${stepKey}`,
                  timestamp: new Date().toISOString(),
                  stepKey,
                  actionKey: step.actionKey,
                  classification: "RETRYABLE",
                  strategy: "STALE_CLAIM_RECOVERY",
                  attempt: recoveryAttemptsCount,
                  simulatedFault: false,
                  recovered: claimed.count > 0,
                  message: `Recovered stale RUNNING lock (age ${ageMs}ms >= ${staleClaimAgeMs}ms) on '${step.actionKey}'.`,
                });
              }
            }

            if (claimed.count === 0) {
              failedOrBlocked = true;
              events.push({
                timestamp: new Date().toISOString(),
                level: "error",
                stepKey,
                message: `Could not claim '${step.label}' (${step.actionKey}): current status ${refreshed?.status ?? "UNKNOWN"}${refreshed?.errorText ? ` — ${refreshed.errorText}` : " (active claim or interrupted state)"}.`,
              });
              return;
            }
          }
        } else {
          if (step.status !== StepStatus.PENDING) {
            failedOrBlocked = true;
            return;
          }
          step.status = StepStatus.RUNNING;
        }

        // Revalidate RBAC permissions server-side
        const missingPerms = def.requiredPermissions.filter(
          (p) => !hasPermission(authCtx.role, p)
        );
        if (missingPerms.length > 0) {
          failedOrBlocked = true;
          blockedUnauthorizedCount += 1;
          const msg = `Forbidden: Role '${authCtx.roleLabel}' lacks [${missingPerms.join(", ")}] for '${step.actionKey}'.`;
          await markStepStatus(authCtx, wf.id, step.id, stepKey, StepStatus.BLOCKED, 0, null, msg);
          events.push({
            timestamp: new Date().toISOString(),
            level: "error",
            stepKey,
            message: msg,
          });
          return;
        }

        const preResolvedParams = resolveStepInputs(
          step.inputJson ?? {},
          outputsByStepKey
        );

        // Approval Gate Check (never bypass approvals!)
        if (def.approvalRequired) {
          let approved = false;
          let rejectedOrCancelled = false;
          const paramHash = computeParameterHash(step.actionKey, preResolvedParams);

          if (isDatabaseConfigured() && prisma) {
            await expireOverdueApprovals(authCtx.organizationId);

            const existingApproval = await prisma.approval.findFirst({
              where: {
                organizationId: authCtx.organizationId,
                workflowId: wf.id,
                actionKey: step.actionKey,
              },
              orderBy: { createdAt: "desc" },
            });

            if (existingApproval) {
              const hashMatches =
                !existingApproval.parameterHash ||
                existingApproval.parameterHash === paramHash;

              if (!hashMatches) {
                await invalidateApprovalsForChangedParams(
                  authCtx.organizationId,
                  wf.id,
                  stepKey,
                  paramHash
                );
                await createApprovalRequest(authCtx, {
                  workflowId: wf.id,
                  stepKey,
                  actionKey: step.actionKey,
                  resourceRef:
                    typeof preResolvedParams.purchaseOrderId === "string"
                      ? preResolvedParams.purchaseOrderId
                      : step.label,
                  actionParams: preResolvedParams,
                  approvalReason: `${def.expectedEffects} (re-approval required after parameter change)`,
                  idempotencyKey: `${wf.id}:${stepKey}:${paramHash.slice(0, 8)}`,
                });
              } else if (existingApproval.status === ApprovalStatus.APPROVED) {
                // Verify approver authorization, tenant ownership, expiry, and workflow version consistency
                const notExpired =
                  !existingApproval.expiresAt ||
                  existingApproval.expiresAt > new Date();
                const deciderAuthorized = existingApproval.decidedById
                  ? Boolean(
                      await prisma.organizationMembership.findFirst({
                        where: {
                          organizationId: authCtx.organizationId,
                          userId: existingApproval.decidedById,
                          role: { in: ["MANAGER", "ADMINISTRATOR"] },
                        },
                      })
                    )
                  : false;
                if (notExpired && deciderAuthorized) {
                  approved = true;
                } else {
                  rejectedOrCancelled = true;
                }
              } else if (
                existingApproval.status === ApprovalStatus.REJECTED ||
                existingApproval.status === ApprovalStatus.CANCELLED
              ) {
                rejectedOrCancelled = true;
              } else if (existingApproval.status === ApprovalStatus.EXPIRED) {
                await createApprovalRequest(authCtx, {
                  workflowId: wf.id,
                  stepKey,
                  actionKey: step.actionKey,
                  resourceRef:
                    typeof preResolvedParams.purchaseOrderId === "string"
                      ? preResolvedParams.purchaseOrderId
                      : step.label,
                  actionParams: preResolvedParams,
                  approvalReason: `${def.expectedEffects} (re-requested after expiration)`,
                  idempotencyKey: `${wf.id}:${stepKey}:${Date.now()}`,
                });
              }
            } else {
              await createApprovalRequest(authCtx, {
                workflowId: wf.id,
                stepKey,
                actionKey: step.actionKey,
                resourceRef:
                  typeof preResolvedParams.purchaseOrderId === "string"
                    ? preResolvedParams.purchaseOrderId
                    : step.label,
                actionParams: preResolvedParams,
                approvalReason: def.expectedEffects,
                idempotencyKey: `${wf.id}:${stepKey}:approval`,
              });
            }
          }

          if (rejectedOrCancelled) {
            failedOrBlocked = true;
            const msg = `Blocked '${step.label}': required approval was rejected or cancelled.`;
            await markStepStatus(
              authCtx,
              wf.id,
              step.id,
              stepKey,
              StepStatus.BLOCKED,
              0,
              null,
              msg
            );
            events.push({
              timestamp: new Date().toISOString(),
              level: "error",
              stepKey,
              message: msg,
            });
            return;
          }

          if (!approved) {
            pausedForApproval = true;
            // Revert step back to PENDING while waiting for approval
            await markStepStatus(
              authCtx,
              wf.id,
              step.id,
              stepKey,
              StepStatus.PENDING,
              0,
              null,
              "Paused awaiting required human approval."
            );
            events.push({
              timestamp: new Date().toISOString(),
              level: "warning",
              stepKey,
              message: `Paused '${step.label}' at approval gate.`,
            });
            return;
          }
        }

        const stepStartedAt = Date.now();
        try {
          const resolvedParams = preResolvedParams;

          // Inject deterministic idempotencyKey & workflowId for write actions
          const enrichedParams: Record<string, unknown> = {
            ...resolvedParams,
            ...(def.retryBehavior === "IDEMPOTENCY_KEY"
              ? {
                  idempotencyKey: `${wf.id}:${stepKey}`,
                  workflowId: wf.id,
                }
              : {}),
          };

          const validated = def.inputSchema.safeParse(enrichedParams);
          if (!validated.success) {
            throw new Error(
              `Input validation failed: ${validated.error.issues
                .map((i) => `${i.path.join(".")}: ${i.message}`)
                .join(", ")}`
            );
          }

          // Safe bounded retries ONLY for IDEMPOTENT_RETRY read actions, followed by authorized fallback if configured
          const maxAttempts = def.retryBehavior === "IDEMPOTENT_RETRY" ? 2 : 1;
          let output: Record<string, unknown> | null = null;
          let lastErr: unknown;
          const isSimulatedTarget =
            simulatedTargetAction === step.actionKey &&
            READ_ONLY_SIMULATABLE_ACTIONS.includes(
              step.actionKey as SimulatableActionKey
            );

          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
              if (isSimulatedTarget) {
                throw new Error(
                  `[DEV/DEMO CONTROLLED SIMULATION] Simulated transient analytics failure (504 Gateway Timeout) on '${step.actionKey}'.`
                );
              }
              output = (await withTimeout(
                def.execute(authCtx, validated.data),
                stepTimeoutMs,
                stepKey
              )) as Record<string, unknown>;
              break;
            } catch (err) {
              lastErr = err;
              const classification = classifyFailure(err, {
                actionKey: step.actionKey,
                isSimulated: isSimulatedTarget,
                hasFallback: hasAuthorizedFallback(step.actionKey),
              });
              if (
                attempt < maxAttempts &&
                (classification === "RETRYABLE" || classification === "RECOVERABLE")
              ) {
                recoveryAttemptsCount += 1;
                await sleepWithJitter(100 * attempt);
                recoveryEvents.push({
                  id: `rec_retry_${Date.now()}_${stepKey}_${attempt}`,
                  timestamp: new Date().toISOString(),
                  stepKey,
                  actionKey: step.actionKey,
                  classification,
                  strategy: "EXPONENTIAL_BACKOFF_RETRY",
                  attempt,
                  simulatedFault: isSimulatedTarget,
                  recovered: false,
                  message: `Bounded retry ${attempt}/${maxAttempts} after ${classification} error.`,
                });
                continue;
              }
            }
          }

          if (!output && lastErr && recoveryAttemptsCount < maxRecoveryAttempts && hasAuthorizedFallback(step.actionKey)) {
            const recStart = Date.now();
            recoveryAttemptsCount += 1;
            const classification = classifyFailure(lastErr, {
              actionKey: step.actionKey,
              isSimulated: isSimulatedTarget,
              hasFallback: true,
            });
            const fb = await executeAuthorizedFallback(
              authCtx,
              step.actionKey,
              validated.data as Record<string, unknown>
            );
            recoveryDurationMs += Date.now() - recStart;

            if (fb) {
              output = fb.output;
              fallbackUsed = true;
              recoveryEvents.push({
                id: `rec_fb_${Date.now()}_${stepKey}`,
                timestamp: new Date().toISOString(),
                stepKey,
                actionKey: step.actionKey,
                classification,
                strategy: "AUTHORIZED_FALLBACK",
                fallbackAction: fb.fallbackAction,
                attempt: recoveryAttemptsCount,
                simulatedFault: isSimulatedTarget,
                recovered: true,
                message: isSimulatedTarget
                  ? `[DEV/DEMO CONTROLLED SIMULATION] Primary '${step.actionKey}' fault caught; recovered via authorized fallback '${fb.fallbackAction}' using real PostgreSQL data.`
                  : `Recovered '${step.actionKey}' via authorized fallback '${fb.fallbackAction}'.`,
              });
              await writeStructuredAudit(authCtx, {
                actionKey: isSimulatedTarget
                  ? "simulation.fault.recovered"
                  : "workflow.recovery.fallback",
                workflowId: wf.id,
                targetResource: step.actionKey,
                outcome: AuditOutcome.RECOVERED,
                details: `${isSimulatedTarget ? "[DEV/DEMO] " : ""}Primary '${step.actionKey}' failed; recovered via '${fb.fallbackAction}'.`,
                metadata: {
                  simulatedFault: isSimulatedTarget,
                  classification,
                  fallbackAction: fb.fallbackAction,
                  redactedParams: redactSensitiveValue(validated.data),
                },
              });
              events.push({
                timestamp: new Date().toISOString(),
                level: "warning",
                stepKey,
                message: `Recovered '${step.label}' via authorized fallback '${fb.fallbackAction}'.`,
              });
            }
          }

          if (!output) {
            throw lastErr instanceof Error ? lastErr : new Error("Empty step output");
          }

          // Independent post-execution verification (timed separately for Performance Lab)
          const verifyStart = Date.now();
          const verification = await def.verify(
            authCtx,
            validated.data,
            output
          );
          verificationDurationMs += Date.now() - verifyStart;
          const durationMs = Date.now() - stepStartedAt;

          const observedPayload = {
            ...(verification.observed ?? {}),
            verificationMethod:
              (verification.observed?.verificationMethod as string) ??
              "post_execution_authoritative_check",
            actualOutcome: verification.message,
            failureReason: verification.verified ? null : verification.message,
            timestamp: new Date().toISOString(),
          };
          const expectedPayload = {
            expectedOutcome: def.expectedEffects,
            verificationMethod: observedPayload.verificationMethod,
          };

          if (isDatabaseConfigured() && prisma) {
            await prisma.verificationResult.create({
              data: {
                organizationId: authCtx.organizationId,
                workflowId: wf.id,
                stepKey,
                assertionName: `${step.actionKey}.verify`,
                status: verification.verified
                  ? VerificationStatus.PASSED
                  : VerificationStatus.FAILED,
                message: verification.message,
                expectedJson: expectedPayload as object,
                observedJson: observedPayload as object,
              },
            });
          } else {
            wf.verifications.push({
              id: `ver_${Date.now()}_${stepKey}`,
              stepKey,
              assertionName: `${step.actionKey}.verify`,
              status: verification.verified ? "PASSED" : "FAILED",
              expectedJson: expectedPayload,
              observedJson: observedPayload,
              message: verification.message,
              createdAt: new Date().toISOString(),
            });
          }

          if (!verification.verified) {
            throw new Error(`Verification failed: ${verification.message}`);
          }

          outputsByStepKey.set(stepKey, output);
          await markStepStatus(
            authCtx,
            wf.id,
            step.id,
            stepKey,
            StepStatus.COMPLETED,
            durationMs,
            output,
            null
          );

          // Persist step checkpoint
          if (isDatabaseConfigured() && prisma) {
            await prisma.workflowCheckpoint.upsert({
              where: {
                organizationId_idempotencyKey: {
                  organizationId: authCtx.organizationId,
                  idempotencyKey: `${wf.id}:${stepKey}`,
                },
              },
              update: { stateJson: output as object },
              create: {
                organizationId: authCtx.organizationId,
                workflowId: wf.id,
                stepKey,
                idempotencyKey: `${wf.id}:${stepKey}`,
                stateJson: output as object,
              },
            });
          }

          // Capture navigation / report directive for real UI integration
          if (step.actionKey === "navigation.openWorkspace" && output.route) {
            const reportStepOut = Array.from(outputsByStepKey.values()).find(
              (o) => typeof o.reportId === "string"
            );
            navigationDirective = {
              route: String(output.route),
              reportId: reportStepOut?.reportId as string | undefined,
              reportNumber: reportStepOut?.reportNumber as string | undefined,
            };
          }

          events.push({
            timestamp: new Date().toISOString(),
            level: "success",
            stepKey,
            message: `Completed '${step.label}' in ${durationMs}ms — ${verification.message}`,
          });
        } catch (err) {
          failedOrBlocked = true;
          const durationMs = Date.now() - stepStartedAt;
          const errMsg = err instanceof Error ? err.message : "Step execution error";
          await markStepStatus(
            authCtx,
            wf.id,
            step.id,
            stepKey,
            StepStatus.FAILED,
            durationMs,
            null,
            errMsg
          );
          events.push({
            timestamp: new Date().toISOString(),
            level: "error",
            stepKey,
            message: `Failed '${step.label}': ${errMsg}`,
          });
        }
      })
    );

    if (pausedForApproval || failedOrBlocked || cancelledMidRun) {
      break;
    }
  }

  const totalDurationMs = wf.durationMs + (Date.now() - runStartedAt);
  const completedCount = outputsByStepKey.size;

  const finalStatus: WorkflowStatus = cancelledMidRun
    ? completedCount > 0
      ? WorkflowStatus.PARTIALLY_COMPLETED
      : WorkflowStatus.CANCELLED
    : pausedForApproval
    ? WorkflowStatus.AWAITING_APPROVAL
    : failedOrBlocked
    ? completedCount > 0
      ? WorkflowStatus.PARTIALLY_COMPLETED
      : WorkflowStatus.FAILED
    : WorkflowStatus.COMPLETED;

  const allVerified = finalStatus === WorkflowStatus.COMPLETED;

  events.push({
    timestamp: new Date().toISOString(),
    level: allVerified ? "success" : "warning",
    message: `Workflow finalized with status ${finalStatus} (${completedCount}/${wf.steps.length} steps completed).`,
  });

  if (isDatabaseConfigured() && prisma) {
    await prisma.workflow.update({
      where: { id: wf.id },
      data: {
        status: finalStatus,
        durationMs: totalDurationMs,
        verified: allVerified,
      },
    });
    if (wf.intentId && finalStatus === WorkflowStatus.COMPLETED) {
      await prisma.intent
        .updateMany({
          where: { id: wf.intentId, organizationId: authCtx.organizationId },
          data: { status: "COMPLETED" },
        })
        .catch(() => undefined);
    }
  } else {
    wf.status = finalStatus;
    wf.durationMs = totalDurationMs;
    wf.verified = allVerified;
  }

  await appendWorkflowEvents(
    authCtx.organizationId,
    wf.id,
    events,
    navigationDirective,
    recoveryEvents,
    checkpointReusedSteps
  );

  // Derive measured Gemini, Planning, and Approval Waiting latencies from persisted records (never invented)
  let measuredGeminiMs = 0;
  let measuredPlanningMs = 0;
  let measuredApprovalWaitMs = 0;
  if (isDatabaseConfigured() && prisma) {
    const [interpretAudit, planAudit, wfApprovals] = await Promise.all([
      wf.intentId
        ? prisma.auditLog.findFirst({
            where: {
              organizationId: authCtx.organizationId,
              actionKey: "intent.interpret",
              targetResource: wf.intentId,
            },
            orderBy: { createdAt: "desc" },
            select: { metadataJson: true },
          })
        : Promise.resolve(null),
      prisma.auditLog.findFirst({
        where: {
          organizationId: authCtx.organizationId,
          workflowId: wf.id,
          actionKey: "workflow.plan",
        },
        orderBy: { createdAt: "desc" },
        select: { metadataJson: true },
      }),
      prisma.approval.findMany({
        where: { organizationId: authCtx.organizationId, workflowId: wf.id },
        select: { createdAt: true, decidedAt: true },
      }),
    ]);

    const iMeta = (interpretAudit?.metadataJson ?? {}) as Record<string, unknown>;
    if (typeof iMeta.geminiLatencyMs === "number") {
      measuredGeminiMs = Math.max(0, Math.round(iMeta.geminiLatencyMs));
    }
    const pMeta = (planAudit?.metadataJson ?? {}) as Record<string, unknown>;
    if (typeof pMeta.planningLatencyMs === "number") {
      measuredPlanningMs = Math.max(0, Math.round(pMeta.planningLatencyMs));
    }
    for (const ap of wfApprovals) {
      const endMs = ap.decidedAt ? ap.decidedAt.getTime() : Date.now();
      measuredApprovalWaitMs += Math.max(0, endMs - ap.createdAt.getTime());
    }
  }

  // Persist measured Performance Lab telemetry & structured workflow outcome audit
  await recordIntentWorkflowTelemetry(authCtx, {
    workflowId: wf.id,
    workflowCode: wf.code,
    taskKey: inferPerfTaskKey(wf.title),
    intentCompletionMs: totalDurationMs,
    geminiLatencyMs: measuredGeminiMs,
    planningMs: measuredPlanningMs,
    executionMs: Math.max(0, totalDurationMs - verificationDurationMs - recoveryDurationMs),
    verificationMs: verificationDurationMs,
    recoveryMs: recoveryDurationMs,
    approvalWaitMs: measuredApprovalWaitMs,
    intentInteractions: 1,
    intentNavTransitions: navigationDirective ? 1 : 0,
    intentApiRequests: wf.steps.length,
    originalSteps: wf.originalStepsCount,
    optimizedSteps: wf.optimizedStepsCount,
    estimatedOriginalCost: wf.optimization.originalCost,
    estimatedOptimizedCost: wf.optimization.optimizedCost,
    outcome: finalStatus,
    blockedUnauthorizedCount,
    recoveryAttemptsCount,
    fallbackUsed,
  }).catch(() => undefined);

  await writeStructuredAudit(authCtx, {
    actionKey: "workflow.finalize",
    workflowId: wf.id,
    targetResource: wf.code,
    outcome: allVerified
      ? fallbackUsed
        ? AuditOutcome.RECOVERED
        : AuditOutcome.VERIFIED
      : pausedForApproval
      ? AuditOutcome.PENDING
      : AuditOutcome.FAILED,
    details: `Workflow ${wf.code} reached ${finalStatus} in ${totalDurationMs}ms (${completedCount}/${wf.steps.length} steps, recoveries=${recoveryAttemptsCount}).`,
    metadata: {
      finalStatus,
      durationMs: totalDurationMs,
      verificationDurationMs,
      recoveryDurationMs,
      recoveryEvents,
      checkpointReusedSteps,
    },
  });

  return (await getPersistedWorkflow(authCtx, wf.id))!;
}

async function markStepStatus(
  authCtx: AuthContext,
  workflowId: string,
  stepId: string,
  stepKey: string,
  status: StepStatus,
  durationMs: number,
  outputJson: Record<string, unknown> | null,
  errorText: string | null
) {
  if (isDatabaseConfigured() && prisma) {
    await prisma.workflowStep.update({
      where: { id: stepId },
      data: {
        status,
        durationMs,
        outputJson: outputJson ? (outputJson as object) : undefined,
        errorText,
      },
    });

    if (
      status === StepStatus.COMPLETED ||
      status === StepStatus.FAILED ||
      status === StepStatus.BLOCKED
    ) {
      await prisma.auditLog.create({
        data: {
          organizationId: authCtx.organizationId,
          userId: authCtx.userId,
          actorName: authCtx.fullName,
          actorRole: authCtx.role,
          workflowId,
          actionKey: `workflow.step.${stepKey}`,
          targetResource: stepId,
          outcome:
            status === StepStatus.COMPLETED
              ? AuditOutcome.VERIFIED
              : status === StepStatus.BLOCKED
              ? AuditOutcome.BLOCKED
              : AuditOutcome.FAILED,
          details:
            errorText ||
            `Step '${stepKey}' finished with status ${status} in ${durationMs}ms.`,
        },
      });
    }
    return;
  }

  const mem = getMemoryStore() as unknown as {
    workflows?: PersistedWorkflowView[];
  };
  const wf = (mem.workflows ?? []).find(
    (w) => w.id === workflowId && w.organizationId === authCtx.organizationId
  );
  const step = wf?.steps.find((s) => s.id === stepId);
  if (step) {
    step.status = status;
    step.durationMs = durationMs;
    step.outputJson = outputJson;
    step.errorText = errorText;
  }
}

export async function cancelWorkflow(
  authCtx: AuthContext,
  workflowId: string
): Promise<PersistedWorkflowView | null> {
  const wf = await getPersistedWorkflow(authCtx, workflowId);
  if (!wf) return null;

  if (
    wf.status === WorkflowStatus.COMPLETED ||
    wf.status === WorkflowStatus.CANCELLED ||
    wf.status === WorkflowStatus.FAILED ||
    wf.status === WorkflowStatus.BLOCKED ||
    wf.diagnostics?.canResume === false && wf.status === WorkflowStatus.PARTIALLY_COMPLETED
  ) {
    return wf;
  }

  const hasCompleted = wf.steps.some((s) => s.status === StepStatus.COMPLETED);
  const nextStatus = hasCompleted
    ? WorkflowStatus.PARTIALLY_COMPLETED
    : WorkflowStatus.CANCELLED;

  if (isDatabaseConfigured() && prisma) {
    await prisma.workflow.update({
      where: { id: wf.id },
      data: { status: nextStatus },
    });
    await prisma.workflowStep.updateMany({
      where: { workflowId: wf.id, status: StepStatus.PENDING },
      data: { status: StepStatus.SKIPPED },
    });
    await prisma.auditLog.create({
      data: {
        organizationId: authCtx.organizationId,
        userId: authCtx.userId,
        actorName: authCtx.fullName,
        actorRole: authCtx.role,
        workflowId: wf.id,
        actionKey: "workflow.cancel",
        targetResource: wf.code,
        outcome: AuditOutcome.BLOCKED,
        details: `Workflow ${wf.code} cancelled at safe step boundary by ${authCtx.fullName}.`,
      },
    });
  } else {
    wf.status = nextStatus;
    wf.steps.forEach((s) => {
      if (s.status === StepStatus.PENDING) s.status = StepStatus.SKIPPED;
    });
  }

  await appendWorkflowEvents(authCtx.organizationId, wf.id, [
    {
      timestamp: new Date().toISOString(),
      level: "warning",
      message: `Workflow cancelled at safe step boundary by ${authCtx.fullName}.`,
    },
  ]);

  return await getPersistedWorkflow(authCtx, wf.id);
}

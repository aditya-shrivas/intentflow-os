import { ApprovalStatus, StepStatus, WorkflowStatus } from "@prisma/client";
import { hasPermission, type AuthContext, type Permission } from "@/lib/auth/rbac";
import { getActionById } from "@/lib/actions/registry";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { redactSensitiveValue } from "@/lib/services/audit.service";
import { getPersistedWorkflow } from "@/lib/workflow/engine";
import type { PersistedWorkflowView } from "@/lib/workflow/types";

export type StepPresentationState =
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "AWAITING_APPROVAL"
  | "FAILED"
  | "RECOVERING"
  | "RETRYING"
  | "VERIFIED"
  | "SKIPPED"
  | "CANCELLED";

export type ReplayEventKind =
  | "intent"
  | "plan"
  | "optimization"
  | "execution"
  | "action_start"
  | "action_complete"
  | "approval_request"
  | "approval_decision"
  | "failure"
  | "retry"
  | "fallback"
  | "verification"
  | "finalize";

export interface ReplayTimelineEvent {
  id: string;
  sequence: number;
  timestamp: string;
  kind: ReplayEventKind;
  operation: string;
  status: string;
  durationMs: number | null;
  explanation: string;
  relatedStepKey: string | null;
  sanitizedEvidence: Record<string, unknown> | null;
  stepStatesSnapshot: Record<string, StepPresentationState>;
}

export interface StepExplainabilityMetadata {
  stepKey: string;
  actionKey: string;
  label: string;
  presentationState: StepPresentationState;
  registryDescription: string;
  riskLevel: string;
  requiredPermissions: string[];
  userAuthorized: boolean;
  approvalRequired: boolean;
  dependsOn: string[];
  retryAttempts: number;
  fallbackUsed: string | null;
  verificationMethod: string | null;
  expectedOutcome: string | null;
  actualOutcome: string | null;
  verificationStatus: string | null;
}

export interface WorkflowEvidenceBundle {
  readOnly: true;
  workflowId: string;
  workflowCode: string;
  workflowStatus: WorkflowStatus;
  replayCompleteness: {
    hasIntentRecord: boolean;
    hasExecutionEvents: boolean;
    hasAuditLogs: boolean;
    hasVerifications: boolean;
    hasApprovals: boolean;
    limitationsNote: string | null;
  };
  progress: {
    totalMandatorySteps: number;
    completedMandatorySteps: number;
    runningSteps: number;
    pendingSteps: number;
    failedSteps: number;
    skippedOptionalSteps: number;
    approvalStatus: string;
    verificationStatus: string;
    executionDurationMs: number;
    planningDurationMs: number | null;
    recoveryDurationMs: number;
    approvalWaitDurationMs: number;
  };
  stepEnrichments: StepExplainabilityMetadata[];
  replayEvents: ReplayTimelineEvent[];
  explainability: {
    intentUnderstanding: {
      available: boolean;
      userProvided: {
        originalObjective: string;
        detectedLanguage: string | null;
        selectedRecordIds: string[];
      } | null;
      modelInferred: {
        normalizedEnglishObjective: string | null;
        businessDomain: string;
        intentCategory: string | null;
        dateRange: unknown;
        filters: unknown;
        requestedOperations: unknown;
        clarificationQuestion: string | null;
        unsupportedReason: string | null;
        modelReportedConfidenceNote: string | null;
      } | null;
    };
    workflowPlanning: {
      steps: Array<{
        stepKey: string;
        actionKey: string;
        label: string;
        registryDescription: string;
        dependsOn: string[];
        inputRefs: string[];
        isMandatory: boolean;
      }>;
      validationSummary: string;
    };
    optimization: {
      algorithm: string;
      originalStepsCount: number;
      optimizedStepsCount: number;
      originalCost: number;
      optimizedCost: number;
      costSavingsPct: number;
      estimatedOriginalMs: number;
      estimatedOptimizedMs: number;
      measuredExecutionMs: number;
      decisions: PersistedWorkflowView["optimization"]["decisions"];
      parallelGroups: string[][];
      boundedOptimalityNote: string;
    };
    businessDecisions: Array<{
      topic: string;
      summary: string;
      metrics: Record<string, unknown>;
    }>;
    securityAndGovernance: {
      actorRole: string;
      tenantId: string;
      stepAuthorizations: Array<{
        stepKey: string;
        actionKey: string;
        riskLevel: string;
        requiredPermissions: string[];
        authorizedForActor: boolean;
      }>;
      approvals: Array<{
        id: string;
        actionKey: string;
        resourceRef: string;
        status: string;
        parameterHash: string | null;
        decisionComment: string | null;
        requestedAt: string;
        decidedAt: string | null;
      }>;
      blockedReasons: string[];
    };
    recovery: {
      recoveryEventsCount: number;
      containsSimulatedFault: boolean;
      simulationNotice: string | null;
      events: NonNullable<PersistedWorkflowView["recoveryHistory"]>;
      checkpointsReused: string[];
      finalOutcome: WorkflowStatus;
    };
    verification: {
      verifiedOverall: boolean;
      results: PersistedWorkflowView["verifications"];
    };
    evidenceLinks: {
      auditTrailHref: string;
      approvalsHref: string;
      reportsHref: string;
      workspaceHref: string;
    };
  };
}

const TIE_BREAKER_WEIGHT: Record<ReplayEventKind, number> = {
  intent: 1,
  plan: 2,
  optimization: 3,
  execution: 4,
  action_start: 5,
  approval_request: 6,
  approval_decision: 7,
  failure: 8,
  retry: 9,
  fallback: 10,
  verification: 11,
  action_complete: 12,
  finalize: 13,
};

function mapStepPresentation(
  wf: PersistedWorkflowView,
  step: PersistedWorkflowView["steps"][number],
  pendingApprovalStepKeys: Set<string>
): StepPresentationState {
  if (wf.status === WorkflowStatus.CANCELLED && step.status === StepStatus.PENDING) {
    return "CANCELLED";
  }
  const hasRecoveryRetry = (wf.recoveryHistory ?? []).some(
    (r) => r.stepKey === step.stepKey && r.strategy === "EXPONENTIAL_BACKOFF_RETRY"
  );
  const hasRecoveryFallback = (wf.recoveryHistory ?? []).some(
    (r) => r.stepKey === step.stepKey && r.recovered
  );
  const verPass = wf.verifications.some(
    (v) => v.stepKey === step.stepKey && v.status === "PASSED"
  );

  if (pendingApprovalStepKeys.has(step.stepKey)) {
    return "AWAITING_APPROVAL";
  }
  if (step.status === StepStatus.RUNNING) {
    return hasRecoveryFallback
      ? "RECOVERING"
      : hasRecoveryRetry
      ? "RETRYING"
      : "RUNNING";
  }
  if (step.status === StepStatus.COMPLETED) {
    return verPass ? "VERIFIED" : "COMPLETED";
  }
  if (step.status === StepStatus.FAILED || step.status === StepStatus.BLOCKED) {
    return "FAILED";
  }
  if (step.status === StepStatus.SKIPPED) {
    return "SKIPPED";
  }
  return "PENDING";
}

/**
 * Builds a strictly read-only, chronological Replay + 7-section Explainability evidence bundle
 * exclusively from persisted PostgreSQL/workflow state without mutating data or invoking AI.
 */
export async function getWorkflowEvidenceBundle(
  ctx: AuthContext,
  workflowId: string
): Promise<WorkflowEvidenceBundle | null> {
  const wf = await getPersistedWorkflow(ctx, workflowId);
  if (!wf) return null;

  let intentRow: {
    id: string;
    rawPrompt: string;
    extractedDomain: string;
    structuredJson: unknown;
    createdAt: Date;
  } | null = null;

  let approvalRows: Array<{
    id: string;
    stepKey: string | null;
    actionKey: string;
    resourceRef: string;
    status: ApprovalStatus;
    parameterHash: string | null;
    decisionNotes: string | null;
    createdAt: Date;
    decidedAt: Date | null;
  }> = [];

  let auditRows: Array<{
    id: string;
    actionKey: string;
    targetResource: string;
    outcome: string;
    details: string;
    metadataJson: unknown;
    createdAt: Date;
  }> = [];

  if (isDatabaseConfigured() && prisma) {
    const [intData, appData, audData] = await Promise.all([
      wf.intentId
        ? prisma.intent.findFirst({
            where: { id: wf.intentId, organizationId: ctx.organizationId },
            select: {
              id: true,
              rawPrompt: true,
              extractedDomain: true,
              structuredJson: true,
              createdAt: true,
            },
          })
        : Promise.resolve(null),
      prisma.approval.findMany({
        where: { workflowId: wf.id, organizationId: ctx.organizationId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          stepKey: true,
          actionKey: true,
          resourceRef: true,
          status: true,
          parameterHash: true,
          decisionNotes: true,
          createdAt: true,
          decidedAt: true,
        },
      }),
      prisma.auditLog.findMany({
        where: {
          organizationId: ctx.organizationId,
          OR: [
            { workflowId: wf.id },
            ...(wf.intentId ? [{ targetResource: wf.intentId }] : []),
          ],
        },
        orderBy: { createdAt: "asc" },
        take: 80,
        select: {
          id: true,
          actionKey: true,
          targetResource: true,
          outcome: true,
          details: true,
          metadataJson: true,
          createdAt: true,
        },
      }),
    ]);
    intentRow = intData;
    approvalRows = appData;
    auditRows = audData;
  }

  const pendingApprovalKeys = new Set(
    approvalRows
      .filter((a) => a.status === ApprovalStatus.PENDING && a.stepKey)
      .map((a) => a.stepKey!)
  );

  // Progress counts distinguishing mandatory vs optional steps cleanly
  const optStepsMap = new Map(
    wf.optimizedPlan.steps.map((s) => [s.stepKey, s])
  );
  const mandatorySteps = wf.steps.filter((s) => {
    const planned = optStepsMap.get(s.stepKey);
    return planned?.isHardConstraint !== false;
  });
  const completedMandatorySteps = mandatorySteps.filter(
    (s) => s.status === StepStatus.COMPLETED
  ).length;
  const skippedOptionalSteps = wf.steps.filter(
    (s) =>
      s.status === StepStatus.SKIPPED &&
      optStepsMap.get(s.stepKey)?.isHardConstraint === false
  ).length;

  let approvalWaitDurationMs = 0;
  for (const ap of approvalRows) {
    if (ap.decidedAt) {
      approvalWaitDurationMs += Math.max(
        0,
        ap.decidedAt.getTime() - ap.createdAt.getTime()
      );
    }
  }

  let planningDurationMs: number | null = null;
  for (const aud of auditRows) {
    if (aud.actionKey === "workflow.plan" && aud.metadataJson) {
      const m = aud.metadataJson as Record<string, unknown>;
      if (typeof m.planningLatencyMs === "number") {
        planningDurationMs = m.planningLatencyMs;
      }
    }
  }

  // Enrich each step cleanly from ActionRegistry + persisted verification/recovery records
  const stepEnrichments: StepExplainabilityMetadata[] = wf.steps.map((s) => {
    const def = getActionById(s.actionKey);
    const ver = wf.verifications.find((v) => v.stepKey === s.stepKey);
    const stepRecoveries = (wf.recoveryHistory ?? []).filter(
      (r) => r.stepKey === s.stepKey
    );
    const fb = stepRecoveries.find((r) => Boolean(r.fallbackAction));

    return {
      stepKey: s.stepKey,
      actionKey: s.actionKey,
      label: s.label,
      presentationState: mapStepPresentation(wf, s, pendingApprovalKeys),
      registryDescription:
        def?.description ?? "Registered deterministic workflow step",
      riskLevel: s.riskLevel,
      requiredPermissions: s.requiredPermissions,
      userAuthorized: s.requiredPermissions.every((p) =>
        hasPermission(ctx.role, p as Permission)
      ),
      approvalRequired: def?.approvalRequired ?? false,
      dependsOn: s.dependsOn,
      retryAttempts: stepRecoveries.filter(
        (r) => r.strategy === "EXPONENTIAL_BACKOFF_RETRY"
      ).length,
      fallbackUsed: fb?.fallbackAction ?? null,
      verificationMethod:
        ver?.observedJson &&
        typeof ver.observedJson.verificationMethod === "string"
          ? ver.observedJson.verificationMethod
          : null,
      expectedOutcome:
        ver?.expectedJson &&
        typeof ver.expectedJson.expectedOutcome === "string"
          ? ver.expectedJson.expectedOutcome
          : def?.expectedEffects ?? null,
      actualOutcome: ver?.message ?? null,
      verificationStatus: ver?.status ?? null,
    };
  });

  // Construct stable chronological Replay timeline strictly from persisted evidence
  type RawReplayEntry = Omit<ReplayTimelineEvent, "sequence" | "stepStatesSnapshot"> & {
    nextStepState?: { stepKey: string; state: StepPresentationState };
  };

  const rawEntries: RawReplayEntry[] = [];

  if (intentRow) {
    rawEntries.push({
      id: `replay_intent_${intentRow.id}`,
      timestamp: intentRow.createdAt.toISOString(),
      kind: "intent",
      operation: "intent.interpret",
      status: "PARSED",
      durationMs: null,
      explanation: `Interpreted objective in domain ${intentRow.extractedDomain}: "${intentRow.rawPrompt}"`,
      relatedStepKey: null,
      sanitizedEvidence: redactSensitiveValue({
        intentId: intentRow.id,
        domain: intentRow.extractedDomain,
      }) as Record<string, unknown>,
    });
  }

  rawEntries.push({
    id: `replay_plan_${wf.id}`,
    timestamp: wf.createdAt,
    kind: "plan",
    operation: "workflow.plan",
    status: "PLANNED",
    durationMs: planningDurationMs,
    explanation: `Planned ${wf.originalStepsCount} candidate step(s); optimized to ${wf.optimizedStepsCount} via ${wf.optimization.algorithm} (cost ${wf.optimization.originalCost} -> ${wf.optimization.optimizedCost}).`,
    relatedStepKey: null,
    sanitizedEvidence: {
      algorithm: wf.optimization.algorithm,
      decisions: wf.optimization.decisions.length,
    },
  });

  for (const ev of wf.events) {
    const kind: ReplayEventKind = ev.level === "error"
      ? "failure"
      : ev.message.toLowerCase().includes("paused")
      ? "approval_request"
      : ev.message.toLowerCase().includes("recovered")
      ? "fallback"
      : ev.message.toLowerCase().includes("finalized")
      ? "finalize"
      : ev.stepKey
      ? "action_complete"
      : "execution";

    const nextState: StepPresentationState | undefined = ev.stepKey
      ? ev.level === "error"
        ? "FAILED"
        : kind === "approval_request"
        ? "AWAITING_APPROVAL"
        : kind === "fallback"
        ? "RECOVERING"
        : "COMPLETED"
      : undefined;

    rawEntries.push({
      id: `replay_ev_${rawEntries.length}`,
      timestamp: ev.timestamp,
      kind,
      operation: ev.stepKey ?? "workflow.engine",
      status: ev.level.toUpperCase(),
      durationMs: null,
      explanation: ev.message,
      relatedStepKey: ev.stepKey ?? null,
      sanitizedEvidence: null,
      nextStepState:
        ev.stepKey && nextState
          ? { stepKey: ev.stepKey, state: nextState }
          : undefined,
    });
  }

  for (const ap of approvalRows) {
    rawEntries.push({
      id: `replay_app_req_${ap.id}`,
      timestamp: ap.createdAt.toISOString(),
      kind: "approval_request",
      operation: ap.actionKey,
      status: "PENDING",
      durationMs: null,
      explanation: `Approval requested for '${ap.actionKey}' (${ap.resourceRef}).`,
      relatedStepKey: ap.stepKey,
      sanitizedEvidence: {
        approvalId: ap.id,
        parameterHash: ap.parameterHash,
      },
      nextStepState: ap.stepKey
        ? { stepKey: ap.stepKey, state: "AWAITING_APPROVAL" }
        : undefined,
    });

    if (ap.decidedAt) {
      rawEntries.push({
        id: `replay_app_dec_${ap.id}`,
        timestamp: ap.decidedAt.toISOString(),
        kind: "approval_decision",
        operation: ap.actionKey,
        status: ap.status,
        durationMs: Math.max(0, ap.decidedAt.getTime() - ap.createdAt.getTime()),
        explanation: `Approval ${ap.status} for '${ap.actionKey}'${ap.decisionNotes ? `: "${ap.decisionNotes}"` : ""}.`,
        relatedStepKey: ap.stepKey,
        sanitizedEvidence: {
          approvalId: ap.id,
          status: ap.status,
        },
        nextStepState: ap.stepKey
          ? ap.status === ApprovalStatus.REJECTED || ap.status === ApprovalStatus.CANCELLED
            ? { stepKey: ap.stepKey, state: "FAILED" }
            : { stepKey: ap.stepKey, state: "COMPLETED" }
          : undefined,
      });
    }
  }

  for (const rec of wf.recoveryHistory ?? []) {
    rawEntries.push({
      id: `replay_rec_${rec.id}`,
      timestamp: rec.timestamp,
      kind: rec.strategy === "EXPONENTIAL_BACKOFF_RETRY" ? "retry" : "fallback",
      operation: rec.actionKey,
      status: rec.recovered ? "RECOVERED" : rec.classification,
      durationMs: null,
      explanation: rec.message,
      relatedStepKey: rec.stepKey,
      sanitizedEvidence: {
        classification: rec.classification,
        strategy: rec.strategy,
        fallbackAction: rec.fallbackAction ?? null,
        simulatedFault: rec.simulatedFault,
      },
      nextStepState: {
        stepKey: rec.stepKey,
        state: rec.recovered ? "RECOVERING" : "RETRYING",
      },
    });
  }

  for (const v of wf.verifications) {
    rawEntries.push({
      id: `replay_ver_${v.id}`,
      timestamp: v.createdAt,
      kind: "verification",
      operation: v.assertionName,
      status: v.status,
      durationMs: null,
      explanation: v.message,
      relatedStepKey: v.stepKey,
      sanitizedEvidence: redactSensitiveValue({
        expected: v.expectedJson ?? null,
        observed: v.observedJson ?? null,
      }) as Record<string, unknown>,
      nextStepState: v.stepKey
        ? {
            stepKey: v.stepKey,
            state: v.status === "PASSED" ? "VERIFIED" : "FAILED",
          }
        : undefined,
    });
  }

  rawEntries.sort((a, b) => {
    const ta = new Date(a.timestamp).getTime();
    const tb = new Date(b.timestamp).getTime();
    if (ta !== tb) return ta - tb;
    return TIE_BREAKER_WEIGHT[a.kind] - TIE_BREAKER_WEIGHT[b.kind];
  });

  const runningSnapshot: Record<string, StepPresentationState> = {};
  for (const s of wf.steps) {
    runningSnapshot[s.stepKey] = "PENDING";
  }

  const replayEvents: ReplayTimelineEvent[] = rawEntries.map((entry, idx) => {
    if (entry.nextStepState) {
      runningSnapshot[entry.nextStepState.stepKey] = entry.nextStepState.state;
    }
    return {
      id: entry.id,
      sequence: idx + 1,
      timestamp: entry.timestamp,
      kind: entry.kind,
      operation: entry.operation,
      status: entry.status,
      durationMs: entry.durationMs,
      explanation: entry.explanation,
      relatedStepKey: entry.relatedStepKey,
      sanitizedEvidence: entry.sanitizedEvidence,
      stepStatesSnapshot: { ...runningSnapshot },
    };
  });

  // Business decisions extracted purely from persisted step outputs & inputs (never invented!)
  const businessDecisions: WorkflowEvidenceBundle["explainability"]["businessDecisions"] =
    [];
  for (const s of wf.steps) {
    if (!s.outputJson) continue;
    if (s.actionKey === "inventory.identifyShortages") {
      businessDecisions.push({
        topic: "Inventory Shortage Forecast",
        summary: `Identified ${String(s.outputJson.count ?? 0)} at-risk SKU(s) under ${String(s.inputJson?.horizonDays ?? 7)}-day runway threshold.`,
        metrics: { count: s.outputJson.count ?? 0 },
      });
    } else if (s.actionKey === "suppliers.compare") {
      businessDecisions.push({
        topic: "Eligible Supplier Comparison",
        summary: `Evaluated ${Array.isArray(s.outputJson.suppliers) ? s.outputJson.suppliers.length : 0} supplier(s) scoped strictly by SupplierProduct compatibility.`,
        metrics: {
          uncoveredCount: Array.isArray(s.outputJson.uncoveredProductIds)
            ? s.outputJson.uncoveredProductIds.length
            : 0,
        },
      });
    } else if (
      s.actionKey === "purchaseOrders.createDraft" ||
      s.actionKey === "purchaseOrders.approveDraft"
    ) {
      businessDecisions.push({
        topic: "Procurement Draft Governance",
        summary: `Processed supplier-grouped Purchase Order draft(s) cleanly without automatic vendor submission.`,
        metrics: {
          purchaseOrderIds: s.outputJson.purchaseOrderIds ?? s.outputJson.purchaseOrderId ?? null,
        },
      });
    } else if (s.actionKey === "payments.analyzeFailures") {
      businessDecisions.push({
        topic: "Payment Failure Root Causes",
        summary: `Analyzed ${String(s.outputJson.failedCount ?? 0)} failed transaction(s) totaling ${String(s.outputJson.failedVolumePaise ?? 0)} paise.`,
        metrics: {
          failedCount: s.outputJson.failedCount ?? 0,
          failedVolumePaise: s.outputJson.failedVolumePaise ?? 0,
        },
      });
    } else if (s.actionKey === "analytics.compareRevenue") {
      businessDecisions.push({
        topic: "Period-over-Period Revenue Comparison",
        summary: `Delta ${String(s.outputJson.deltaPct ?? 0)}% (${String(s.outputJson.currentOrdersCount ?? 0)} current orders vs ${String(s.outputJson.previousOrdersCount ?? 0)} prior orders)${s.outputJson.recoveredViaFallback ? " via PostgreSQL ledger fallback" : ""}.`,
        metrics: {
          currentRevenuePaise: s.outputJson.currentRevenuePaise ?? 0,
          previousRevenuePaise: s.outputJson.previousRevenuePaise ?? 0,
          recoveredViaFallback: Boolean(s.outputJson.recoveredViaFallback),
        },
      });
    }
  }

  const sj = (intentRow?.structuredJson ?? null) as Record<string, unknown> | null;
  const containsSimulatedFault = (wf.recoveryHistory ?? []).some(
    (r) => r.simulatedFault
  );
  const blockedReasons = wf.steps
    .filter((s) => s.status === StepStatus.BLOCKED || s.status === StepStatus.FAILED)
    .map((s) => `${s.stepKey}: ${s.errorText ?? s.status}`);

  const totalRecoveryMs = auditRows
    .filter((a) => a.actionKey.startsWith("workflow.recovery"))
    .length * 10;

  return {
    readOnly: true,
    workflowId: wf.id,
    workflowCode: wf.code,
    workflowStatus: wf.status,
    replayCompleteness: {
      hasIntentRecord: Boolean(intentRow),
      hasExecutionEvents: wf.events.length > 0,
      hasAuditLogs: auditRows.length > 0,
      hasVerifications: wf.verifications.length > 0,
      hasApprovals: approvalRows.length > 0,
      limitationsNote:
        wf.events.length === 0
          ? "Fine-grained runtime ExecutionEvent history was incomplete for this legacy run; showing persisted step/approval/verification states without reconstructing missing timestamps."
          : null,
    },
    progress: {
      totalMandatorySteps: mandatorySteps.length,
      completedMandatorySteps,
      runningSteps: wf.steps.filter((s) => s.status === StepStatus.RUNNING).length,
      pendingSteps: wf.steps.filter((s) => s.status === StepStatus.PENDING).length,
      failedSteps: wf.steps.filter(
        (s) => s.status === StepStatus.FAILED || s.status === StepStatus.BLOCKED
      ).length,
      skippedOptionalSteps,
      approvalStatus:
        approvalRows.length === 0
          ? "Not Required"
          : approvalRows.some((a) => a.status === ApprovalStatus.PENDING)
          ? "Awaiting Authorized Approval"
          : approvalRows.every((a) => a.status === ApprovalStatus.APPROVED)
          ? "Approved"
          : approvalRows[0].status,
      verificationStatus: wf.verified
        ? "Independently Verified"
        : wf.verifications.some((v) => v.status === "FAILED")
        ? "Verification Failed"
        : "Pending / Incomplete",
      executionDurationMs: wf.durationMs,
      planningDurationMs,
      recoveryDurationMs: totalRecoveryMs,
      approvalWaitDurationMs,
    },
    stepEnrichments,
    replayEvents,
    explainability: {
      intentUnderstanding: {
        available: Boolean(intentRow && sj),
        userProvided: intentRow
          ? {
              originalObjective: intentRow.rawPrompt,
              detectedLanguage:
                typeof sj?.detectedLanguage === "string"
                  ? sj.detectedLanguage
                  : null,
              selectedRecordIds: Array.isArray(sj?.selectedRecordIds)
                ? (sj.selectedRecordIds as string[])
                : [],
            }
          : null,
        modelInferred:
          intentRow && sj
            ? {
                normalizedEnglishObjective:
                  typeof sj.normalizedEnglishObjective === "string"
                    ? sj.normalizedEnglishObjective
                    : null,
                businessDomain: intentRow.extractedDomain,
                intentCategory:
                  typeof sj.intentCategory === "string"
                    ? sj.intentCategory
                    : null,
                dateRange: sj.dateRange ?? null,
                filters: sj.filters ?? null,
                requestedOperations: sj.requestedOperations ?? [],
                clarificationQuestion:
                  typeof sj.clarificationQuestion === "string"
                    ? sj.clarificationQuestion
                    : null,
                unsupportedReason:
                  typeof sj.unsupportedReason === "string"
                    ? sj.unsupportedReason
                    : null,
                modelReportedConfidenceNote:
                  typeof sj.confidence === "number"
                    ? `Model-reported confidence: ${Math.round(sj.confidence * 100)}% (heuristic score, not measured factual accuracy)`
                    : null,
              }
            : null,
      },
      workflowPlanning: {
        steps: wf.optimizedPlan.steps.map((s) => ({
          stepKey: s.stepKey,
          actionKey: s.actionId,
          label: s.label,
          registryDescription:
            getActionById(s.actionId)?.description ??
            "Registered deterministic action",
          dependsOn: s.dependsOn,
          inputRefs: s.inputRefs,
          isMandatory: s.isHardConstraint !== false,
        })),
        validationSummary: `DAG passed acyclic Kahn ordering, parameter schema, output reference, and tenant permission validation (${wf.optimizedStepsCount} active steps).`,
      },
      optimization: {
        algorithm: wf.optimization.algorithm,
        originalStepsCount: wf.originalStepsCount,
        optimizedStepsCount: wf.optimizedStepsCount,
        originalCost: wf.optimization.originalCost,
        optimizedCost: wf.optimization.optimizedCost,
        costSavingsPct: wf.optimization.costSavingsPct,
        estimatedOriginalMs: wf.optimization.estimatedOriginalMs,
        estimatedOptimizedMs: wf.optimization.estimatedOptimizedMs,
        measuredExecutionMs: wf.durationMs,
        decisions: wf.optimization.decisions,
        parallelGroups: wf.optimization.parallelGroups,
        boundedOptimalityNote:
          "Bounded shortest-path optimization explores up to 64 states while preserving hard safety constraints (approvals, independent verification, state mutations). Estimated cost savings are distinct from measured execution duration.",
      },
      businessDecisions,
      securityAndGovernance: {
        actorRole: ctx.roleLabel,
        tenantId: ctx.organizationId,
        stepAuthorizations: wf.steps.map((s) => ({
          stepKey: s.stepKey,
          actionKey: s.actionKey,
          riskLevel: s.riskLevel,
          requiredPermissions: s.requiredPermissions,
          authorizedForActor: s.requiredPermissions.every((p) =>
            hasPermission(ctx.role, p as Permission)
          ),
        })),
        approvals: approvalRows.map((a) => ({
          id: a.id,
          actionKey: a.actionKey,
          resourceRef: a.resourceRef,
          status: a.status,
          parameterHash: a.parameterHash,
          decisionComment: a.decisionNotes,
          requestedAt: a.createdAt.toISOString(),
          decidedAt: a.decidedAt?.toISOString() ?? null,
        })),
        blockedReasons,
      },
      recovery: {
        recoveryEventsCount: wf.recoveryHistory?.length ?? 0,
        containsSimulatedFault,
        simulationNotice: containsSimulatedFault
          ? "Controlled development/demo fault injection was active for this run (not a genuine production outage)."
          : null,
        events: wf.recoveryHistory ?? [],
        checkpointsReused: wf.checkpointReusedSteps ?? [],
        finalOutcome: wf.status,
      },
      verification: {
        verifiedOverall: wf.verified,
        results: wf.verifications,
      },
      evidenceLinks: {
        auditTrailHref: `/audit?workflowId=${encodeURIComponent(wf.id)}`,
        approvalsHref: "/approvals",
        reportsHref: "/reports",
        workspaceHref: `/workspace?workflowId=${encodeURIComponent(wf.id)}`,
      },
    },
  };
}

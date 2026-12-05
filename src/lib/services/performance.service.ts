import { AuditOutcome, IntegrationStatus, Prisma } from "@prisma/client";
import type { AuthContext } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { writeStructuredAudit } from "@/lib/services/audit.service";

export const PERF_TASK_KEYS = [
  "payment_failure_audit_7d",
  "stockout_po_draft_approval",
  "monthly_revenue_worst_products",
  "support_high_priority_triage",
] as const;

export type PerfTaskKey = (typeof PERF_TASK_KEYS)[number];

export const PERF_TASK_LABELS: Record<PerfTaskKey, string> = {
  payment_failure_audit_7d: "Payment Failure Audit (7d) + Report + Finance Alert",
  stockout_po_draft_approval:
    "7-Day Stockout + Supplier Comparison + Draft PO + Approval",
  monthly_revenue_worst_products:
    "Monthly Revenue Comparison + 5 Lowest-Performing Products",
  support_high_priority_triage:
    "High-Priority Support Queue Triage & Executive Assignment",
};

export interface ManualBaselineRecord {
  id: string;
  taskKey: PerfTaskKey;
  taskLabel: string;
  organizationId: string;
  recordedBy: string;
  recordedAt: string;
  manualCompletionMs: number;
  manualInteractions: number;
  manualNavTransitions: number;
  manualApiRequests: number;
  notes: string;
}

export interface IntentRunTelemetryRecord {
  id: string;
  workflowId: string;
  workflowCode: string;
  taskKey: PerfTaskKey;
  organizationId: string;
  recordedAt: string;
  intentCompletionMs: number;
  geminiLatencyMs: number;
  planningMs: number;
  executionMs: number;
  verificationMs: number;
  recoveryMs: number;
  approvalWaitMs?: number;
  intentInteractions: number;
  intentNavTransitions: number;
  intentApiRequests: number;
  originalSteps: number;
  optimizedSteps: number;
  estimatedOriginalCost: number;
  estimatedOptimizedCost: number;
  outcome: string;
  blockedUnauthorizedCount: number;
  recoveryAttemptsCount: number;
  fallbackUsed: boolean;
}

interface PerfStorePayload {
  baselines: ManualBaselineRecord[];
  runs: IntentRunTelemetryRecord[];
}

const PERF_STORE_KEY = "perf_lab_store";

export function inferPerfTaskKey(titleOrObjective: string): PerfTaskKey {
  const lower = titleOrObjective.toLowerCase();
  if (
    /\b(stockout|shortage|supplier|purchase\s+order|draft\s+po|inventory)\b/.test(
      lower
    )
  ) {
    return "stockout_po_draft_approval";
  }
  if (/\b(revenue|month|worst-?performing|lowest-?performing)\b/.test(lower)) {
    return "monthly_revenue_worst_products";
  }
  if (/\b(support|ticket|sla|triage)\b/.test(lower)) {
    return "support_high_priority_triage";
  }
  return "payment_failure_audit_7d";
}

async function readPerfStore(organizationId: string): Promise<PerfStorePayload> {
  if (isDatabaseConfigured() && prisma) {
    const row = await prisma.integration.findUnique({
      where: {
        organizationId_key: { organizationId, key: PERF_STORE_KEY },
      },
    });
    const raw = (row?.configJson ?? {}) as Partial<PerfStorePayload>;
    return {
      baselines: Array.isArray(raw.baselines) ? raw.baselines : [],
      runs: Array.isArray(raw.runs) ? raw.runs : [],
    };
  }
  const mem = getMemoryStore() as unknown as {
    perfStoreByOrg?: Record<string, PerfStorePayload>;
  };
  return (
    mem.perfStoreByOrg?.[organizationId] ?? {
      baselines: [],
      runs: [],
    }
  );
}

async function savePerfStore(
  organizationId: string,
  payload: PerfStorePayload
): Promise<void> {
  const trimmed: PerfStorePayload = {
    baselines: payload.baselines.slice(0, 40),
    runs: payload.runs.slice(0, 80),
  };

  if (isDatabaseConfigured() && prisma) {
    await prisma.integration.upsert({
      where: {
        organizationId_key: { organizationId, key: PERF_STORE_KEY },
      },
      update: {
        status: IntegrationStatus.ACTIVE,
        configJson: trimmed as unknown as Prisma.InputJsonValue,
      },
      create: {
        organizationId,
        key: PERF_STORE_KEY,
        name: "Performance Lab Telemetry Store",
        category: "Benchmarking",
        status: IntegrationStatus.ACTIVE,
        configJson: trimmed as unknown as Prisma.InputJsonValue,
      },
    });
    return;
  }
  const mem = getMemoryStore() as unknown as {
    perfStoreByOrg?: Record<string, PerfStorePayload>;
  };
  if (!mem.perfStoreByOrg) mem.perfStoreByOrg = {};
  mem.perfStoreByOrg[organizationId] = trimmed;
}

export async function recordManualBaseline(
  ctx: AuthContext,
  input: {
    taskKey: PerfTaskKey;
    manualCompletionMs: number;
    manualInteractions: number;
    manualNavTransitions: number;
    manualApiRequests: number;
    notes?: string;
  }
): Promise<ManualBaselineRecord> {
  if (input.manualCompletionMs <= 0) {
    throw new Error("Manual baseline duration must be greater than 0 ms.");
  }

  const record: ManualBaselineRecord = {
    id: `mbase_${Date.now()}_${Math.floor(Math.random() * 100)}`,
    taskKey: input.taskKey,
    taskLabel: PERF_TASK_LABELS[input.taskKey],
    organizationId: ctx.organizationId,
    recordedBy: `${ctx.fullName} (${ctx.roleLabel})`,
    recordedAt: new Date().toISOString(),
    manualCompletionMs: Math.round(input.manualCompletionMs),
    manualInteractions: Math.max(1, Math.round(input.manualInteractions)),
    manualNavTransitions: Math.max(0, Math.round(input.manualNavTransitions)),
    manualApiRequests: Math.max(1, Math.round(input.manualApiRequests)),
    notes: input.notes?.trim() || "Measured manual navigation baseline.",
  };

  const store = await readPerfStore(ctx.organizationId);
  // Keep latest manual baseline per task first while keeping history
  store.baselines.unshift(record);
  await savePerfStore(ctx.organizationId, store);

  if (isDatabaseConfigured() && prisma) {
    await prisma.performanceMetric
      .create({
        data: {
          organizationId: ctx.organizationId,
          metricName: `manual_baseline_ms:${input.taskKey}`,
          valueMs: record.manualCompletionMs,
          stepsSaved: 0,
          fallbackUsed: false,
        },
      })
      .catch(() => undefined);
  }

  await writeStructuredAudit(ctx, {
    actionKey: "performance.recordBaseline",
    targetResource: input.taskKey,
    outcome: AuditOutcome.VERIFIED,
    details: `Recorded manual baseline (${record.manualCompletionMs}ms, ${record.manualInteractions} interactions, ${record.manualNavTransitions} transitions).`,
    metadata: { baseline: record },
  });

  return record;
}

export async function recordIntentWorkflowTelemetry(
  ctx: AuthContext,
  input: Omit<IntentRunTelemetryRecord, "id" | "organizationId" | "recordedAt">
): Promise<IntentRunTelemetryRecord> {
  const runRecord: IntentRunTelemetryRecord = {
    ...input,
    id: `irun_${Date.now()}_${Math.floor(Math.random() * 100)}`,
    organizationId: ctx.organizationId,
    recordedAt: new Date().toISOString(),
  };

  const store = await readPerfStore(ctx.organizationId);
  const existingIdx = store.runs.findIndex(
    (r) => r.workflowId === input.workflowId
  );
  if (existingIdx >= 0) {
    store.runs[existingIdx] = runRecord;
  } else {
    store.runs.unshift(runRecord);
  }
  await savePerfStore(ctx.organizationId, store);

  if (isDatabaseConfigured() && prisma) {
    const stepsSaved = Math.max(0, input.originalSteps - input.optimizedSteps);
    const metricsBatch = [
      { metricName: "e2e_intent_ms", valueMs: input.intentCompletionMs },
      { metricName: "gemini_interpret_ms", valueMs: input.geminiLatencyMs },
      { metricName: "planning_ms", valueMs: input.planningMs },
      { metricName: "execution_ms", valueMs: input.executionMs },
      { metricName: "verification_ms", valueMs: input.verificationMs },
      { metricName: "recovery_ms", valueMs: input.recoveryMs },
      ...(typeof input.approvalWaitMs === "number" && input.approvalWaitMs > 0
        ? [{ metricName: "approval_wait_ms", valueMs: input.approvalWaitMs }]
        : []),
    ].filter((m) => m.valueMs >= 0);

    await prisma.performanceMetric
      .createMany({
        data: metricsBatch.map((m) => ({
          organizationId: ctx.organizationId,
          workflowId: input.workflowId,
          metricName: m.metricName,
          valueMs: Math.round(m.valueMs),
          stepsSaved,
          fallbackUsed: input.fallbackUsed,
        })),
      })
      .catch(() => undefined);
  }

  return runRecord;
}

export interface TaskComparisonRow {
  taskKey: PerfTaskKey;
  taskLabel: string;
  baselineRecorded: boolean;
  baselineStatusLabel: string;
  manualBaseline: ManualBaselineRecord | null;
  latestIntentRun: IntentRunTelemetryRecord | null;
  timeImprovementPct: number | null;
  interactionImprovementPct: number | null;
}

/**
 * Computes time & interaction savings ONLY when baseline > 0.
 * Handles negative improvement honestly and never fabricates benchmarks.
 */
export function computeHonestImprovementPct(
  baselineValue: number | null | undefined,
  measuredIntentValue: number | null | undefined
): number | null {
  if (
    typeof baselineValue !== "number" ||
    typeof measuredIntentValue !== "number" ||
    baselineValue <= 0
  ) {
    return null;
  }
  return Number(
    (((baselineValue - measuredIntentValue) / baselineValue) * 100).toFixed(1)
  );
}

export async function getPerformanceLabSnapshot(ctx: AuthContext): Promise<{
  comparisons: TaskComparisonRow[];
  recentRuns: IntentRunTelemetryRecord[];
  metricRowsCount: number;
  aggregateStats: {
    measuredRunsCount: number;
    measuredBaselinesCount: number;
    avgIntentExecutionMs: number | null;
    avgVerificationMs: number | null;
    totalStepsSaved: number;
    recoverySuccessCount: number;
  };
  dataSource: "database" | "local-seeded-fallback";
}> {
  const store = await readPerfStore(ctx.organizationId);
  const metricRowsCount =
    isDatabaseConfigured() && prisma
      ? await prisma.performanceMetric.count({
          where: { organizationId: ctx.organizationId },
        })
      : store.runs.length + store.baselines.length;

  const comparisons: TaskComparisonRow[] = PERF_TASK_KEYS.map((taskKey) => {
    const baseline =
      store.baselines.find((b) => b.taskKey === taskKey) ?? null;
    const latestRun =
      store.runs.find((r) => r.taskKey === taskKey) ?? null;

    const baselineRecorded = Boolean(baseline && baseline.manualCompletionMs > 0);
    // Never treat an incomplete / paused workflow (e.g. AWAITING_APPROVAL) as a faster completed benchmark
    const isCompletedRun = latestRun?.outcome === "COMPLETED";
    const timeImprovementPct = isCompletedRun
      ? computeHonestImprovementPct(
          baseline?.manualCompletionMs,
          latestRun?.intentCompletionMs
        )
      : null;
    const interactionImprovementPct = isCompletedRun
      ? computeHonestImprovementPct(
          baseline?.manualInteractions,
          latestRun?.intentInteractions
        )
      : null;

    return {
      taskKey,
      taskLabel: PERF_TASK_LABELS[taskKey],
      baselineRecorded,
      baselineStatusLabel: baselineRecorded
        ? `Recorded (${baseline!.manualCompletionMs} ms)`
        : "Baseline not recorded",
      manualBaseline: baseline,
      latestIntentRun: latestRun,
      timeImprovementPct,
      interactionImprovementPct,
    };
  });

  const runs = store.runs;
  const avgIntentExecutionMs =
    runs.length > 0
      ? Math.round(
          runs.reduce((s, r) => s + r.intentCompletionMs, 0) / runs.length
        )
      : null;
  const avgVerificationMs =
    runs.length > 0
      ? Math.round(runs.reduce((s, r) => s + r.verificationMs, 0) / runs.length)
      : null;

  return {
    comparisons,
    recentRuns: runs.slice(0, 20),
    metricRowsCount,
    aggregateStats: {
      measuredRunsCount: runs.length,
      measuredBaselinesCount: store.baselines.length,
      avgIntentExecutionMs,
      avgVerificationMs,
      totalStepsSaved: runs.reduce(
        (s, r) => s + Math.max(0, r.originalSteps - r.optimizedSteps),
        0
      ),
      recoverySuccessCount: runs.filter(
        (r) => r.recoveryAttemptsCount > 0 && r.outcome === "COMPLETED"
      ).length,
    },
    dataSource: isDatabaseConfigured() && prisma ? "database" : "local-seeded-fallback",
  };
}

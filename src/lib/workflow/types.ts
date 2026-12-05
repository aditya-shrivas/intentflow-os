import type { ActionRiskLevel, StepStatus, WorkflowStatus } from "@prisma/client";

export interface PlannedWorkflowStep {
  stepKey: string;
  actionId: string;
  label: string;
  params: Record<string, unknown>;
  dependsOn: string[];
  inputRefs: string[]; // e.g. ["step_generate_report.reportId"]
  producesKeys: string[]; // e.g. ["reportId", "reportNumber"]
  expectedEffects: string;
  requiredPermissions: string[];
  riskLevel: ActionRiskLevel;
  approvalRequired: boolean;
  estimatedCostMs: number;
  verificationRequired: boolean;
  isHardConstraint?: boolean;
  orderIndex: number;
}

export interface WorkflowGraphPlan {
  title: string;
  organizationId: string;
  intentId: string | null;
  steps: PlannedWorkflowStep[];
}

export interface OptimizationDecision {
  type:
    | "DUPLICATE_READ_ELIMINATED"
    | "NAVIGATION_PRUNED"
    | "OPERATION_MERGED"
    | "PARALLEL_GROUPED"
    | "CONSTRAINT_PRESERVED";
  stepKey: string;
  actionId: string;
  reason: string;
  costSaved: number;
}

export interface OptimizationResult {
  algorithm: "exact-dijkstra-bounded" | "dependency-heuristic";
  originalCost: number;
  optimizedCost: number;
  costSavingsPct: number;
  estimatedOriginalMs: number;
  estimatedOptimizedMs: number;
  removedSteps: Array<{ stepKey: string; actionId: string; reason: string }>;
  decisions: OptimizationDecision[];
  parallelGroups: string[][];
}

export interface WorkflowExecutionEvent {
  timestamp: string;
  level: "info" | "success" | "warning" | "error";
  stepKey?: string;
  message: string;
}

export interface RecoveryTraceEntry {
  id: string;
  timestamp: string;
  stepKey: string;
  actionKey: string;
  classification: string;
  strategy: string;
  fallbackAction?: string;
  attempt: number;
  simulatedFault: boolean;
  recovered: boolean;
  message: string;
}

export interface PersistedWorkflowView {
  id: string;
  code: string;
  title: string;
  organizationId: string;
  intentId: string | null;
  status: WorkflowStatus;
  originalStepsCount: number;
  optimizedStepsCount: number;
  durationMs: number;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
  originalPlan: WorkflowGraphPlan;
  optimizedPlan: WorkflowGraphPlan;
  optimization: OptimizationResult;
  steps: Array<{
    id: string;
    stepKey: string;
    label: string;
    actionKey: string;
    status: StepStatus;
    durationMs: number;
    errorText: string | null;
    orderIndex: number;
    inputJson: Record<string, unknown> | null;
    outputJson: Record<string, unknown> | null;
    dependsOn: string[];
    riskLevel: string;
    requiredPermissions: string[];
    estimatedCostMs: number;
  }>;
  verifications: Array<{
    id: string;
    stepKey: string | null;
    assertionName: string;
    status: string;
    expectedJson?: Record<string, unknown> | null;
    observedJson?: Record<string, unknown> | null;
    message: string;
    createdAt: string;
  }>;
  events: WorkflowExecutionEvent[];
  recoveryHistory?: RecoveryTraceEntry[];
  checkpointReusedSteps?: string[];
  navigationDirective: {
    route: string;
    filters?: Record<string, unknown>;
    reportId?: string;
    reportNumber?: string;
  } | null;
  diagnostics?: {
    completedOperations: Array<{ stepKey: string; actionKey: string; label: string }>;
    remainingOperations: Array<{
      stepKey: string;
      actionKey: string;
      label: string;
      status: string;
    }>;
    unfinishedOrFailedStep: {
      stepKey: string;
      actionKey: string;
      label: string;
      status: string;
      reason: string;
    } | null;
    pausedForApproval?: boolean;
    canResume: boolean;
    requiredIntervention: string | null;
  };
}

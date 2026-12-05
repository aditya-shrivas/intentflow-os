import { ActionRiskLevel } from "@prisma/client";
import type {
  OptimizationDecision,
  OptimizationResult,
  PlannedWorkflowStep,
  WorkflowGraphPlan,
} from "@/lib/workflow/types";

const MAX_DIJKSTRA_STATES = 64;

export interface StepCostBreakdown {
  userInteractionCost: number;
  latencyCost: number;
  apiCallCost: number;
  redundancyPenalty: number;
  riskCost: number;
  total: number;
}

export function computeStepCost(
  step: PlannedWorkflowStep,
  isDuplicateDomainRead = false
): StepCostBreakdown {
  const userInteractionCost =
    step.actionId === "navigation.applyFilters"
      ? 18
      : step.actionId.startsWith("navigation.")
      ? 6
      : 0;
  const latencyCost = Number((step.estimatedCostMs / 100).toFixed(2));
  const apiCallCost = step.actionId.startsWith("navigation.") ? 1 : 10;
  const redundancyPenalty = isDuplicateDomainRead ? 15 : 0;
  const riskCost =
    step.riskLevel === ActionRiskLevel.APPROVAL_REQUIRED
      ? 12
      : step.riskLevel === ActionRiskLevel.WRITE
      ? 4
      : step.riskLevel === ActionRiskLevel.BLOCKED
      ? 9999
      : 0;

  const total = Number(
    (
      userInteractionCost +
      latencyCost +
      apiCallCost +
      redundancyPenalty +
      riskCost
    ).toFixed(2)
  );

  return {
    userInteractionCost,
    latencyCost,
    apiCallCost,
    redundancyPenalty,
    riskCost,
    total,
  };
}

/**
 * Computes topological levels so independent safe steps can execute in parallel.
 */
export function computeParallelGroups(steps: PlannedWorkflowStep[]): string[][] {
  const stepMap = new Map(steps.map((s) => [s.stepKey, s]));
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();

  for (const step of steps) {
    const validDeps = step.dependsOn.filter((d) => stepMap.has(d));
    inDegree.set(step.stepKey, validDeps.length);
    for (const dep of validDeps) {
      const list = children.get(dep) ?? [];
      list.push(step.stepKey);
      children.set(dep, list);
    }
  }

  const levels: string[][] = [];
  let queue = steps
    .filter((s) => (inDegree.get(s.stepKey) ?? 0) === 0)
    .map((s) => s.stepKey);

  while (queue.length > 0) {
    levels.push(queue);
    const nextQueue: string[] = [];
    for (const key of queue) {
      for (const child of children.get(key) ?? []) {
        const deg = (inDegree.get(child) ?? 0) - 1;
        inDegree.set(child, deg);
        if (deg === 0) nextQueue.push(child);
      }
    }
    queue = nextQueue;
  }

  return levels;
}

/**
 * Exact bounded Dijkstra over application state bitmasks (up to 64 states).
 * Each candidate action moves state from preMask -> preMask | effectMask.
 */
function runBoundedDijkstra(
  candidateSteps: PlannedWorkflowStep[],
  requiredSteps: PlannedWorkflowStep[]
): Set<string> | null {
  if (candidateSteps.length > 10) {
    return null; // Exceeds bounded exact state space; caller uses heuristic optimizer
  }

  // Assign each required predicate bit to an action's domain/role
  const goalActions = new Set(requiredSteps.map((s) => s.stepKey));
  const indexedGoal = Array.from(goalActions);
  if (indexedGoal.length > 6) return null; // 2^6 = 64 states max

  const goalMask = (1 << indexedGoal.length) - 1;
  if (goalMask === 0) return new Set();

  const bitIndex = new Map(indexedGoal.map((k, idx) => [k, idx]));

  const dist = new Map<number, number>([[0, 0]]);
  const parent = new Map<number, { prevState: number; stepKey: string }>();
  const visited = new Set<number>();

  while (visited.size < MAX_DIJKSTRA_STATES) {
    let bestState = -1;
    let bestCost = Infinity;
    for (const [state, cost] of dist.entries()) {
      if (!visited.has(state) && cost < bestCost) {
        bestCost = cost;
        bestState = state;
      }
    }
    if (bestState === -1 || bestState === goalMask) break;
    visited.add(bestState);

    for (const step of candidateSteps) {
      // Check if dependencies satisfied in current state
      let depsReady = true;
      for (const dep of step.dependsOn) {
        const depBit = bitIndex.get(dep);
        if (depBit !== undefined && (bestState & (1 << depBit)) === 0) {
          depsReady = false;
          break;
        }
      }
      if (!depsReady) continue;

      const myBit = bitIndex.get(step.stepKey);
      const nextState = myBit !== undefined ? bestState | (1 << myBit) : bestState;
      if (nextState === bestState) continue; // Zero state progress

      const stepCost = computeStepCost(step).total;
      const alt = bestCost + stepCost;
      if (alt < (dist.get(nextState) ?? Infinity)) {
        dist.set(nextState, alt);
        parent.set(nextState, { prevState: bestState, stepKey: step.stepKey });
      }
    }
  }

  if (!dist.has(goalMask)) return null;

  const chosen = new Set<string>();
  let cur = goalMask;
  while (cur !== 0) {
    const edge = parent.get(cur);
    if (!edge) break;
    chosen.add(edge.stepKey);
    cur = edge.prevState;
  }
  return chosen;
}

export function optimizeWorkflowPlan(
  originalPlan: WorkflowGraphPlan
): {
  optimizedPlan: WorkflowGraphPlan;
  optimization: OptimizationResult;
} {
  const steps = originalPlan.steps;
  const decisions: OptimizationDecision[] = [];
  const removedSteps: OptimizationResult["removedSteps"] = [];

  // Identify hard constraints & non-redundant core steps
  const seenReadDomains = new Set<string>();
  const coreSteps: PlannedWorkflowStep[] = [];

  // Compute total original cost
  const originalCost = Number(
    steps
      .reduce((sum, s) => sum + computeStepCost(s).total, 0)
      .toFixed(2)
  );
  const estimatedOriginalMs = steps.reduce(
    (sum, s) => sum + s.estimatedCostMs,
    0
  );

  // Identify outputs actually referenced by downstream steps
  const referencedStepKeys = new Set<string>();
  for (const step of steps) {
    for (const ref of step.inputRefs) {
      const [srcStep] = ref.split(".");
      if (srcStep) referencedStepKeys.add(srcStep);
    }
  }

  for (const step of steps) {
    // Hard constraint: approvals, verification, and write mutations can NEVER be pruned
    const isHardConstraint =
      step.isHardConstraint ||
      step.approvalRequired ||
      step.verificationRequired ||
      step.riskLevel === ActionRiskLevel.WRITE ||
      step.riskLevel === ActionRiskLevel.APPROVAL_REQUIRED ||
      step.actionId === "reports.verify";

    if (isHardConstraint) {
      coreSteps.push(step);
      if (
        step.approvalRequired ||
        step.actionId === "reports.verify" ||
        step.verificationRequired
      ) {
        decisions.push({
          type: "CONSTRAINT_PRESERVED",
          stepKey: step.stepKey,
          actionId: step.actionId,
          reason:
            "Hard constraint preserved: verification/approval/mutation steps cannot be removed by optimization.",
          costSaved: 0,
        });
      }
      continue;
    }

    // Rule 1: Prune intermediate page-by-page navigation filter hops when backend APIs run directly
    if (step.actionId === "navigation.applyFilters") {
      const cost = computeStepCost(step).total;
      removedSteps.push({
        stepKey: step.stepKey,
        actionId: step.actionId,
        reason:
          "Eliminated intermediate manual UI filter step via direct parameterized backend API call.",
      });
      decisions.push({
        type: "NAVIGATION_PRUNED",
        stepKey: step.stepKey,
        actionId: step.actionId,
        reason:
          "Direct backend query replaces manual filter navigation hop.",
        costSaved: cost,
      });
      continue;
    }

    // Rule 2: Eliminate duplicate read in same domain if output is not specifically referenced
    const readKey = `${step.actionId.split(".")[0]}:${JSON.stringify(step.params)}`;
    const isRedundantPaymentSearch =
      step.actionId === "payments.search" &&
      steps.some((other) => other.actionId === "payments.analyzeFailures") &&
      !referencedStepKeys.has(step.stepKey);

    if (isRedundantPaymentSearch || seenReadDomains.has(readKey)) {
      const cost = computeStepCost(step, true).total;
      removedSteps.push({
        stepKey: step.stepKey,
        actionId: step.actionId,
        reason:
          "Eliminated duplicate read by reusing failure analysis & sample records from payments.analyzeFailures.",
      });
      decisions.push({
        type: "DUPLICATE_READ_ELIMINATED",
        stepKey: step.stepKey,
        actionId: step.actionId,
        reason: "Reused validated results from primary analytical query.",
        costSaved: cost,
      });
      continue;
    }

    seenReadDomains.add(readKey);
    coreSteps.push(step);
  }

  // Run bounded exact Dijkstra over the core steps when state graph is <= 64 states
  const dijkstraSelected = runBoundedDijkstra(steps, coreSteps);
  const algorithm: OptimizationResult["algorithm"] = dijkstraSelected
    ? "exact-dijkstra-bounded"
    : "dependency-heuristic";

  const keptSet = dijkstraSelected ?? new Set(coreSteps.map((s) => s.stepKey));
  const keptStepsRaw = steps.filter((s) => keptSet.has(s.stepKey));

  // Rewire dependencies if a removed step sat between upstream and downstream
  const removedMap = new Map(
    steps.filter((s) => !keptSet.has(s.stepKey)).map((s) => [s.stepKey, s])
  );

  const resolveKeptDeps = (deps: string[], seen = new Set<string>()): string[] => {
    const out: string[] = [];
    for (const d of deps) {
      if (seen.has(d)) continue;
      seen.add(d);
      if (keptSet.has(d)) {
        out.push(d);
      } else {
        const rem = removedMap.get(d);
        if (rem) {
          out.push(...resolveKeptDeps(rem.dependsOn, seen));
        }
      }
    }
    return Array.from(new Set(out));
  };

  const optimizedSteps: PlannedWorkflowStep[] = keptStepsRaw.map((s, idx) => ({
    ...s,
    dependsOn: resolveKeptDeps(s.dependsOn),
    orderIndex: idx,
  }));

  const parallelGroups = computeParallelGroups(optimizedSteps);
  for (const grp of parallelGroups) {
    if (grp.length > 1) {
      decisions.push({
        type: "PARALLEL_GROUPED",
        stepKey: grp.join(" + "),
        actionId: "parallel_stage",
        reason: `Independent steps [${grp.join(", ")}] grouped for concurrent execution.`,
        costSaved: 0,
      });
    }
  }

  const optimizedCost = Number(
    optimizedSteps
      .reduce((sum, s) => sum + computeStepCost(s).total, 0)
      .toFixed(2)
  );

  // Estimated parallelized latency = sum of max(latency) per parallel group
  const stepByKey = new Map(optimizedSteps.map((s) => [s.stepKey, s]));
  const estimatedOptimizedMs = parallelGroups.reduce((total, grp) => {
    const groupMax = Math.max(
      ...grp.map((k) => stepByKey.get(k)?.estimatedCostMs ?? 0)
    );
    return total + groupMax;
  }, 0);

  const costSavingsPct =
    originalCost > 0
      ? Number(
          (((originalCost - optimizedCost) / originalCost) * 100).toFixed(1)
        )
      : 0;

  return {
    optimizedPlan: {
      ...originalPlan,
      steps: optimizedSteps,
    },
    optimization: {
      algorithm,
      originalCost,
      optimizedCost,
      costSavingsPct,
      estimatedOriginalMs,
      estimatedOptimizedMs,
      removedSteps,
      decisions,
      parallelGroups,
    },
  };
}

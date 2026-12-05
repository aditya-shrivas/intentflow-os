import { ActionRiskLevel, AuditOutcome, StepStatus, WorkflowStatus } from "@prisma/client";
import { hasPermission, type AuthContext } from "@/lib/auth/rbac";
import { getActionById } from "@/lib/actions/registry";
import { writeStructuredAudit } from "@/lib/services/audit.service";
import type { ApplicationContext } from "@/lib/intent/context-engine";
import type { StructuredIntent } from "@/lib/intent/intent-engine";
import { resolveRelativeDateInterval } from "@/lib/intent/date-resolver";
import { optimizeWorkflowPlan } from "@/lib/workflow/optimizer";
import type {
  PersistedWorkflowView,
  PlannedWorkflowStep,
  WorkflowGraphPlan,
} from "@/lib/workflow/types";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";

export class WorkflowValidationError extends Error {
  readonly code = "WORKFLOW_VALIDATION_FAILED";
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`Workflow validation failed: ${issues.join("; ")}`);
    this.name = "WorkflowValidationError";
    this.issues = issues;
  }
}

function makeStep(
  partial: Omit<
    PlannedWorkflowStep,
    | "requiredPermissions"
    | "riskLevel"
    | "approvalRequired"
    | "estimatedCostMs"
    | "expectedEffects"
  >
): PlannedWorkflowStep {
  const def = getActionById(partial.actionId);
  return {
    ...partial,
    expectedEffects: def?.expectedEffects ?? "Execute registered capability",
    requiredPermissions: def?.requiredPermissions ?? [],
    riskLevel: def?.riskLevel ?? ActionRiskLevel.READ,
    approvalRequired: def?.approvalRequired ?? false,
    estimatedCostMs: def?.estimatedCostMs ?? 100,
  };
}

/**
 * Generates a candidate workflow DAG (before shortest-path optimization)
 * from a validated StructuredIntent. Never executes anything during planning.
 */
export function buildCandidateWorkflow(
  authCtx: AuthContext,
  intent: StructuredIntent,
  context: ApplicationContext,
  intentId: string | null = null
): WorkflowGraphPlan {
  if (intent.needsClarification || intent.isAmbiguous) {
    throw new WorkflowValidationError([
      intent.clarificationQuestion ||
        "Intent requires clarification before a valid workflow can be planned.",
    ]);
  }

  if (intent.intentCategory === "UNSUPPORTED" || !intent.isFullyActionable) {
    const blockedReasons = intent.requestedOperations
      .filter((o) => !o.supported || !o.authorized)
      .map((o) => o.reason || `Operation '${o.operation}' cannot be executed`);
    throw new WorkflowValidationError(
      blockedReasons.length > 0
        ? blockedReasons
        : [
            intent.unsupportedReason ||
              "Objective contains unsupported or unauthorized operations.",
          ]
    );
  }

  const caps = new Set(intent.requiredCapabilities);
  const steps: PlannedWorkflowStep[] = [];
  const defaultInterval = resolveRelativeDateInterval(
    intent.relativeDateToken ?? "last_7_days"
  );
  const windowDays =
    intent.dateRange?.windowDays ?? defaultInterval.windowDays;
  const fromIso = intent.dateRange?.fromIso ?? defaultInterval.fromIso;
  const toIso = intent.dateRange?.toIso ?? defaultInterval.toIso;
  const minAmountInr = intent.filters?.minAmountInr ?? undefined;

  const isPaymentsFlow =
    intent.businessDomain === "Payments" ||
    caps.has("payments.analyzeFailures") ||
    caps.has("payments.search") ||
    caps.has("payments.calculateFailureRate");

  const isInventoryStockoutFlow =
    intent.businessDomain === "Inventory" ||
    intent.businessDomain === "Purchase Orders" ||
    caps.has("inventory.identifyShortages") ||
    caps.has("inventory.forecastStock");

  const isAnalyticsFlow =
    intent.businessDomain === "Analytics" ||
    caps.has("analytics.compareRevenue") ||
    caps.has("analytics.rankProducts");

  const isSupportFlow =
    intent.businessDomain === "Support" ||
    caps.has("support.searchTickets") ||
    caps.has("support.assignTicket");

  if (isPaymentsFlow) {
    // Include candidate navigation + redundant search so Optimizer can visibly prune them!
    steps.push(
      makeStep({
        stepKey: "step_nav_filters",
        actionId: "navigation.applyFilters",
        label: "Apply Payment Status & Date Filters",
        params: {
          filters: {
            status: "FAILED",
            windowDays,
            ...(minAmountInr ? { minAmountInr } : {}),
          },
        },
        dependsOn: [],
        inputRefs: [],
        producesKeys: ["filters"],
        verificationRequired: false,
        orderIndex: 0,
      })
    );

    steps.push(
      makeStep({
        stepKey: "step_search_payments",
        actionId: "payments.search",
        label: `Search Failed Payments (${windowDays}d)`,
        params: {
          status: "FAILED",
          windowDays,
          fromIso,
          toIso,
          ...(minAmountInr ? { minAmountInr } : {}),
          limit: 100,
        },
        dependsOn: ["step_nav_filters"],
        inputRefs: [],
        producesKeys: ["payments", "count"],
        verificationRequired: false,
        orderIndex: 1,
      })
    );

    steps.push(
      makeStep({
        stepKey: "step_analyze_failures",
        actionId: "payments.analyzeFailures",
        label: `Analyze Failed Payments & Root Causes (${windowDays}d)`,
        params: {
          windowDays,
          fromIso,
          toIso,
          ...(minAmountInr ? { minAmountInr } : {}),
        },
        dependsOn: ["step_nav_filters"],
        inputRefs: [],
        producesKeys: ["analysis", "sampleFailedPayments"],
        verificationRequired: true,
        isHardConstraint: true,
        orderIndex: 2,
      })
    );

    if (
      caps.has("payments.calculateFailureRate") ||
      /\b(failure\s+rate|rate)\b/i.test(intent.originalObjective)
    ) {
      steps.push(
        makeStep({
          stepKey: "step_failure_rate",
          actionId: "payments.calculateFailureRate",
          label: `Calculate Failure Rate (${windowDays}d)`,
          params: { windowDays, fromIso, toIso },
          dependsOn: ["step_nav_filters"],
          inputRefs: [],
          producesKeys: ["failureRatePct"],
          verificationRequired: false,
          orderIndex: 3,
        })
      );
    }

    const wantsReport =
      caps.has("reports.generate") ||
      intent.requestedOperations.some((o) => o.domain === "Reports") ||
      /report/i.test(intent.originalObjective);

    if (wantsReport) {
      steps.push(
        makeStep({
          stepKey: "step_generate_report",
          actionId: "reports.generate",
          label: `Generate ${windowDays}-Day Payment Audit Report`,
          params: {
            category: "PAYMENT_AUDIT",
            windowDays,
            fromIso,
            toIso,
            title: `${windowDays}-Day Failed Payment Root-Cause Report`,
          },
          dependsOn: ["step_analyze_failures"],
          inputRefs: [],
          producesKeys: ["reportId", "reportNumber", "report"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );

      steps.push(
        makeStep({
          stepKey: "step_verify_report",
          actionId: "reports.verify",
          label: "Independently Verify Report Totals & Causes",
          params: {
            reportId: "{{step_generate_report.reportId}}",
          },
          dependsOn: ["step_generate_report"],
          inputRefs: ["step_generate_report.reportId"],
          producesKeys: ["verified", "totalsMatched", "reportNumber"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );
    }

    const notifyOp = intent.requestedOperations.find(
      (o) => o.mappedCapability === "notifications.notifyDepartment"
    );
    if (caps.has("notifications.notifyDepartment") || notifyOp) {
      const dept = notifyOp?.targetAudience || "Finance";
      const reportDep = wantsReport
        ? "step_verify_report"
        : "step_analyze_failures";
      steps.push(
        makeStep({
          stepKey: "step_notify_department",
          actionId: "notifications.notifyDepartment",
          label: `Notify ${dept} Department (In-App)`,
          params: {
            department: dept,
            title: `${windowDays}-Day Failed Payment Audit Ready`,
            message: wantsReport
              ? "Verified payment failure root-cause report is ready for review."
              : "Failed payment root-cause analysis completed.",
            ...(wantsReport
              ? {
                  reportId: "{{step_generate_report.reportId}}",
                  reportNumber: "{{step_generate_report.reportNumber}}",
                  href: "/reports",
                }
              : { href: "/payments" }),
            severity: "WARNING",
          },
          dependsOn: [reportDep],
          inputRefs: wantsReport
            ? [
                "step_generate_report.reportId",
                "step_generate_report.reportNumber",
              ]
            : [],
          producesKeys: ["notification", "audience"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );
    }

    const finalDep = steps[steps.length - 1]?.stepKey ?? "step_analyze_failures";
    steps.push(
      makeStep({
        stepKey: "step_open_workspace",
        actionId: "navigation.openWorkspace",
        label: wantsReport ? "Open Reports Workspace" : "Open Payments Workspace",
        params: { route: wantsReport ? "/reports" : "/payments" },
        dependsOn: [finalDep],
        inputRefs: [],
        producesKeys: ["route"],
        verificationRequired: false,
        isHardConstraint: true,
        orderIndex: steps.length,
      })
    );
  } else if (isInventoryStockoutFlow) {
    if (
      intent.intentCategory === "COMPARISON" &&
      intent.selectedRecordIds.length > 0
    ) {
      steps.push(
        makeStep({
          stepKey: "step_select_records",
          actionId: "navigation.selectRecords",
          label: `Select ${intent.selectedRecordIds.length} Inventory SKUs`,
          params: { recordIds: intent.selectedRecordIds },
          dependsOn: [],
          inputRefs: [],
          producesKeys: ["recordIds"],
          verificationRequired: false,
          orderIndex: 0,
        })
      );
      steps.push(
        makeStep({
          stepKey: "step_compare_stock",
          actionId: "inventory.getStock",
          label: "Fetch Selected SKU Metrics & Costs",
          params: { productIds: intent.selectedRecordIds },
          dependsOn: ["step_select_records"],
          inputRefs: [],
          producesKeys: ["items"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: 1,
        })
      );
      steps.push(
        makeStep({
          stepKey: "step_open_workspace",
          actionId: "navigation.openWorkspace",
          label: "Open Dynamic Comparison Workspace",
          params: { route: "/workspace" },
          dependsOn: ["step_compare_stock"],
          inputRefs: [],
          producesKeys: ["route"],
          verificationRequired: false,
          isHardConstraint: true,
          orderIndex: 2,
        })
      );
    } else {
      const horizon = intent.filters?.maxDaysUntilStockout ?? windowDays ?? 7;
      const lowerObjective = intent.originalObjective.toLowerCase();
      const wantsSubmitExplicit =
        /\b(submit\s+(?:the\s+|a\s+)?(?:draft\s+)?(?:purchase\s+order|po)|dispatch\s+(?:the\s+)?(?:purchase\s+order|po)|send\s+(?:the\s+)?(?:purchase\s+order|po)\s+to\s+(?:the\s+)?supplier|place\s+(?:the\s+)?(?:purchase\s+order|po))\b/i.test(
          lowerObjective
        );
      const wantsPO =
        wantsSubmitExplicit ||
        caps.has("purchaseOrders.createDraft") ||
        caps.has("purchaseOrders.requestApproval") ||
        caps.has("purchaseOrders.approveDraft") ||
        caps.has("purchaseOrders.submit") ||
        /\b(purchase\s+order|draft\s+po|\bpo\b|reorder|replenish|manager\s+approval|request\s+approval)\b/i.test(
          lowerObjective
        );
      const wantsApproval =
        wantsSubmitExplicit ||
        caps.has("purchaseOrders.requestApproval") ||
        caps.has("purchaseOrders.approveDraft") ||
        /\b(approval|approve)\b/i.test(lowerObjective);

      if (wantsPO) {
        steps.push(
          makeStep({
            stepKey: "step_nav_filters",
            actionId: "navigation.applyFilters",
            label: `Apply ${horizon}-Day Stockout Filter`,
            params: { filters: { maxDaysUntilStockout: horizon, horizonDays: horizon } },
            dependsOn: [],
            inputRefs: [],
            producesKeys: ["filters"],
            verificationRequired: false,
            orderIndex: 0,
          })
        );
      }

      steps.push(
        makeStep({
          stepKey: "step_identify_shortages",
          actionId: "inventory.identifyShortages",
          label: `Identify SKUs Running Out Within ${horizon}d`,
          params: { maxDaysUntilStockout: horizon },
          dependsOn: wantsPO ? ["step_nav_filters"] : [],
          inputRefs: [],
          producesKeys: ["shortages", "shortageCount", "shortageProductIds"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );
      steps.push(
        makeStep({
          stepKey: "step_compare_suppliers",
          actionId: "suppliers.compare",
          label: "Compare Eligible Suppliers for Shortage SKUs",
          params: {
            productIds: "{{step_identify_shortages.shortageProductIds}}",
            topN: 15,
          },
          dependsOn: ["step_identify_shortages"],
          inputRefs: ["step_identify_shortages.shortageProductIds"],
          producesKeys: ["rankedSuppliers", "eligibleMappings", "uncoveredProductIds"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );

      if (wantsPO) {
        steps.push(
          makeStep({
            stepKey: "step_create_po_draft",
            actionId: "purchaseOrders.createDraft",
            label: "Create Grouped Draft Purchase Order(s)",
            params: {
              autoResolveShortages: true,
              maxDaysUntilStockout: horizon,
            },
            dependsOn: ["step_identify_shortages", "step_compare_suppliers"],
            inputRefs: [],
            producesKeys: [
              "purchaseOrderId",
              "purchaseOrderIds",
              "poNumber",
              "poNumbers",
              "totalPaise",
              "supplierId",
              "supplierName",
              "purchaseOrder",
              "purchaseOrders",
            ],
            verificationRequired: true,
            isHardConstraint: true,
            orderIndex: steps.length,
          })
        );

        if (wantsApproval) {
          const gatedStepKey = wantsSubmitExplicit
            ? "step_submit_po"
            : "step_finalize_approval";
          const targetActionKey = wantsSubmitExplicit
            ? "purchaseOrders.submit"
            : "purchaseOrders.approveDraft";

          steps.push(
            makeStep({
              stepKey: "step_request_po_approval",
              actionId: "purchaseOrders.requestApproval",
              label: "Request Manager Approval + What-If Preview",
              params: {
                purchaseOrderId: "{{step_create_po_draft.purchaseOrderId}}",
                purchaseOrderIds: "{{step_create_po_draft.purchaseOrderIds}}",
                targetActionKey,
                stepKey: gatedStepKey,
                whatIfSummary: wantsSubmitExplicit
                  ? "Authorize and submit grouped replenishment purchase order(s) to contracted supplier(s)."
                  : "Authorize grouped replenishment purchase order draft(s) for APPROVED preservation (not auto-submitted).",
              },
              dependsOn: ["step_create_po_draft"],
              inputRefs: [
                "step_create_po_draft.purchaseOrderId",
                "step_create_po_draft.purchaseOrderIds",
              ],
              producesKeys: [
                "approvalId",
                "status",
                "whatIfPreview",
                "parameterHash",
                "purchaseOrderIds",
              ],
              verificationRequired: true,
              isHardConstraint: true,
              orderIndex: steps.length,
            })
          );
        }
      }

      if (caps.has("reports.generate") || /report/i.test(intent.originalObjective)) {
        steps.push(
          makeStep({
            stepKey: "step_generate_stock_report",
            actionId: "reports.generate",
            label: `Generate ${horizon}-Day Stockout Report`,
            params: { category: "INVENTORY_FORECAST", windowDays: horizon },
            dependsOn: ["step_identify_shortages"],
            inputRefs: [],
            producesKeys: ["reportId", "reportNumber"],
            verificationRequired: true,
            isHardConstraint: true,
            orderIndex: steps.length,
          })
        );
      }

      const openDep = wantsPO
        ? wantsApproval
          ? "step_request_po_approval"
          : "step_create_po_draft"
        : "step_compare_suppliers";
      steps.push(
        makeStep({
          stepKey: "step_open_inventory",
          actionId: "navigation.openWorkspace",
          label: wantsPO
            ? "Open Dynamic Inventory & PO Workspace"
            : "Open Inventory Forecast View",
          params: { route: wantsPO ? "/workspace" : "/inventory" },
          dependsOn: [openDep],
          inputRefs: [],
          producesKeys: ["route"],
          verificationRequired: false,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );

      if (wantsPO && wantsApproval) {
        if (wantsSubmitExplicit) {
          steps.push(
            makeStep({
              stepKey: "step_submit_po",
              actionId: "purchaseOrders.submit",
              label: "Submit Purchase Order(s) (Manager Approval Gate)",
              params: {
                purchaseOrderId: "{{step_create_po_draft.purchaseOrderId}}",
                purchaseOrderIds: "{{step_create_po_draft.purchaseOrderIds}}",
              },
              dependsOn: ["step_request_po_approval", "step_open_inventory"],
              inputRefs: [
                "step_create_po_draft.purchaseOrderId",
                "step_create_po_draft.purchaseOrderIds",
              ],
              producesKeys: ["purchaseOrder", "purchaseOrders"],
              verificationRequired: true,
              isHardConstraint: true,
              orderIndex: steps.length,
            })
          );
        } else {
          steps.push(
            makeStep({
              stepKey: "step_finalize_approval",
              actionId: "purchaseOrders.approveDraft",
              label: "Verify Manager Approval & Preserve Draft PO(s)",
              params: {
                purchaseOrderId: "{{step_create_po_draft.purchaseOrderId}}",
                purchaseOrderIds: "{{step_create_po_draft.purchaseOrderIds}}",
              },
              dependsOn: ["step_request_po_approval", "step_open_inventory"],
              inputRefs: [
                "step_create_po_draft.purchaseOrderId",
                "step_create_po_draft.purchaseOrderIds",
              ],
              producesKeys: ["purchaseOrder", "purchaseOrders"],
              verificationRequired: true,
              isHardConstraint: true,
              orderIndex: steps.length,
            })
          );
        }
      }
    }
  } else if (isAnalyticsFlow) {
    steps.push(
      makeStep({
        stepKey: "step_compare_revenue",
        actionId: "analytics.compareRevenue",
        label: "Compare Current Month vs Last Month Revenue",
        params: { windowDays: 30 },
        dependsOn: [],
        inputRefs: [],
        producesKeys: ["currentRevenuePaise", "previousRevenuePaise", "deltaPct"],
        verificationRequired: true,
        isHardConstraint: true,
        orderIndex: 0,
      })
    );
    steps.push(
      makeStep({
        stepKey: "step_rank_products",
        actionId: "analytics.rankProducts",
        label: "Identify 5 Worst-Performing Products",
        params: { order: "asc", limit: 5, windowDays: 30 },
        dependsOn: [],
        inputRefs: [],
        producesKeys: ["products"],
        verificationRequired: true,
        isHardConstraint: true,
        orderIndex: 1,
      })
    );
    if (caps.has("reports.generate") || /report/i.test(intent.originalObjective)) {
      steps.push(
        makeStep({
          stepKey: "step_revenue_report",
          actionId: "reports.generate",
          label: "Generate Revenue Comparison Report",
          params: { category: "REVENUE_COMPARISON", windowDays: 30 },
          dependsOn: ["step_compare_revenue", "step_rank_products"],
          inputRefs: [],
          producesKeys: ["reportId", "reportNumber"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: 2,
        })
      );
    }
    const revOpenDep = steps.some((s) => s.stepKey === "step_revenue_report")
      ? ["step_revenue_report"]
      : ["step_compare_revenue", "step_rank_products"];
    steps.push(
      makeStep({
        stepKey: "step_open_reports",
        actionId: "navigation.openWorkspace",
        label: "Open Analytics Workspace",
        params: { route: "/workspace" },
        dependsOn: revOpenDep,
        inputRefs: [],
        producesKeys: ["route"],
        verificationRequired: false,
        isHardConstraint: true,
        orderIndex: steps.length,
      })
    );
  } else if (isSupportFlow) {
    steps.push(
      makeStep({
        stepKey: "step_search_tickets",
        actionId: "support.searchTickets",
        label: "Search Unresolved High-Priority Tickets",
        params: { filter: "OPEN", priority: "HIGH" },
        dependsOn: [],
        inputRefs: [],
        producesKeys: ["tickets", "count"],
        verificationRequired: false,
        isHardConstraint: true,
        orderIndex: 0,
      })
    );
    if (
      caps.has("support.assignTicket") ||
      /\b(assign|triage|delegate)\b/i.test(intent.originalObjective)
    ) {
      steps.push(
        makeStep({
          stepKey: "step_assign_tickets",
          actionId: "support.assignTicket",
          label: "Assign High-Priority Unresolved Tickets",
          params: { autoAssignHighPriority: true, maxCount: 3 },
          dependsOn: ["step_search_tickets"],
          inputRefs: [],
          producesKeys: ["assignedTickets", "assignedCount"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );
    }
    if (caps.has("reports.generate") || /report/i.test(intent.originalObjective)) {
      steps.push(
        makeStep({
          stepKey: "step_ticket_report",
          actionId: "reports.generate",
          label: "Generate High-Priority Support Report",
          params: { category: "OPERATIONS", windowDays: 7 },
          dependsOn: [steps[steps.length - 1].stepKey],
          inputRefs: [],
          producesKeys: ["reportId", "reportNumber"],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: steps.length,
        })
      );
    }
    steps.push(
      makeStep({
        stepKey: "step_open_tickets",
        actionId: "navigation.openWorkspace",
        label: "Open Support Operations Workspace",
        params: { route: "/workspace" },
        dependsOn: [steps[steps.length - 1].stepKey],
        inputRefs: [],
        producesKeys: ["route"],
        verificationRequired: false,
        isHardConstraint: true,
        orderIndex: steps.length,
      })
    );
  } else {
    // Fallback generic mapping over discovered capabilities
    let prevKey: string | null = null;
    intent.requiredCapabilities.forEach((capId, idx) => {
      const stepKey = `step_${idx + 1}`;
      steps.push(
        makeStep({
          stepKey,
          actionId: capId,
          label: capId,
          params: {},
          dependsOn: prevKey ? [prevKey] : [],
          inputRefs: [],
          producesKeys: [],
          verificationRequired: true,
          isHardConstraint: true,
          orderIndex: idx,
        })
      );
      prevKey = stepKey;
    });
  }

  return {
    title: `${intent.businessDomain}: ${intent.requestedOperation}`.slice(0, 120),
    organizationId: authCtx.organizationId,
    intentId: intentId ?? context.previousIntent?.id ?? null,
    steps,
  };
}

/**
 * Validates every generated workflow DAG before optimization or execution.
 * Rejects unknown actions, cycles, invalid parameters, unresolved refs,
 * unauthorized actions, and cross-tenant references.
 */
export function validateWorkflowGraph(
  authCtx: AuthContext,
  plan: WorkflowGraphPlan
): { valid: boolean; issues: string[] } {
  const issues: string[] = [];

  if (plan.organizationId !== authCtx.organizationId) {
    issues.push(
      `Cross-tenant reference detected: workflow org ${plan.organizationId} !== user org ${authCtx.organizationId}.`
    );
  }

  if (plan.steps.length === 0) {
    issues.push("Workflow contains zero executable steps.");
  }

  const stepMap = new Map<string, PlannedWorkflowStep>();
  for (const step of plan.steps) {
    if (stepMap.has(step.stepKey)) {
      issues.push(`Duplicate stepKey detected: ${step.stepKey}.`);
    }
    stepMap.set(step.stepKey, step);

    // 1. Registered & executable action check
    const def = getActionById(step.actionId);
    if (!def) {
      issues.push(`Unknown action '${step.actionId}' in step '${step.stepKey}'.`);
      continue;
    }
    if (!def.implemented || !def.executable) {
      issues.push(
        `Action '${step.actionId}' in step '${step.stepKey}' is blocked or unavailable (${def.unavailableReason || "not executable"}).`
      );
      continue;
    }

    // 2. Server-side RBAC check
    const missingPerms = def.requiredPermissions.filter(
      (perm) => !hasPermission(authCtx.role, perm)
    );
    if (missingPerms.length > 0) {
      issues.push(
        `Unauthorized action '${step.actionId}' for role '${authCtx.roleLabel}': missing [${missingPerms.join(", ")}].`
      );
    }

    // 3. Static parameter validation (replacing {{step.field}} placeholders with sample string or array)
    const sampleParams: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(step.params)) {
      if (typeof v === "string" && /^\{\{(.+)\}\}$/.test(v)) {
        const refPath = v.slice(2, -2).trim();
        const isArrayRef =
          k.endsWith("Ids") ||
          k === "items" ||
          refPath.endsWith("Ids") ||
          refPath.endsWith(".items");
        sampleParams[k] = isArrayRef ? ["placeholder_ref"] : "placeholder_ref";
      } else {
        sampleParams[k] = v;
      }
    }
    const parsed = def.inputSchema.safeParse(sampleParams);
    if (!parsed.success) {
      issues.push(
        `Invalid parameters for '${step.actionId}' in '${step.stepKey}': ${parsed.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join(", ")}`
      );
    }
  }

  // 4. Dependency & topological cycle check (Kahn's algorithm)
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const step of plan.steps) {
    inDegree.set(step.stepKey, step.dependsOn.length);
    for (const dep of step.dependsOn) {
      if (!stepMap.has(dep)) {
        issues.push(
          `Step '${step.stepKey}' depends on unknown step '${dep}'.`
        );
      } else {
        const list = adj.get(dep) ?? [];
        list.push(step.stepKey);
        adj.set(dep, list);
      }
    }
  }

  const queue = plan.steps
    .filter((s) => (inDegree.get(s.stepKey) ?? 0) === 0)
    .map((s) => s.stepKey);
  let visited = 0;
  const orderPosition = new Map<string, number>();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    orderPosition.set(cur, visited);
    visited += 1;
    for (const next of adj.get(cur) ?? []) {
      const deg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  if (visited !== plan.steps.length) {
    issues.push("Circular dependency detected in workflow DAG.");
  }

  // 5. Output reference resolution check (must reference an ancestor step)
  const getAncestors = (key: string, acc = new Set<string>()): Set<string> => {
    const s = stepMap.get(key);
    if (!s) return acc;
    for (const d of s.dependsOn) {
      if (!acc.has(d)) {
        acc.add(d);
        getAncestors(d, acc);
      }
    }
    return acc;
  };

  for (const step of plan.steps) {
    const ancestors = getAncestors(step.stepKey);
    const paramRefs = Object.values(step.params)
      .filter((v): v is string => typeof v === "string")
      .flatMap((v) => {
        const matches = v.match(/\{\{([^}]+)\}\}/g) ?? [];
        return matches.map((m) => m.slice(2, -2).trim());
      });

    for (const ref of [...step.inputRefs, ...paramRefs]) {
      const [refStep, refField] = ref.split(".");
      if (!refStep || !refField || !stepMap.has(refStep)) {
        issues.push(
          `Unresolved output reference '{{${ref}}}' in step '${step.stepKey}'.`
        );
      } else if (!ancestors.has(refStep)) {
        issues.push(
          `Step '${step.stepKey}' references '{{${ref}}}' from non-ancestor step '${refStep}'.`
        );
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

export async function planAndPersistWorkflow(
  authCtx: AuthContext,
  params: {
    intentId?: string | null;
    structuredIntent: StructuredIntent;
    context: ApplicationContext;
  }
): Promise<PersistedWorkflowView> {
  const planStartedAt = Date.now();
  const originalPlan = buildCandidateWorkflow(
    authCtx,
    params.structuredIntent,
    params.context,
    params.intentId ?? null
  );

  const originalCheck = validateWorkflowGraph(authCtx, originalPlan);
  if (!originalCheck.valid) {
    throw new WorkflowValidationError(originalCheck.issues);
  }

  const { optimizedPlan, optimization } = optimizeWorkflowPlan(originalPlan);
  const optimizedCheck = validateWorkflowGraph(authCtx, optimizedPlan);
  if (!optimizedCheck.valid) {
    throw new WorkflowValidationError(optimizedCheck.issues);
  }

  const code = `WF-${Math.floor(1000 + Math.random() * 8999)}`;
  const nowIso = new Date().toISOString();
  const initialEvents = [
    {
      timestamp: nowIso,
      level: "info" as const,
      message: `Planned & validated ${originalPlan.steps.length} candidate steps; optimized to ${optimizedPlan.steps.length} steps via ${optimization.algorithm}.`,
    },
  ];

  if (isDatabaseConfigured() && prisma) {
    const created = await prisma.workflow.create({
      data: {
        organizationId: authCtx.organizationId,
        intentId: params.intentId ?? null,
        code,
        title: optimizedPlan.title,
        status: WorkflowStatus.PLANNED,
        originalSteps: originalPlan.steps.length,
        optimizedSteps: optimizedPlan.steps.length,
        durationMs: 0,
        verified: false,
      },
    });

    const createdSteps = [];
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
        },
      });
      stepIdByKey.set(s.stepKey, row.id);
      createdSteps.push(row);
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
        organizationId: authCtx.organizationId,
        workflowId: created.id,
        stepKey: "__PLAN__",
        idempotencyKey: `${created.id}:__PLAN__`,
        stateJson: {
          originalPlan,
          optimizedPlan,
          optimization,
          events: initialEvents,
          navigationDirective: null,
        } as unknown as object,
      },
    });

    await prisma.performanceMetric.create({
      data: {
        organizationId: authCtx.organizationId,
        workflowId: created.id,
        metricName: "workflow_optimization",
        valueMs: optimization.estimatedOptimizedMs,
        stepsSaved: Math.max(
          0,
          originalPlan.steps.length - optimizedPlan.steps.length
        ),
        fallbackUsed: false,
      },
    });

    if (params.intentId) {
      await prisma.intent
        .updateMany({
          where: {
            id: params.intentId,
            organizationId: authCtx.organizationId,
          },
          data: { status: "PLANNED" },
        })
        .catch(() => undefined);
    }

    const planningLatencyMs = Date.now() - planStartedAt;
    await writeStructuredAudit(authCtx, {
      actionKey: "workflow.plan",
      workflowId: created.id,
      targetResource: created.code,
      outcome: AuditOutcome.VERIFIED,
      details: `Planned workflow ${created.code} (${originalPlan.steps.length} -> ${optimizedPlan.steps.length} steps via ${optimization.algorithm}, cost ${optimization.originalCost} -> ${optimization.optimizedCost}, ${planningLatencyMs}ms).`,
      metadata: {
        intentId: params.intentId ?? null,
        planningLatencyMs,
        originalSteps: originalPlan.steps.map((s) => s.actionId),
        optimizedSteps: optimizedPlan.steps.map((s) => s.actionId),
        decisions: optimization.decisions,
        estimatedOriginalCost: optimization.originalCost,
        estimatedOptimizedCost: optimization.optimizedCost,
      },
    });

    return {
      id: created.id,
      code: created.code,
      title: created.title,
      organizationId: created.organizationId,
      intentId: created.intentId,
      status: created.status,
      originalStepsCount: created.originalSteps,
      optimizedStepsCount: created.optimizedSteps,
      durationMs: created.durationMs,
      verified: created.verified,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      originalPlan,
      optimizedPlan,
      optimization,
      steps: createdSteps.map((row, idx) => {
        const meta = optimizedPlan.steps[idx];
        return {
          id: row.id,
          stepKey: row.stepKey,
          label: row.label,
          actionKey: row.actionKey,
          status: row.status,
          durationMs: row.durationMs,
          errorText: row.errorText,
          orderIndex: row.orderIndex,
          inputJson: (row.inputJson as Record<string, unknown>) ?? null,
          outputJson: null,
          dependsOn: meta.dependsOn,
          riskLevel: meta.riskLevel,
          requiredPermissions: meta.requiredPermissions,
          estimatedCostMs: meta.estimatedCostMs,
        };
      }),
      verifications: [],
      events: initialEvents,
      navigationDirective: null,
    };
  }

  // Fallback memory store when DB isn't configured
  const mem = getMemoryStore() as unknown as {
    workflows?: PersistedWorkflowView[];
  };
  if (!mem.workflows) mem.workflows = [];

  const view: PersistedWorkflowView = {
    id: `wf_${Date.now()}`,
    code,
    title: optimizedPlan.title,
    organizationId: authCtx.organizationId,
    intentId: params.intentId ?? null,
    status: WorkflowStatus.PLANNED,
    originalStepsCount: originalPlan.steps.length,
    optimizedStepsCount: optimizedPlan.steps.length,
    durationMs: 0,
    verified: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    originalPlan,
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

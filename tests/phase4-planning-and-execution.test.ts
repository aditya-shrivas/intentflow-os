import { describe, expect, it } from "vitest";
import { ActionRiskLevel, Role, WorkflowStatus } from "@prisma/client";
import {
  inferRelativeRangeFromText,
  resolveRelativeDateInterval,
} from "@/lib/intent/date-resolver";
import { interpretAndPersistIntent } from "@/lib/intent/intent-engine";
import { buildApplicationContext } from "@/lib/intent/context-engine";
import type { AiProvider } from "@/lib/ai/gemini-provider";
import {
  buildCandidateWorkflow,
  planAndPersistWorkflow,
  validateWorkflowGraph,
} from "@/lib/workflow/planner";
import { optimizeWorkflowPlan } from "@/lib/workflow/optimizer";
import {
  cancelWorkflow,
  executeWorkflow,
  getPersistedWorkflow,
} from "@/lib/workflow/engine";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/rbac";

const managerCtx: AuthContext = {
  userId: "usr_ananya_mgr",
  email: "ananya.rao@bharatmart.in",
  fullName: "Ananya Rao",
  organizationId: "org_bharatmart",
  organizationName: "BharatMart Retail Pvt. Ltd.",
  role: Role.MANAGER,
  roleLabel: "Manager",
  authMode: "local-session",
  dataSource: isDatabaseConfigured() ? "database" : "local-seeded-fallback",
  memberships: [],
};

const viewerCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_priya_viewer",
  email: "priya.sharma@bharatmart.in",
  fullName: "Priya Sharma",
  role: Role.VIEWER,
  roleLabel: "Viewer",
};

const deccanCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_siddharth_deccan",
  email: "siddharth.kulkarni@deccansupply.in",
  fullName: "Siddharth Kulkarni",
  organizationId: "org_deccan_supply",
  organizationName: "Deccan Industrial Supply Co.",
};

describe("Relative Date Resolution (Asia/Kolkata)", () => {
  it("resolves today, last_7_days, this_month, last_month, and next_7_days across month/year boundaries", () => {
    // Jan 1, 2026 02:00 IST (Dec 31, 2025 20:30 UTC) -> should still be Jan 1 in Asia/Kolkata, last_month = Dec 2025!
    const jan1Ist = new Date("2025-12-31T20:30:00.000Z");
    const lastMonth = resolveRelativeDateInterval("last_month", {
      referenceDate: jan1Ist,
      timeZone: "Asia/Kolkata",
    });
    expect(lastMonth.label).toContain("2025-12");
    expect(lastMonth.windowDays).toBe(31);
    expect(lastMonth.fromIso).toBe("2025-11-30T18:30:00.000Z");
    expect(lastMonth.toIso).toBe("2025-12-31T18:29:59.999Z");

    const thisMonth = resolveRelativeDateInterval("this_month", {
      referenceDate: jan1Ist,
      timeZone: "Asia/Kolkata",
    });
    expect(thisMonth.label).toContain("2026-01");

    const last7 = resolveRelativeDateInterval("last_7_days", {
      referenceDate: new Date("2026-12-03T12:00:00.000Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(last7.windowDays).toBe(7);

    const next7 = resolveRelativeDateInterval("next_7_days", {
      referenceDate: new Date("2026-12-03T12:00:00.000Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(next7.windowDays).toBe(7);
    expect(new Date(next7.toIso).getTime()).toBeGreaterThan(
      new Date(next7.fromIso).getTime()
    );

    expect(inferRelativeRangeFromText("failed payments from the last seven days")).toBe(
      "last_7_days"
    );
    expect(inferRelativeRangeFromText("expected to run out within 7 days")).toBe(
      "next_7_days"
    );
    expect(inferRelativeRangeFromText("compare this month vs last month")).toBe(
      "last_month"
    );
  });
});

describe("Phase 3 Corrections: Compound Operations & Context Validation", () => {
  it("preserves all operations including notifyDepartment and rejects missing selected products", async () => {
    const compoundMock: AiProvider = {
      async generateStructuredJson({ schema }) {
        const parsed = schema.parse({
          originalObjective:
            "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.",
          intentCategory: "REPORTING",
          businessDomain: "Payments",
          entities: [{ type: "department", value: "Finance", label: "Finance" }],
          relativeDateToken: "last_7_days",
          dateRange: null,
          filters: { status: "FAILED" },
          selectedRecordIds: [],
          requestedOperation: "Analyze failed payments, generate report, notify Finance",
          requestedOperations: [
            {
              operation: "Analyze failed payments and common causes",
              domain: "Payments",
              mappedCapability: "payments.analyzeFailures",
              supported: true,
              authorized: true,
            },
            {
              operation: "Generate payment audit report",
              domain: "Reports",
              mappedCapability: "reports.generate",
              supported: true,
              authorized: true,
            },
            {
              operation: "Notify Finance Department",
              domain: "Notifications",
              mappedCapability: "notifications.notifyDepartment",
              targetAudience: "Finance",
              supported: true,
              authorized: true,
            },
          ],
          expectedOutcome: "Verified payment audit report & Finance notification",
          requiredCapabilities: [
            "payments.analyzeFailures",
            "reports.generate",
            "notifications.notifyDepartment",
          ],
          missingInformation: [],
          isAmbiguous: false,
          needsClarification: false,
          clarificationQuestion: null,
          unsupportedReason: null,
          isFullyActionable: true,
          hasPartialOrBlockedOperations: false,
          confidence: 0.98,
          uncertaintyNotes: null,
        });
        return {
          data: parsed,
          model: "gemini-mock",
          latencyMs: 10,
          provider: "google-gemini",
        };
      },
    };

    const res = await interpretAndPersistIntent(managerCtx, {
      objective:
        "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.",
      provider: compoundMock,
    });

    expect(res.structuredIntent.isFullyActionable).toBe(true);
    expect(res.structuredIntent.requiredCapabilities).toContain(
      "notifications.notifyDepartment"
    );
    expect(res.structuredIntent.dateRange?.timezone).toBe("Asia/Kolkata");

    // Missing selected products must force clarification
    const compareMock: AiProvider = {
      async generateStructuredJson({ schema }) {
        return {
          data: schema.parse({
            originalObjective: "Compare these selected products.",
            intentCategory: "COMPARISON",
            businessDomain: "Inventory",
            entities: [],
            dateRange: null,
            filters: {},
            selectedRecordIds: [],
            requestedOperation: "Compare selected products",
            requestedOperations: [],
            expectedOutcome: "Product comparison",
            requiredCapabilities: ["inventory.getStock"],
            missingInformation: [],
            isAmbiguous: false,
            needsClarification: false,
            clarificationQuestion: null,
            unsupportedReason: null,
            isFullyActionable: true,
            hasPartialOrBlockedOperations: false,
            confidence: 0.9,
            uncertaintyNotes: null,
          }),
          model: "gemini-mock",
          latencyMs: 10,
          provider: "google-gemini",
        };
      },
    };

    const missingSel = await interpretAndPersistIntent(managerCtx, {
      objective: "Compare these selected products.",
      clientContext: { currentRoute: "/inventory", selectedRecordIds: [] },
      provider: compareMock,
    });
    expect(missingSel.structuredIntent.needsClarification).toBe(true);
    expect(missingSel.intentRecord.status).toBe("CLARIFICATION_REQUIRED");
  });
});

describe("Workflow Validation & Bounded Dijkstra Optimization", () => {
  it("rejects unknown actions, circular dependencies, unauthorized roles, and cross-tenant workflows", () => {
    const unknownPlan = {
      title: "Bad Unknown",
      organizationId: managerCtx.organizationId,
      intentId: null,
      steps: [
        {
          stepKey: "s1",
          actionId: "sql.executeArbitrary",
          label: "Bad",
          params: {},
          dependsOn: [],
          inputRefs: [],
          producesKeys: [],
          expectedEffects: "",
          requiredPermissions: [],
          riskLevel: ActionRiskLevel.BLOCKED,
          approvalRequired: false,
          estimatedCostMs: 10,
          verificationRequired: false,
          orderIndex: 0,
        },
      ],
    };
    const unknownCheck = validateWorkflowGraph(managerCtx, unknownPlan);
    expect(unknownCheck.valid).toBe(false);

    const cyclicPlan = {
      title: "Cycle",
      organizationId: managerCtx.organizationId,
      intentId: null,
      steps: [
        {
          stepKey: "a",
          actionId: "payments.search",
          label: "A",
          params: {},
          dependsOn: ["b"],
          inputRefs: [],
          producesKeys: [],
          expectedEffects: "",
          requiredPermissions: ["payments:read" as const],
          riskLevel: ActionRiskLevel.READ,
          approvalRequired: false,
          estimatedCostMs: 50,
          verificationRequired: false,
          orderIndex: 0,
        },
        {
          stepKey: "b",
          actionId: "orders.search",
          label: "B",
          params: {},
          dependsOn: ["a"],
          inputRefs: [],
          producesKeys: [],
          expectedEffects: "",
          requiredPermissions: ["orders:read" as const],
          riskLevel: ActionRiskLevel.READ,
          approvalRequired: false,
          estimatedCostMs: 50,
          verificationRequired: false,
          orderIndex: 1,
        },
      ],
    };
    const cycleCheck = validateWorkflowGraph(managerCtx, cyclicPlan);
    expect(cycleCheck.valid).toBe(false);
    expect(cycleCheck.issues.some((i) => i.includes("Circular dependency"))).toBe(
      true
    );

    // Cross-tenant rejection
    const crossTenantCheck = validateWorkflowGraph(deccanCtx, {
      ...cyclicPlan,
      steps: [{ ...cyclicPlan.steps[0], dependsOn: [] }],
    });
    expect(crossTenantCheck.valid).toBe(false);
    expect(crossTenantCheck.issues[0]).toContain("Cross-tenant");

    // Viewer unauthorized for reports.generate
    const unauthCheck = validateWorkflowGraph(viewerCtx, {
      title: "Viewer Report",
      organizationId: viewerCtx.organizationId,
      intentId: null,
      steps: [
        {
          stepKey: "r1",
          actionId: "reports.generate",
          label: "Report",
          params: { category: "PAYMENT_AUDIT", windowDays: 7 },
          dependsOn: [],
          inputRefs: [],
          producesKeys: [],
          expectedEffects: "",
          requiredPermissions: ["reports:create" as const],
          riskLevel: ActionRiskLevel.WRITE,
          approvalRequired: false,
          estimatedCostMs: 100,
          verificationRequired: true,
          orderIndex: 0,
        },
      ],
    });
    expect(unauthCheck.valid).toBe(false);
  });

  it("optimizes candidate payment workflow with bounded Dijkstra while preserving verification and notification", async () => {
    const context = await buildApplicationContext(managerCtx, {
      currentRoute: "/intent",
    });
    const candidate = buildCandidateWorkflow(
      managerCtx,
      {
        originalObjective:
          "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.",
        intentCategory: "REPORTING",
        businessDomain: "Payments",
        entities: [{ type: "department", value: "Finance", label: "Finance" }],
        relativeDateToken: "last_7_days",
        dateRange: {
          windowDays: 7,
          fromIso: "2026-11-26T18:30:00.000Z",
          toIso: "2026-12-03T18:29:59.999Z",
          label: "Last 7 days",
          timezone: "Asia/Kolkata",
        },
        filters: { status: "FAILED" },
        selectedRecordIds: [],
        requestedOperation: "Analyze, report, verify, notify finance",
        requestedOperations: [
          {
            operation: "Analyze failed payments",
            domain: "Payments",
            mappedCapability: "payments.analyzeFailures",
            supported: true,
            authorized: true,
          },
          {
            operation: "Generate report",
            domain: "Reports",
            mappedCapability: "reports.generate",
            supported: true,
            authorized: true,
          },
          {
            operation: "Notify Finance",
            domain: "Notifications",
            mappedCapability: "notifications.notifyDepartment",
            targetAudience: "Finance",
            supported: true,
            authorized: true,
          },
        ],
        expectedOutcome: "Verified report + finance notification",
        requiredCapabilities: [
          "payments.analyzeFailures",
          "reports.generate",
          "notifications.notifyDepartment",
        ],
        missingInformation: [],
        isAmbiguous: false,
        needsClarification: false,
        clarificationQuestion: null,
        unsupportedReason: null,
        isFullyActionable: true,
        hasPartialOrBlockedOperations: false,
        confidence: 0.99,
        uncertaintyNotes: null,
      },
      context
    );

    expect(candidate.steps.length).toBeGreaterThanOrEqual(6);
    const { optimizedPlan, optimization } = optimizeWorkflowPlan(candidate);

    expect(optimization.algorithm).toBe("exact-dijkstra-bounded");
    expect(optimizedPlan.steps.length).toBeLessThan(candidate.steps.length);
    expect(optimization.optimizedCost).toBeLessThan(optimization.originalCost);
    expect(optimizedPlan.steps.map((s) => s.actionId)).toEqual([
      "payments.analyzeFailures",
      "reports.generate",
      "reports.verify",
      "notifications.notifyDepartment",
      "navigation.openWorkspace",
    ]);
  });
});

describe("End-to-End Deterministic Execution, Verification & Continuation", () => {
  it("executes payment failure analysis -> report -> independent verification -> finance notification -> idempotent continuation", async () => {
    const context = await buildApplicationContext(managerCtx, {
      currentRoute: "/intent",
    });

    const workflow = await planAndPersistWorkflow(managerCtx, {
      structuredIntent: {
        originalObjective:
          "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.",
        intentCategory: "REPORTING",
        businessDomain: "Payments",
        entities: [{ type: "department", value: "Finance", label: "Finance" }],
        relativeDateToken: "last_7_days",
        dateRange: resolveRelativeDateInterval("last_7_days"),
        filters: { status: "FAILED" },
        selectedRecordIds: [],
        requestedOperation: "Analyze failed payments, generate report, notify Finance",
        requestedOperations: [
          {
            operation: "Analyze failed payments",
            domain: "Payments",
            mappedCapability: "payments.analyzeFailures",
            supported: true,
            authorized: true,
          },
          {
            operation: "Generate report",
            domain: "Reports",
            mappedCapability: "reports.generate",
            supported: true,
            authorized: true,
          },
          {
            operation: "Notify Finance",
            domain: "Notifications",
            mappedCapability: "notifications.notifyDepartment",
            targetAudience: "Finance",
            supported: true,
            authorized: true,
          },
        ],
        expectedOutcome: "Verified report and Finance notification",
        requiredCapabilities: [
          "payments.analyzeFailures",
          "reports.generate",
          "notifications.notifyDepartment",
        ],
        missingInformation: [],
        isAmbiguous: false,
        needsClarification: false,
        clarificationQuestion: null,
        unsupportedReason: null,
        isFullyActionable: true,
        hasPartialOrBlockedOperations: false,
        confidence: 0.99,
        uncertaintyNotes: null,
      },
      context,
    });

    expect(workflow.status).toBe(WorkflowStatus.PLANNED);

    const executed = await executeWorkflow(managerCtx, workflow.id);
    expect(executed.status).toBe(WorkflowStatus.COMPLETED);
    expect(executed.verified).toBe(true);
    expect(executed.verifications.length).toBeGreaterThanOrEqual(4);
    expect(executed.verifications.every((v) => v.status === "PASSED")).toBe(true);

    const reportStep = executed.steps.find(
      (s) => s.actionKey === "reports.generate"
    );
    const verifyStep = executed.steps.find(
      (s) => s.actionKey === "reports.verify"
    );
    const notifyStep = executed.steps.find(
      (s) => s.actionKey === "notifications.notifyDepartment"
    );

    expect(reportStep?.outputJson?.reportNumber).toBeTruthy();
    expect(verifyStep?.outputJson?.totalsMatched).toBe(true);
    expect(notifyStep?.outputJson?.audience).toBe("Finance Department");
    expect(notifyStep?.outputJson?.deliveryChannel).toBe("in-app");
    expect(executed.navigationDirective?.route).toBe("/reports");

    // Browser refresh / continuation check: re-executing completed workflow is a no-op without duplicate writes!
    const reExecuted = await executeWorkflow(managerCtx, workflow.id);
    expect(reExecuted.status).toBe(WorkflowStatus.COMPLETED);
    expect(reExecuted.steps.map((s) => s.outputJson)).toEqual(
      executed.steps.map((s) => s.outputJson)
    );

    // Cross-tenant isolation: Deccan Supply cannot read BharatMart workflow!
    const crossTenantRead = await getPersistedWorkflow(deccanCtx, workflow.id);
    expect(crossTenantRead).toBeNull();

    // Test cancellation on a second planned workflow
    const wf2 = await planAndPersistWorkflow(managerCtx, {
      structuredIntent: {
        originalObjective: "Compare this month's revenue with last month.",
        intentCategory: "COMPARISON",
        businessDomain: "Analytics",
        entities: [],
        relativeDateToken: "last_month",
        dateRange: resolveRelativeDateInterval("last_month"),
        filters: {},
        selectedRecordIds: [],
        requestedOperation: "Compare MoM revenue",
        requestedOperations: [],
        expectedOutcome: "Revenue delta",
        requiredCapabilities: ["analytics.compareRevenue"],
        missingInformation: [],
        isAmbiguous: false,
        needsClarification: false,
        clarificationQuestion: null,
        unsupportedReason: null,
        isFullyActionable: true,
        hasPartialOrBlockedOperations: false,
        confidence: 0.99,
        uncertaintyNotes: null,
      },
      context,
    });
    const cancelled = await cancelWorkflow(managerCtx, wf2.id);
    expect(cancelled?.status).toBe(WorkflowStatus.CANCELLED);

    // Clean up test workflows from DB if connected so workspace stays clean
    if (isDatabaseConfigured() && prisma) {
      const reportId = reportStep?.outputJson?.reportId as string | undefined;
      const notifObj = notifyStep?.outputJson?.notification as
        | { id?: string }
        | undefined;
      if (notifObj?.id) {
        await prisma.notification
          .delete({ where: { id: notifObj.id } })
          .catch(() => undefined);
      }
      if (reportId) {
        await prisma.report
          .delete({ where: { id: reportId } })
          .catch(() => undefined);
      }
      await prisma.workflow
        .deleteMany({ where: { id: { in: [workflow.id, wf2.id] } } })
        .catch(() => undefined);
    }
  }, 45000);
});

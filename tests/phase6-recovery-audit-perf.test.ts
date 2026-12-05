import { describe, expect, it } from "vitest";
import { AuditOutcome, Role, StepStatus, WorkflowStatus } from "@prisma/client";
import { AuthorizationError, type AuthContext } from "@/lib/auth/rbac";
import { buildApplicationContext } from "@/lib/intent/context-engine";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { redactSensitiveValue, queryAuditCenter, writeStructuredAudit } from "@/lib/services/audit.service";
import {
  getIntegrationStudioCatalog,
  registerTrustedCapabilityPreset,
  testReadOnlyCapability,
  toggleCapabilityEnabled,
} from "@/lib/services/integrations.service";
import { listNotifications, toggleNotificationRead } from "@/lib/services/operations.service";
import {
  computeHonestImprovementPct,
  getPerformanceLabSnapshot,
  recordManualBaseline,
} from "@/lib/services/performance.service";
import { buildReportCsv, buildReportPdfBytes } from "@/lib/reports/export-utils";
import { listReports } from "@/lib/services/operations.service";
import { cancelWorkflow, executeWorkflow, getPersistedWorkflow } from "@/lib/workflow/engine";
import { planAndPersistWorkflow } from "@/lib/workflow/planner";
import {
  classifyFailure,
  executeAuthorizedFallback,
  setSimulationConfig,
} from "@/lib/workflow/recovery";
import { resolveDynamicWorkspace } from "@/lib/workspace/workspace-engine";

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

const adminCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_rohan_admin",
  email: "rohan.mehta@bharatmart.in",
  fullName: "Rohan Mehta",
  role: Role.ADMINISTRATOR,
  roleLabel: "Administrator",
};

const analystCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_kavya_analyst",
  email: "kavya.iyer@bharatmart.in",
  fullName: "Kavya Iyer",
  role: Role.ANALYST,
  roleLabel: "Analyst",
};

const deccanCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_siddharth_deccan",
  email: "siddharth.kulkarni@deccansupply.in",
  fullName: "Siddharth Kulkarni",
  organizationId: "org_deccan_supply",
  organizationName: "Deccan Industrial Supply Co.",
};

describe("Phase 6 — Failure Taxonomy, Authorized Fallback & Controlled Simulation", () => {
  it("classifies transient, recoverable, clarification, authorization, and terminal errors accurately", () => {
    expect(
      classifyFailure(new Error("504 Gateway Timeout"), {
        isSimulated: true,
        hasFallback: true,
      })
    ).toBe("RECOVERABLE");
    expect(
      classifyFailure(new Error("ETIMEDOUT upstream socket"), { hasFallback: false })
    ).toBe("RETRYABLE");
    expect(classifyFailure(new AuthorizationError("Forbidden", 403))).toBe(
      "AUTHORIZATION_REQUIRED"
    );
    expect(
      classifyFailure(new Error("Clarification required: missing SKU selection"))
    ).toBe("CLARIFICATION_REQUIRED");
    expect(
      classifyFailure(new Error("Blocked by policy: immutable ledger record"))
    ).toBe("TERMINAL");
  });

  it("blocks non-Admin simulation config and executes authorized fallback with real DB data", async () => {
    await expect(
      setSimulationConfig(analystCtx, {
        enabled: true,
        targetActionKey: "analytics.compareRevenue",
      })
    ).rejects.toThrow(AuthorizationError);

    const fb = await executeAuthorizedFallback(
      managerCtx,
      "analytics.compareRevenue",
      { windowDays: 30 }
    );
    expect(fb).not.toBeNull();
    expect(fb?.fallbackAction).toBe("ledger.ordersDirectCompareFallback");
    expect(typeof fb?.output.currentRevenuePaise).toBe("number");
    expect(fb?.output.recoveredViaFallback).toBe(true);
  });

  it("Scenario H: simulates analytics failure, recovers via authorized fallback, generates report, verifies & persists audit evidence", async () => {
    const ctx = await buildApplicationContext(adminCtx, {
      currentRoute: "/performance",
      selectedRecordIds: [],
    });

    const planned = await planAndPersistWorkflow(adminCtx, {
      structuredIntent: {
        originalObjective:
          "Compare this month's revenue with last month, identify worst performing products and generate a report.",
        intentCategory: "ANALYSIS",
        businessDomain: "Analytics",
        entities: [],
        relativeDateToken: "last_month",
        dateRange: null,
        filters: {},
        selectedRecordIds: [],
        requestedOperation: "revenue_recovery_demo",
        requestedOperations: [],
        expectedOutcome: "Revenue compared with fallback recovery + report verified",
        requiredCapabilities: [
          "analytics.compareRevenue",
          "analytics.rankProducts",
          "reports.generate",
        ],
        missingInformation: [],
        isAmbiguous: false,
        needsClarification: false,
        clarificationQuestion: null,
        unsupportedReason: null,
        isFullyActionable: true,
        hasPartialOrBlockedOperations: false,
        confidence: 0.97,
        uncertaintyNotes: null,
      },
      context: ctx,
    });

    const executed = await executeWorkflow(adminCtx, planned.id, {
      simulateFailureActionKey: "analytics.compareRevenue",
    });

    expect(executed.status).toBe(WorkflowStatus.COMPLETED);
    expect(executed.verified).toBe(true);
    expect(
      executed.recoveryHistory?.some(
        (r) =>
          r.actionKey === "analytics.compareRevenue" &&
          r.strategy === "AUTHORIZED_FALLBACK" &&
          r.simulatedFault === true &&
          r.recovered === true
      )
    ).toBe(true);

    // Verify adaptive workspace surfaces recovery trace & checkpoint state cleanly
    const ws = await resolveDynamicWorkspace(adminCtx, { workflowId: planned.id });
    expect(ws.workspace.recoveryStatus?.recoveryHistory.length).toBeGreaterThanOrEqual(1);
    expect(ws.workspace.recoveryStatus?.workflowStatus).toBe("COMPLETED");

    // Clean up newly created test report & workflow
    if (isDatabaseConfigured() && prisma) {
      const repStep = executed.steps.find((s) => s.actionKey === "reports.generate");
      const repId = repStep?.outputJson?.reportId as string | undefined;
      if (repId) {
        await prisma.report.deleteMany({ where: { id: repId } }).catch(() => undefined);
      }
      await prisma.workflow.deleteMany({ where: { id: planned.id } }).catch(() => undefined);
    }
  }, 45000);
});

describe("Phase 6 — Stale RUNNING Reconciliation, Continuation & Cross-Tenant Guards", () => {
  it("reconciles stale RUNNING interrupted write step without duplicating records and blocks active claim stealing", async () => {
    if (!isDatabaseConfigured() || !prisma) return;
    const ctx = await buildApplicationContext(managerCtx, {
      currentRoute: "/intent",
      selectedRecordIds: [],
    });

    const planned = await planAndPersistWorkflow(managerCtx, {
      structuredIntent: {
        originalObjective: "Find unresolved high-priority support tickets and assign them.",
        intentCategory: "SUPPORT_TRIAGE",
        businessDomain: "Support",
        entities: [],
        relativeDateToken: null,
        dateRange: null,
        filters: { status: "OPEN", priority: "HIGH" },
        selectedRecordIds: [],
        requestedOperation: "support_triage_assign",
        requestedOperations: [],
        expectedOutcome: "Tickets assigned and verified",
        requiredCapabilities: ["support.searchTickets", "support.assignTicket"],
        missingInformation: [],
        isAmbiguous: false,
        needsClarification: false,
        clarificationQuestion: null,
        unsupportedReason: null,
        isFullyActionable: true,
        hasPartialOrBlockedOperations: false,
        confidence: 0.94,
        uncertaintyNotes: null,
      },
      context: ctx,
    });

    // Simulate an interrupted RUNNING step on step_search_tickets (stale claim older than threshold when staleClaimAgeMs=0)
    const searchStep = planned.steps.find(
      (s) => s.actionKey === "support.searchTickets"
    )!;
    await prisma.workflowStep.update({
      where: { id: searchStep.id },
      data: { status: StepStatus.RUNNING },
    });

    // Active claim protection: with high staleClaimAgeMs (600_000ms), claim is NOT stolen!
    const protectedRun = await executeWorkflow(managerCtx, planned.id, {
      staleClaimAgeMs: 600_000,
    });
    expect(protectedRun.status).toBe(WorkflowStatus.FAILED);

    // Cross-tenant continuation blocked
    expect(await getPersistedWorkflow(deccanCtx, planned.id)).toBeNull();

    // Safe stale claim recovery (staleClaimAgeMs: 0 simulates expired lock > 30s)
    const recoveredRun = await executeWorkflow(managerCtx, planned.id, {
      staleClaimAgeMs: 0,
    });
    expect(recoveredRun.status).toBe(WorkflowStatus.COMPLETED);
    expect(recoveredRun.verified).toBe(true);
    expect(
      recoveredRun.recoveryHistory?.some(
        (r) => r.strategy === "STALE_CLAIM_RECOVERY" && r.recovered
      )
    ).toBe(true);

    // Re-running reuses checkpoints cleanly without re-executing steps
    const reRun = await executeWorkflow(managerCtx, planned.id);
    expect(reRun.status).toBe(WorkflowStatus.COMPLETED);

    // Test cancellation on fresh planned workflow
    const cancelledPlan = await planAndPersistWorkflow(managerCtx, {
      structuredIntent: {
        originalObjective: "Compare this month's revenue with last month.",
        intentCategory: "ANALYSIS",
        businessDomain: "Analytics",
        entities: [],
        relativeDateToken: "last_month",
        dateRange: null,
        filters: {},
        selectedRecordIds: [],
        requestedOperation: "compare_rev",
        requestedOperations: [],
        expectedOutcome: "Revenue compared",
        requiredCapabilities: ["analytics.compareRevenue"],
        missingInformation: [],
        isAmbiguous: false,
        needsClarification: false,
        clarificationQuestion: null,
        unsupportedReason: null,
        isFullyActionable: true,
        hasPartialOrBlockedOperations: false,
        confidence: 0.9,
        uncertaintyNotes: null,
      },
      context: ctx,
    });
    const cancelled = await cancelWorkflow(managerCtx, cancelledPlan.id);
    expect(cancelled?.status).toBe(WorkflowStatus.CANCELLED);

    await prisma.workflow
      .deleteMany({ where: { id: { in: [planned.id, cancelledPlan.id] } } })
      .catch(() => undefined);
  }, 45000);
});

describe("Phase 6 — Audit Redaction, Performance Lab, Integration Studio & Report/Notification Parity", () => {
  it("redacts sensitive fields and queries tenant-scoped structured audit logs", async () => {
    const redacted = redactSensitiveValue({
      apiKey: "AIzaSecretKey123",
      password: "super-secret-password",
      nested: { authorization: "Bearer tok_12345" },
      safeField: "PO-2026-001",
    }) as Record<string, unknown>;

    expect(redacted.apiKey).toBe("[REDACTED]");
    expect(redacted.password).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).authorization).toBe(
      "[REDACTED]"
    );
    expect(redacted.safeField).toBe("PO-2026-001");

    await writeStructuredAudit(adminCtx, {
      actionKey: "test.redactionCheck",
      targetResource: "test_resource",
      outcome: AuditOutcome.VERIFIED,
      details: "Phase 6 redaction verification",
      metadata: { token: "secret-abc", windowDays: 7 },
    });

    const audit = await queryAuditCenter(adminCtx, { search: "test.redactionCheck" });
    expect(audit.events.length).toBeGreaterThanOrEqual(1);
    const ev = audit.events[0];
    expect((ev.metadataJson as Record<string, unknown>)?.token).toBe("[REDACTED]");

    // Cross-tenant isolation on audit center
    const deccanAudit = await queryAuditCenter(deccanCtx, {
      search: "WF-2059",
    });
    expect(deccanAudit.events).toHaveLength(0);
  });

  it("handles zero/missing Performance Lab baselines and honest negative improvement calculations", async () => {
    expect(computeHonestImprovementPct(0, 5000)).toBeNull();
    expect(computeHonestImprovementPct(null, 5000)).toBeNull();
    expect(computeHonestImprovementPct(10000, 12000)).toBe(-20);
    expect(computeHonestImprovementPct(20000, 10000)).toBe(50);

    await recordManualBaseline(managerCtx, {
      taskKey: "support_high_priority_triage",
      manualCompletionMs: 14500,
      manualInteractions: 11,
      manualNavTransitions: 4,
      manualApiRequests: 6,
      notes: "Phase 6 Vitest baseline",
    });

    const snap = await getPerformanceLabSnapshot(managerCtx);
    const supportRow = snap.comparisons.find(
      (c) => c.taskKey === "support_high_priority_triage"
    );
    expect(supportRow?.baselineRecorded).toBe(true);
    expect(supportRow?.manualBaseline?.manualCompletionMs).toBe(14500);
  });

  it("locks mandatory guardrails in Integration Studio and allows Admin read-only testing & vetted presets", async () => {
    await expect(
      toggleCapabilityEnabled(analystCtx, "payments.search", false)
    ).rejects.toThrow(AuthorizationError);

    await expect(
      toggleCapabilityEnabled(adminCtx, "reports.verify", false)
    ).rejects.toThrow(AuthorizationError);

    await expect(
      registerTrustedCapabilityPreset(adminCtx, {
        presetKey: "arbitrary_shell_exec",
        title: "Hack",
        horizonDays: 7,
      })
    ).rejects.toThrow(/Rejected untrusted/i);

    await registerTrustedCapabilityPreset(adminCtx, {
      presetKey: "inventory_low_margin_watch",
      title: "Critical Watch",
      horizonDays: 5,
    });
    const testRes = await testReadOnlyCapability(
      adminCtx,
      "custom.inventoryCriticalWatch"
    );
    expect(testRes.verification.verified).toBe(true);

    const catalog = await getIntegrationStudioCatalog(adminCtx);
    expect(
      catalog.actions.some((a) => a.actionId === "custom.inventoryCriticalWatch")
    ).toBe(true);
  });

  it("verifies Report CSV/PDF export parity and individual notification read/unread persistence", async () => {
    const reportsRes = await listReports(managerCtx.organizationId);
    const rpt = reportsRes.reports[0];
    if (rpt) {
      const csv = buildReportCsv(rpt);
      expect(csv).toContain(rpt.reportNumber);
      expect(csv).toContain(rpt.category);
      const pdf = buildReportPdfBytes(rpt);
      const pdfStr = Buffer.from(pdf).toString("ascii");
      expect(pdfStr.startsWith("%PDF-1.4")).toBe(true);
      expect(pdfStr).toContain(rpt.reportNumber);
    }

    const notifs = await listNotifications(managerCtx.organizationId);
    const first = notifs.notifications[0];
    if (first) {
      await toggleNotificationRead(managerCtx.organizationId, first.id, !first.read);
      const afterToggle = await listNotifications(managerCtx.organizationId);
      const updated = afterToggle.notifications.find((n) => n.id === first.id);
      expect(updated?.read).toBe(!first.read);
      // Restore original read state
      await toggleNotificationRead(managerCtx.organizationId, first.id, first.read);
    }
  });
});

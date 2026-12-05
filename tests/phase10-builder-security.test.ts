import { NextRequest } from "next/server";
import { Role, WorkflowStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { AuthorizationError, type AuthContext } from "@/lib/auth/rbac";
import { signSessionToken } from "@/lib/auth/session-cookie";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import {
  cloneWorkflowAsDraft,
  createOrUpdateVisualDraft,
  getBuilderActionPalette,
  validateVisualDraftGraph,
} from "@/lib/services/workflow-builder.service";
import {
  GET as getBuilderPaletteApi,
  POST as postBuilderApi,
} from "@/app/api/workflows/builder/route";

const managerCtx: AuthContext = {
  userId: "usr_ananya_mgr",
  email: "ananya.rao@bharatmart.in",
  fullName: "Ananya Rao",
  organizationId: "org_bharatmart",
  organizationName: "BharatMart Retail Pvt. Ltd.",
  role: Role.MANAGER,
  roleLabel: "Manager",
  authMode: "local-session",
  dataSource: "database",
  memberships: [],
};

const viewerCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_priya_view",
  email: "priya.sharma@bharatmart.in",
  fullName: "Priya Sharma",
  role: Role.VIEWER,
  roleLabel: "Viewer",
};

const deccanCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_siddharth_mgr",
  email: "siddharth.kulkarni@deccansupply.in",
  fullName: "Siddharth Kulkarni",
  organizationId: "org_deccan",
  organizationName: "Deccan Industrial Supply Co.",
  role: Role.MANAGER,
  roleLabel: "Manager",
};

describe("Phase 10 — Safe Visual Workflow Builder & Server Graph Validation", () => {
  it("filters trusted palette strictly by actor RBAC permissions and excludes blocked delete actions", async () => {
    const viewerPalette = await getBuilderActionPalette(viewerCtx);
    expect(viewerPalette.some((a) => a.actionId === "payments.deleteRecord")).toBe(
      false
    );
    expect(
      viewerPalette.some((a) => a.actionId === "purchaseOrders.createDraft")
    ).toBe(false);
    expect(viewerPalette.some((a) => a.actionId === "payments.search")).toBe(true);

    const mgrPalette = await getBuilderActionPalette(managerCtx);
    expect(
      mgrPalette.some((a) => a.actionId === "purchaseOrders.createDraft")
    ).toBe(true);
    expect(mgrPalette.some((a) => a.actionId === "payments.deleteRecord")).toBe(
      false
    );

    const token = signSessionToken(viewerCtx.userId, viewerCtx.email);
    const req = new NextRequest("http://localhost:3000/api/workflows/builder", {
      headers: { cookie: `intentflow_session=${token}` },
    });
    const res = await getBuilderPaletteApi(req);
    expect(res.status).toBe(200);
  });

  it("rejects unknown, restricted, cyclic, self-dependent, unauthorized, and code-injection drafts", async () => {
    const unknownRes = await validateVisualDraftGraph(managerCtx, {
      objective: "Run an unregistered endpoint cleanly",
      steps: [
        {
          stepKey: "s1",
          actionId: "fake.unregistered",
          label: "Unknown",
          params: {},
          dependsOn: [],
        },
      ],
    });
    expect(unknownRes.valid).toBe(false);
    expect(unknownRes.issues.join(" ")).toContain("Unknown action");

    const blockedRes = await validateVisualDraftGraph(managerCtx, {
      objective: "Delete payment rows",
      steps: [
        {
          stepKey: "s1",
          actionId: "payments.deleteRecord",
          label: "Blocked Delete",
          params: { paymentId: "pay_1" },
          dependsOn: [],
        },
      ],
    });
    expect(blockedRes.valid).toBe(false);

    const selfDepRes = await validateVisualDraftGraph(managerCtx, {
      objective: "Self dependent payments check",
      steps: [
        {
          stepKey: "s1",
          actionId: "payments.search",
          label: "Search",
          params: { status: "FAILED", windowDays: 7 },
          dependsOn: ["s1"],
        },
      ],
    });
    expect(selfDepRes.valid).toBe(false);
    expect(selfDepRes.issues.join(" ")).toContain("Self-dependency");

    const cycleRes = await validateVisualDraftGraph(managerCtx, {
      objective: "Cyclic DAG test",
      steps: [
        {
          stepKey: "s1",
          actionId: "payments.search",
          label: "Search",
          params: { status: "FAILED", windowDays: 7 },
          dependsOn: ["s2"],
        },
        {
          stepKey: "s2",
          actionId: "payments.analyzeFailures",
          label: "Analyze",
          params: { windowDays: 7 },
          dependsOn: ["s1"],
        },
      ],
    });
    expect(cycleRes.valid).toBe(false);
    expect(cycleRes.issues.join(" ")).toContain("Circular dependency");

    const unauthRes = await validateVisualDraftGraph(viewerCtx, {
      objective: "Viewer attempting draft PO without approval",
      steps: [
        {
          stepKey: "s1",
          actionId: "purchaseOrders.createDraft",
          label: "Draft PO",
          params: {},
          dependsOn: [],
        },
      ],
    });
    expect(unauthRes.valid).toBe(false);
    expect(unauthRes.issues.join(" ")).toContain("Unauthorized action");
    expect(unauthRes.issues.join(" ")).toContain("Governance violation");

    const injectionRes = await validateVisualDraftGraph(managerCtx, {
      objective: "Inject raw script URL",
      steps: [
        {
          stepKey: "s1",
          actionId: "navigation.openWorkspace",
          label: "Open URL",
          params: { route: "https://evil.example.com/steal" },
          dependsOn: [],
        },
      ],
    });
    expect(injectionRes.valid).toBe(false);
    expect(injectionRes.issues.join(" ")).toContain("forbidden");

    const missingVerifyRes = await validateVisualDraftGraph(managerCtx, {
      objective: "Generate report without verify",
      steps: [
        {
          stepKey: "s1",
          actionId: "reports.generate",
          label: "Gen Report",
          params: { category: "PAYMENT_AUDIT", windowDays: 7 },
          dependsOn: [],
        },
      ],
    });
    expect(missingVerifyRes.valid).toBe(false);
    expect(missingVerifyRes.issues.join(" ")).toContain("reports.verify");
  });

  it("validates, persists, updates with optimistic concurrency, clones historical runs cleanly, and isolates tenants", async () => {
    if (!isDatabaseConfigured() || !prisma) return;

    // 1. Save valid visual draft with report generation + mandatory independent verification
    const created = await createOrUpdateVisualDraft(managerCtx, {
      objective: "Visual draft: analyze 7d failed payments and verify report",
      steps: [
        {
          stepKey: "step_analyze",
          actionId: "payments.analyzeFailures",
          label: "Analyze 7d Failures",
          params: { windowDays: 7 },
          dependsOn: [],
        },
        {
          stepKey: "step_report",
          actionId: "reports.generate",
          label: "Generate Payment Report",
          params: { category: "PAYMENT_AUDIT", windowDays: 7 },
          dependsOn: ["step_analyze"],
        },
        {
          stepKey: "step_verify",
          actionId: "reports.verify",
          label: "Verify Persisted Report",
          params: { reportId: "{{step_report.reportId}}" },
          dependsOn: ["step_report"],
          inputRefs: ["step_report.reportId"],
        },
      ],
    });

    expect(created.workflow.status).toBe(WorkflowStatus.PLANNED);
    expect(created.draftVersion).toBe(1);

    // 2. Stale concurrent draft version conflict rejected (409)
    await expect(
      createOrUpdateVisualDraft(managerCtx, {
        workflowId: created.workflow.id,
        objective: "Stale update attempt",
        expectedVersion: 0,
        steps: [
          {
            stepKey: "step_analyze",
            actionId: "payments.analyzeFailures",
            label: "Analyze",
            params: { windowDays: 7 },
            dependsOn: [],
          },
        ],
      })
    ).rejects.toThrow(AuthorizationError);

    // 3. Cross-tenant clone & edit rejected
    await expect(
      cloneWorkflowAsDraft(deccanCtx, created.workflow.id)
    ).rejects.toThrow(AuthorizationError);

    // 4. Historical workflow cannot be modified in place, MUST be cloned cleanly
    const histWf = await prisma.workflow.findFirst({
      where: { organizationId: "org_bharatmart", code: "WF-9889" },
    });
    let clonedId: string | null = null;
    if (histWf) {
      const token = signSessionToken(managerCtx.userId, managerCtx.email);
      const editHistReq = new NextRequest("http://localhost:3000/api/workflows/builder", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `intentflow_session=${token}`,
        },
        body: JSON.stringify({
          mode: "save_draft",
          draft: {
            workflowId: histWf.id,
            objective: "Attempt overwrite WF-9889",
            steps: [
              {
                stepKey: "s1",
                actionId: "payments.search",
                label: "Search",
                params: { status: "FAILED", windowDays: 7 },
                dependsOn: [],
              },
            ],
          },
        }),
      });
      const histRes = await postBuilderApi(editHistReq);
      expect(histRes.status).toBe(409);

      const cloned = await cloneWorkflowAsDraft(managerCtx, histWf.id);
      clonedId = cloned.id;
      expect(cloned.id).not.toBe(histWf.id);
      expect(cloned.code).not.toBe(histWf.code);
      expect(cloned.status).toBe(WorkflowStatus.PLANNED);
      expect(cloned.verifications).toHaveLength(0);
    }

    // Cleanup only synthetic test drafts
    await prisma.workflow
      .deleteMany({
        where: { id: { in: [created.workflow.id, ...(clonedId ? [clonedId] : [])] } },
      })
      .catch(() => undefined);
  }, 30000);
});

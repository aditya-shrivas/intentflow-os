import { describe, expect, it } from "vitest";
import { Role, WorkflowStatus } from "@prisma/client";
import { interpretAndPersistIntent } from "@/lib/intent/intent-engine";
import { planAndPersistWorkflow } from "@/lib/workflow/planner";
import { executeWorkflow } from "@/lib/workflow/engine";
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
  dataSource: "database",
  memberships: [],
};

const runLive = process.env.RUN_LIVE_GEMINI === "1";

describe.skipIf(!runLive)("Phase 4 Live Gemini -> Planner -> Execution End-to-End", () => {
  it("runs the complete primary failed payments + report + finance notification workflow with live Gemini", async () => {
    const objective =
      "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.";

    const interpreted = await interpretAndPersistIntent(managerCtx, {
      objective,
      clientContext: { currentRoute: "/intent" },
    });

    console.log(
      "[Live Phase 4 Intent]",
      interpreted.aiMetadata,
      "ops:",
      interpreted.structuredIntent.requestedOperations.map((o) => o.mappedCapability),
      "caps:",
      interpreted.structuredIntent.requiredCapabilities
    );

    expect(interpreted.structuredIntent.isFullyActionable).toBe(true);
    expect(interpreted.structuredIntent.requiredCapabilities).toContain(
      "notifications.notifyDepartment"
    );
    expect(interpreted.structuredIntent.dateRange?.timezone).toBe("Asia/Kolkata");

    const workflow = await planAndPersistWorkflow(managerCtx, {
      intentId: interpreted.intentRecord.id,
      structuredIntent: interpreted.structuredIntent,
      context: interpreted.context,
    });

    expect(workflow.optimization.optimizedCost).toBeLessThanOrEqual(
      workflow.optimization.originalCost
    );

    const executed = await executeWorkflow(managerCtx, workflow.id);
    console.log(
      "[Live Phase 4 Workflow]",
      executed.code,
      executed.status,
      "steps:",
      executed.steps.map((s) => `${s.actionKey}:${s.status}(${s.durationMs}ms)`),
      "verified:",
      executed.verified
    );

    expect(executed.status).toBe(WorkflowStatus.COMPLETED);
    expect(executed.verified).toBe(true);

    if (isDatabaseConfigured() && prisma) {
      const reportStep = executed.steps.find(
        (s) => s.actionKey === "reports.generate"
      );
      const notifyStep = executed.steps.find(
        (s) => s.actionKey === "notifications.notifyDepartment"
      );
      const reportId = reportStep?.outputJson?.reportId as string | undefined;
      const notifId = (
        notifyStep?.outputJson?.notification as { id?: string } | undefined
      )?.id;
      if (notifId) {
        await prisma.notification
          .delete({ where: { id: notifId } })
          .catch(() => undefined);
      }
      if (reportId) {
        await prisma.report
          .delete({ where: { id: reportId } })
          .catch(() => undefined);
      }
      await prisma.workflow
        .delete({ where: { id: workflow.id } })
        .catch(() => undefined);
      await prisma.intent
        .delete({ where: { id: interpreted.intentRecord.id } })
        .catch(() => undefined);
    }
  }, 60000);
});

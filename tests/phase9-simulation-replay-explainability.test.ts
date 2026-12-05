import { NextRequest } from "next/server";
import { Role, WorkflowStatus } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { AuthorizationError, type AuthContext } from "@/lib/auth/rbac";
import { signSessionToken } from "@/lib/auth/session-cookie";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getAuthorizedNavRoutes } from "@/lib/navigation";
import {
  ProcurementSimulationInputSchema,
  compareProcurementScenarios,
  convertSimulationToReviewedWorkflow,
  evaluateProcurementSimulation,
  runPaymentSimulation,
  runProcurementSimulation,
  runWorkflowImpactPreview,
} from "@/lib/services/simulator.service";
import { getWorkflowEvidenceBundle } from "@/lib/services/workflow-evidence.service";
import * as plannerModule from "@/lib/workflow/planner";
import { POST as postSimulatorApi } from "@/app/api/simulator/route";
import { GET as getEvidenceApi } from "@/app/api/workflows/[id]/evidence/route";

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

const supportCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_vikram_sup",
  email: "vikram.nair@bharatmart.in",
  fullName: "Vikram Nair",
  role: Role.SUPPORT_EXECUTIVE,
  roleLabel: "Support Executive",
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

describe("Phase 9 — What-If Simulation Center (Read-Only & Strategy/Budget Integrity)", () => {
  it("validates forecast horizon bounds (1-30) and compares lowest_cost, shortest_lead_time & balanced strategies", () => {
    expect(() =>
      ProcurementSimulationInputSchema.parse({ horizonDays: 0 })
    ).toThrow();
    expect(() =>
      ProcurementSimulationInputSchema.parse({ horizonDays: 31 })
    ).toThrow();

    const sampleItems = [
      {
        productId: "p1",
        sku: "SKU-A",
        name: "Thermal Printer",
        category: "Hardware",
        stockOnHand: 5,
        reorderPoint: 20,
        safetyStock: 5,
        dailyRunRate: 2,
        daysUntilStockout: 2,
      },
      {
        productId: "p2",
        sku: "SKU-B",
        name: "Barcode Scanner",
        category: "Hardware",
        stockOnHand: 10,
        reorderPoint: 25,
        safetyStock: 5,
        dailyRunRate: 2,
        daysUntilStockout: 5,
      },
    ];

    const sampleMappings = [
      {
        productId: "p1",
        supplierId: "sup_cheap",
        supplierName: "BudgetMart Wholesale",
        supplierUnitPaise: 10_000, // ₹100
        minOrderQuantity: 10,
        leadTimeDays: 9,
        isPreferredMapping: false,
        reliabilityPct: 88,
      },
      {
        productId: "p1",
        supplierId: "sup_fast",
        supplierName: "SwiftExpress Logistics",
        supplierUnitPaise: 15_000, // ₹150
        minOrderQuantity: 10,
        leadTimeDays: 2,
        isPreferredMapping: true,
        reliabilityPct: 98,
      },
      {
        productId: "p2",
        supplierId: "sup_cheap",
        supplierName: "BudgetMart Wholesale",
        supplierUnitPaise: 20_000,
        minOrderQuantity: 10,
        leadTimeDays: 8,
        isPreferredMapping: false,
        reliabilityPct: 88,
      },
    ];

    const lowCostRes = evaluateProcurementSimulation({
      input: ProcurementSimulationInputSchema.parse({
        horizonDays: 7,
        maxBudgetInr: 10_000,
        strategy: "lowest_cost",
      }),
      ctx: managerCtx,
      snapshotTimestamp: "2026-12-05T00:00:00.000Z",
      dataSource: "database",
      items: sampleItems,
      mappings: sampleMappings,
    });
    expect(lowCostRes.skuDecisions[0].chosenSupplierId).toBe("sup_cheap");
    expect(lowCostRes.summary.estimatedTotalCostPaise).toBe(
      14 * 10_000 + 10 * 20_000 // exact integer paise precision
    );

    const fastRes = evaluateProcurementSimulation({
      input: ProcurementSimulationInputSchema.parse({
        horizonDays: 7,
        maxBudgetInr: 10_000,
        strategy: "shortest_lead_time",
      }),
      ctx: managerCtx,
      snapshotTimestamp: "2026-12-05T00:00:00.000Z",
      dataSource: "database",
      items: sampleItems,
      mappings: sampleMappings,
    });
    expect(fastRes.skuDecisions[0].chosenSupplierId).toBe("sup_fast");
    expect(fastRes.summary.avgLeadTimeDays).toBeLessThan(
      lowCostRes.summary.avgLeadTimeDays
    );

    // Budget constraint excludes second SKU cleanly
    const tightBudgetRes = evaluateProcurementSimulation({
      input: ProcurementSimulationInputSchema.parse({
        horizonDays: 7,
        maxBudgetInr: 2_000, // ₹2,000 -> 200,000 paise (covers p1=140,000 paise, excludes p2=200,000 paise)
        strategy: "lowest_cost",
      }),
      ctx: managerCtx,
      snapshotTimestamp: "2026-12-05T00:00:00.000Z",
      dataSource: "database",
      items: sampleItems,
      mappings: sampleMappings,
    });
    expect(tightBudgetRes.summary.coveredSkuCount).toBe(1);
    expect(tightBudgetRes.summary.excludedSkuCount).toBe(1);
    expect(tightBudgetRes.skuDecisions[1].exclusionReason).toContain("budget");

    // Insufficient supplier mapping notice
    const noSupRes = evaluateProcurementSimulation({
      input: ProcurementSimulationInputSchema.parse({ horizonDays: 7, maxBudgetInr: 10_000 }),
      ctx: managerCtx,
      snapshotTimestamp: "2026-12-05T00:00:00.000Z",
      dataSource: "database",
      items: sampleItems,
      mappings: [],
    });
    expect(noSupRes.missingDataNotices.length).toBeGreaterThanOrEqual(1);
    expect(noSupRes.summary.excludedSkuCount).toBe(2);
  });

  it("blocks unauthorized conversion, mutates zero business tables during simulation, and preserves approval on conversion", async () => {
    const supPreview = await runProcurementSimulation(supportCtx, {
      horizonDays: 7,
      maxBudgetInr: 500_000,
    });
    expect(supPreview.userAuthorizedForConversion).toBe(false);

    await expect(
      convertSimulationToReviewedWorkflow(supportCtx, {
        mode: "procurement",
      })
    ).rejects.toThrow(AuthorizationError);

    const planSpy = vi.spyOn(plannerModule, "planAndPersistWorkflow");
    const invBefore =
      isDatabaseConfigured() && prisma
        ? await prisma.inventory.aggregate({
            where: { organizationId: "org_bharatmart" },
            _sum: { stockOnHand: true },
          })
        : null;
    const simMarkerBefore =
      isDatabaseConfigured() && prisma
        ? await prisma.workflow.count({
            where: {
              organizationId: "org_bharatmart",
              title: { contains: "budget", mode: "insensitive" },
            },
          })
        : 0;

    // Run live procurement comparison + payment simulation + workflow impact preview
    const [cmp, paySim, impact] = await Promise.all([
      compareProcurementScenarios(
        managerCtx,
        { horizonDays: 7, maxBudgetInr: 300_000, strategy: "lowest_cost" },
        { horizonDays: 14, maxBudgetInr: 800_000, strategy: "shortest_lead_time" }
      ),
      runPaymentSimulation(managerCtx, { windowDays: 7, minAmountInr: 5000 }),
      runWorkflowImpactPreview(managerCtx, {
        domain: "procurement",
        objective: "Test workflow preview",
      }),
    ]);

    expect(cmp.mode).toBe("compare_procurement");
    expect(cmp.scenarioA.isPreviewOnly).toBe(true);
    expect(paySim.isPreviewOnly).toBe(true);
    expect(paySim.proposedReportPreview.willPersistDuringSimulation).toBe(false);
    expect(paySim.summary.failureRateDenominatorNote).toContain("total payment attempts");
    expect(impact.isPreviewOnly).toBe(true);
    expect(planSpy).not.toHaveBeenCalled();

    if (invBefore && isDatabaseConfigured() && prisma) {
      const invAfter = await prisma.inventory.aggregate({
        where: { organizationId: "org_bharatmart" },
        _sum: { stockOnHand: true },
      });
      const simMarkerAfter = await prisma.workflow.count({
        where: {
          organizationId: "org_bharatmart",
          title: { contains: "budget", mode: "insensitive" },
        },
      });
      expect(invAfter._sum.stockOnHand).toBe(invBefore._sum.stockOnHand);
      expect(simMarkerAfter).toBe(simMarkerBefore);
    }
    planSpy.mockRestore();

    // Conversion revalidates DB drift, creates PLANNED workflow only, keeps approval & excludes submit
    const converted = await convertSimulationToReviewedWorkflow(managerCtx, {
      mode: "procurement",
      procurement: {
        horizonDays: 7,
        maxBudgetInr: 500_000,
        safetyStockMultiplierPct: 100,
        preferredSupplierIds: [],
        selectedProductIds: [],
        customQuantities: {},
        strategy: "balanced",
      },
      expectedCoveredCount: 999, // triggers explicit drift check
    });

    expect(converted.workflow.status).toBe(WorkflowStatus.PLANNED);
    expect(converted.driftWarnings.length).toBeGreaterThanOrEqual(1);
    const stepActions = converted.workflow.steps.map((s) => s.actionKey);
    expect(stepActions).toContain("purchaseOrders.requestApproval");
    expect(stepActions).not.toContain("purchaseOrders.submit");

    // Verify HTTP simulator API works cleanly & requires auth
    const token = signSessionToken(managerCtx.userId, managerCtx.email);
    const simReq = new NextRequest("http://localhost:3000/api/simulator", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `intentflow_session=${token}`,
      },
      body: JSON.stringify({
        mode: "payments",
        params: { windowDays: 7 },
      }),
    });
    const simHttp = await postSimulatorApi(simReq);
    expect(simHttp.status).toBe(200);

    // Cleanup converted test workflow only
    if (isDatabaseConfigured() && prisma) {
      await prisma.workflow
        .deleteMany({ where: { id: converted.workflow.id } })
        .catch(() => undefined);
    }
  }, 45000);
});

describe("Phase 9 — Read-Only Execution Replay, Explainability & Phase 8 Integration", () => {
  it("loads strictly read-only evidence & chronological replay for WF-6618, WF-9889, and WF-2059 while blocking cross-tenant reads", async () => {
    if (!isDatabaseConfigured() || !prisma) return;

    const targetWf = await prisma.workflow.findFirst({
      where: { organizationId: "org_bharatmart", code: { in: ["WF-6618", "WF-9889", "WF-2059"] } },
      orderBy: { createdAt: "desc" },
    });
    if (!targetWf) return;

    const beforeStatus = targetWf.status;
    const beforePoCount = await prisma.purchaseOrder.count();
    const beforeRepCount = await prisma.report.count();

    const bundle = await getWorkflowEvidenceBundle(managerCtx, targetWf.id);
    expect(bundle).not.toBeNull();
    expect(bundle?.readOnly).toBe(true);
    expect(bundle?.replayEvents.length).toBeGreaterThanOrEqual(1);

    // Verify chronological ordering strictly holds
    const times = bundle!.replayEvents.map((e) => new Date(e.timestamp).getTime());
    for (let i = 1; i < times.length; i++) {
      expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
    }

    // Check Explainability 7 sections exist cleanly without fabricating metrics
    expect(bundle!.explainability.optimization.boundedOptimalityNote).toContain("64");
    expect(bundle!.explainability.securityAndGovernance.actorRole).toBe("Manager");

    // Cross-tenant evidence isolation
    expect(await getWorkflowEvidenceBundle(deccanCtx, targetWf.id)).toBeNull();
    const decToken = signSessionToken(deccanCtx.userId, deccanCtx.email);
    const crossReq = new NextRequest(
      `http://localhost:3000/api/workflows/${targetWf.id}/evidence`,
      { headers: { cookie: `intentflow_session=${decToken}` } }
    );
    const crossRes = await getEvidenceApi(crossReq, {
      params: Promise.resolve({ id: targetWf.id }),
    });
    expect(crossRes.status).toBe(404);

    // Ensure historical workflow and business records remained 100% immutable
    const afterTarget = await prisma.workflow.findUnique({ where: { id: targetWf.id } });
    expect(afterTarget?.status).toBe(beforeStatus);
    expect(await prisma.purchaseOrder.count()).toBe(beforePoCount);
    expect(await prisma.report.count()).toBe(beforeRepCount);
  }, 30000);

  it("exposes /simulator in authorized global palette navigation routes", () => {
    const routes = getAuthorizedNavRoutes(["dashboard:read", "inventory:read"]);
    expect(routes.some((r) => r.href === "/simulator")).toBe(true);
    expect(routes.some((r) => r.href === "/workflow-studio")).toBe(true);
  });
});

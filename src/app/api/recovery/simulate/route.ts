import type { NextRequest } from "next/server";
import { z } from "zod";
import { Role } from "@prisma/client";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  getSimulationConfig,
  READ_ONLY_SIMULATABLE_ACTIONS,
  setSimulationConfig,
  type SimulatableActionKey,
} from "@/lib/workflow/recovery";
import { buildApplicationContext } from "@/lib/intent/context-engine";
import { planAndPersistWorkflow } from "@/lib/workflow/planner";
import { executeWorkflow } from "@/lib/workflow/engine";

const SimConfigSchema = z.object({
  mode: z.enum(["configure", "run_demo"]).default("configure"),
  enabled: z.boolean().optional(),
  targetActionKey: z
    .enum(READ_ONLY_SIMULATABLE_ACTIONS)
    .nullable()
    .optional(),
  reason: z.string().max(240).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const config = await getSimulationConfig(ctx.organizationId);
    return jsonOk({
      config,
      simulatableActions: READ_ONLY_SIMULATABLE_ACTIONS,
      canConfigure: ctx.role === Role.ADMINISTRATOR,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "admin:manage" });
    const body = SimConfigSchema.parse(await request.json().catch(() => ({})));

    if (body.mode === "run_demo") {
      const targetAction: SimulatableActionKey =
        body.targetActionKey ?? "analytics.compareRevenue";
      const context = await buildApplicationContext(ctx, {
        currentRoute: "/performance",
        selectedRecordIds: [],
      });
      const planned = await planAndPersistWorkflow(ctx, {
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
          requestedOperation: "revenue_analysis_with_controlled_recovery",
          requestedOperations: [],
          expectedOutcome:
            "Recover analytics query via authorized fallback, generate verified report",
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
          confidence: 0.98,
          uncertaintyNotes: null,
        },
        context,
      });

      const executed = await executeWorkflow(ctx, planned.id, {
        simulateFailureActionKey: targetAction,
      });
      return jsonOk({ workflow: executed, simulatedActionKey: targetAction });
    }

    const updated = await setSimulationConfig(ctx, {
      enabled: Boolean(body.enabled),
      targetActionKey: body.targetActionKey ?? undefined,
      reason: body.reason,
    });
    return jsonOk({ config: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

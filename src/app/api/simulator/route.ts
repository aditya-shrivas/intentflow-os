import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  compareProcurementScenarios,
  ProcurementSimulationInputSchema,
  PaymentSimulationInputSchema,
  WorkflowImpactInputSchema,
  runPaymentSimulation,
  runProcurementSimulation,
  runWorkflowImpactPreview,
} from "@/lib/services/simulator.service";

const SimulatorPostSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("procurement"),
    params: ProcurementSimulationInputSchema.partial().default({}),
  }),
  z.object({
    mode: z.literal("compare_procurement"),
    scenarioA: ProcurementSimulationInputSchema.partial().default({}),
    scenarioB: ProcurementSimulationInputSchema.partial().default({}),
  }),
  z.object({
    mode: z.literal("payments"),
    params: PaymentSimulationInputSchema.partial().default({}),
  }),
  z.object({
    mode: z.literal("workflow_impact"),
    params: WorkflowImpactInputSchema,
  }),
]);

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = SimulatorPostSchema.parse(await request.json().catch(() => ({})));

    if (body.mode === "procurement") {
      const result = await runProcurementSimulation(ctx, body.params);
      return jsonOk(result);
    }
    if (body.mode === "compare_procurement") {
      const result = await compareProcurementScenarios(
        ctx,
        body.scenarioA,
        body.scenarioB
      );
      return jsonOk(result);
    }
    if (body.mode === "payments") {
      const result = await runPaymentSimulation(ctx, body.params);
      return jsonOk(result);
    }

    const result = await runWorkflowImpactPreview(ctx, body.params);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

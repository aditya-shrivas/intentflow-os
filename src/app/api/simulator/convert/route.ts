import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  convertSimulationToReviewedWorkflow,
  PaymentSimulationInputSchema,
  ProcurementSimulationInputSchema,
} from "@/lib/services/simulator.service";

const ConvertSchema = z.object({
  mode: z.enum(["procurement", "payments"]),
  procurement: ProcurementSimulationInputSchema.optional(),
  payments: PaymentSimulationInputSchema.optional(),
  snapshotTimestamp: z.string().optional(),
  expectedCoveredCount: z.number().int().nonnegative().optional(),
  expectedCostPaise: z.number().int().nonnegative().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = ConvertSchema.parse(await request.json().catch(() => ({})));
    const result = await convertSimulationToReviewedWorkflow(ctx, body);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

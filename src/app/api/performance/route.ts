import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  getPerformanceLabSnapshot,
  PERF_TASK_KEYS,
  recordManualBaseline,
} from "@/lib/services/performance.service";

const BaselineBodySchema = z.object({
  taskKey: z.enum(PERF_TASK_KEYS),
  manualCompletionMs: z.number().int().positive().max(3_600_000),
  manualInteractions: z.number().int().positive().max(1000),
  manualNavTransitions: z.number().int().min(0).max(500),
  manualApiRequests: z.number().int().positive().max(500),
  notes: z.string().max(300).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const snapshot = await getPerformanceLabSnapshot(ctx);
    return jsonOk(snapshot);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = BaselineBodySchema.parse(await request.json());
    const baseline = await recordManualBaseline(ctx, body);
    const snapshot = await getPerformanceLabSnapshot(ctx);
    return jsonOk({ baseline, snapshot }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

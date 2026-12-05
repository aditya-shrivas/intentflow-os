import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  generatePaymentFailureReport,
  listReports,
} from "@/lib/services/operations.service";

const CreateReportSchema = z.object({
  windowDays: z.number().int().min(1).max(90).default(7),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "reports:read" });
    const result = await listReports(ctx.organizationId);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "reports:create" });
    const body = CreateReportSchema.parse(await request.json());
    const report = await generatePaymentFailureReport(ctx, body.windowDays);
    return jsonOk({ report }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

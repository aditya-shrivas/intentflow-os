import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { getDashboardSummary } from "@/lib/services/dashboard.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const summary = await getDashboardSummary(ctx.organizationId);
    return jsonOk({ ...summary, organizationName: ctx.organizationName });
  } catch (err) {
    return handleApiError(err);
  }
}

import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "inventory:read" });
    const maxDaysParam = request.nextUrl.searchParams.get("maxDays");
    const maxDays = maxDaysParam ? Number(maxDaysParam) : undefined;
    const result = await listInventoryWithForecast(ctx.organizationId, {
      maxDays: maxDays !== undefined && Number.isFinite(maxDays) ? maxDays : undefined,
    });
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { listPersistedIntents } from "@/lib/intent/intent-engine";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "25");
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 25;
    const result = await listPersistedIntents(ctx.organizationId, limit);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

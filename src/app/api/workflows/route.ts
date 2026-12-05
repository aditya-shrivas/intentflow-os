import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { listPersistedWorkflows } from "@/lib/workflow/engine";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "20");
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 20;
    const result = await listPersistedWorkflows(ctx, limit);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

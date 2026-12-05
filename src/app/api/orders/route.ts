import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { listOrders } from "@/lib/services/operations.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "orders:read" });
    const status = request.nextUrl.searchParams.get("status") ?? "all";
    const result = await listOrders(ctx.organizationId, { status });
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

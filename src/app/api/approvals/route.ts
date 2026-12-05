import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { listApprovals } from "@/lib/services/approvals.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const status = request.nextUrl.searchParams.get("status") ?? "ALL";
    const result = await listApprovals(ctx, { status });
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

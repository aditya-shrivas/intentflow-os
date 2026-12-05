import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { listPayments } from "@/lib/services/payments.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, {
      permission: "payments:analyze",
    });
    const windowDays = Number(
      request.nextUrl.searchParams.get("windowDays") ?? "7"
    );
    const result = await listPayments(ctx.organizationId, {
      status: "FAILED",
      windowDays: Number.isFinite(windowDays) && windowDays > 0 ? windowDays : 7,
    });
    return jsonOk({
      dataSource: result.dataSource,
      analysis: result.analysis,
      failedPayments: result.payments,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

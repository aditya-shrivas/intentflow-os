import type { NextRequest } from "next/server";
import type { AuditOutcome, Role } from "@prisma/client";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { queryAuditCenter } from "@/lib/services/audit.service";
import { getPersistedWorkflow } from "@/lib/workflow/engine";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const sp = request.nextUrl.searchParams;

    const workflowId = sp.get("workflowId") || undefined;
    const role = (sp.get("role") as Role | "ALL" | null) ?? "ALL";
    const outcome = (sp.get("outcome") as AuditOutcome | "ALL" | null) ?? "ALL";
    const actionKey = sp.get("actionKey") || undefined;
    const actor = sp.get("actor") || undefined;
    const search = sp.get("search") || undefined;
    const recoveryOnly = sp.get("recoveryOnly") === "true";
    const approvalOnly = sp.get("approvalOnly") === "true";
    const fromIso = sp.get("fromIso") || undefined;
    const toIso = sp.get("toIso") || undefined;

    const result = await queryAuditCenter(ctx, {
      workflowId,
      role,
      outcome,
      actionKey,
      actor,
      search,
      recoveryOnly,
      approvalOnly,
      fromIso,
      toIso,
    });

    const workflowTrace = workflowId
      ? await getPersistedWorkflow(ctx, workflowId).catch(() => null)
      : null;

    return jsonOk({
      ...result,
      workflowTrace: workflowTrace
        ? {
            id: workflowTrace.id,
            code: workflowTrace.code,
            status: workflowTrace.status,
            verifications: workflowTrace.verifications,
            recoveryHistory: workflowTrace.recoveryHistory ?? [],
            checkpointReusedSteps: workflowTrace.checkpointReusedSteps ?? [],
          }
        : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

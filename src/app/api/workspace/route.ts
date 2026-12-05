import { NextRequest, NextResponse } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError } from "@/lib/services/api-helpers";
import {
  resolveDynamicWorkspace,
  type WorkspaceType,
} from "@/lib/workspace/workspace-engine";

export async function GET(req: NextRequest) {
  try {
    const authCtx = await requireAuthContext(req, {
      permission: "dashboard:read",
    });

    const sp = req.nextUrl.searchParams;
    const rawType = sp.get("workspaceType") as WorkspaceType | null;
    const workflowId = sp.get("workflowId");
    const intentId = sp.get("intentId");
    const selectedRecordId = sp.get("selectedRecordId");

    const filters: Record<string, string | number> = {};
    if (sp.get("windowDays")) filters.windowDays = Number(sp.get("windowDays"));
    if (sp.get("maxDaysUntilStockout"))
      filters.maxDaysUntilStockout = Number(sp.get("maxDaysUntilStockout"));
    if (sp.get("minAmountInr"))
      filters.minAmountInr = Number(sp.get("minAmountInr"));
    if (sp.get("status")) filters.status = sp.get("status")!;
    if (sp.get("cause")) filters.cause = sp.get("cause")!;
    if (sp.get("gateway")) filters.gateway = sp.get("gateway")!;
    if (sp.get("priority")) filters.priority = sp.get("priority")!;
    if (sp.get("periodMode")) filters.periodMode = sp.get("periodMode")!;

    const result = await resolveDynamicWorkspace(authCtx, {
      workspaceType: rawType ?? undefined,
      workflowId,
      intentId,
      selectedRecordId,
      filters,
      persistCheckpoint: false,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

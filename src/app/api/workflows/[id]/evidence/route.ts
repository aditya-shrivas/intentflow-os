import { NextResponse, type NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { getWorkflowEvidenceBundle } from "@/lib/services/workflow-evidence.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const { id } = await context.params;
    const evidence = await getWorkflowEvidenceBundle(ctx, id);
    if (!evidence) {
      return NextResponse.json(
        { error: "Workflow evidence not found in your organization" },
        { status: 404 }
      );
    }
    return jsonOk({ evidence });
  } catch (err) {
    return handleApiError(err);
  }
}

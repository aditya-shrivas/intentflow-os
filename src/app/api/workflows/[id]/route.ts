import { NextResponse, type NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { getPersistedWorkflow } from "@/lib/workflow/engine";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const { id } = await context.params;
    const workflow = await getPersistedWorkflow(ctx, id);
    if (!workflow) {
      return NextResponse.json({ error: "Workflow not found." }, { status: 404 });
    }
    return jsonOk({ workflow });
  } catch (err) {
    return handleApiError(err);
  }
}

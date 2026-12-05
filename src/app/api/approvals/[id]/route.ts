import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { decideApproval } from "@/lib/services/approvals.service";
import { executeWorkflow } from "@/lib/workflow/engine";

const DecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT", "CANCEL"]),
  decisionNotes: z.string().max(500).optional(),
  resumeWorkflow: z.boolean().default(true),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const { id } = await context.params;
    const body = DecisionSchema.parse(await request.json());

    const approval = await decideApproval(ctx, id, {
      decision: body.decision,
      decisionNotes: body.decisionNotes,
    });

    let resumedWorkflow = null;
    if (
      body.decision === "APPROVE" &&
      body.resumeWorkflow &&
      approval.workflowId
    ) {
      resumedWorkflow = await executeWorkflow(ctx, approval.workflowId);
    }

    return jsonOk({ approval, resumedWorkflow });
  } catch (err) {
    return handleApiError(err);
  }
}

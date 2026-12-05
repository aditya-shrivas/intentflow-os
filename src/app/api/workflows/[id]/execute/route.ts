import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Role } from "@prisma/client";
import { AuthorizationError, requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { executeWorkflow, getPersistedWorkflow } from "@/lib/workflow/engine";

const ExecuteBodySchema = z
  .object({
    simulateFailureActionKey: z.string().min(1).optional(),
  })
  .optional();

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const { id } = await context.params;
    const body = ExecuteBodySchema.parse(await request.json().catch(() => undefined));

    if (body?.simulateFailureActionKey && ctx.role !== Role.ADMINISTRATOR) {
      throw new AuthorizationError(
        "Forbidden: Only Administrators may trigger controlled failure simulation.",
        403
      );
    }

    const existing = await getPersistedWorkflow(ctx, id);
    if (!existing) {
      return NextResponse.json({ error: "Workflow not found." }, { status: 404 });
    }
    const workflow = await executeWorkflow(ctx, id, {
      simulateFailureActionKey: body?.simulateFailureActionKey,
    });
    return jsonOk({ workflow });
  } catch (err) {
    return handleApiError(err);
  }
}

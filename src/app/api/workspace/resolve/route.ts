import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError } from "@/lib/services/api-helpers";
import { resolveDynamicWorkspace } from "@/lib/workspace/workspace-engine";

const ResolveBodySchema = z.object({
  workspaceType: z
    .enum([
      "PAYMENT_INVESTIGATION",
      "INVENTORY_INTELLIGENCE",
      "REVENUE_INTELLIGENCE",
      "SUPPORT_OPERATIONS",
    ])
    .optional(),
  workflowId: z.string().nullable().optional(),
  intentId: z.string().nullable().optional(),
  selectedRecordId: z.string().nullable().optional(),
  filters: z
    .record(
      z.string(),
      z.union([z.string(), z.number(), z.boolean(), z.null()])
    )
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const authCtx = await requireAuthContext(req, {
      permission: "dashboard:read",
    });

    const json = await req.json().catch(() => ({}));
    const parsed = ResolveBodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid workspace resolve payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await resolveDynamicWorkspace(authCtx, {
      ...parsed.data,
      persistCheckpoint: true,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

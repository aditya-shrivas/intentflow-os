import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  cloneWorkflowAsDraft,
  createOrUpdateVisualDraft,
  DraftGraphPayloadSchema,
  getBuilderActionPalette,
  validateVisualDraftGraph,
} from "@/lib/services/workflow-builder.service";

const BuilderPostSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("validate"),
    draft: DraftGraphPayloadSchema,
  }),
  z.object({
    mode: z.literal("save_draft"),
    draft: DraftGraphPayloadSchema,
  }),
  z.object({
    mode: z.literal("clone"),
    sourceWorkflowId: z.string().min(1).max(80),
  }),
]);

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const palette = await getBuilderActionPalette(ctx);
    return jsonOk({ palette });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = BuilderPostSchema.parse(await request.json().catch(() => ({})));

    if (body.mode === "validate") {
      const validation = await validateVisualDraftGraph(ctx, body.draft);
      return jsonOk(validation);
    }

    if (body.mode === "clone") {
      const cloned = await cloneWorkflowAsDraft(ctx, body.sourceWorkflowId);
      return jsonOk({ workflow: cloned });
    }

    const saved = await createOrUpdateVisualDraft(ctx, body.draft);
    return jsonOk(saved);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Visual draft validation failed")) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}

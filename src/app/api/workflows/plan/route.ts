import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import {
  AiConfigurationError,
  AiInvalidResponseError,
  AiRateLimitError,
  AiTimeoutError,
  AiUnavailableError,
} from "@/lib/ai/gemini-provider";
import { buildApplicationContext, ClientContextInputSchema } from "@/lib/intent/context-engine";
import {
  interpretAndPersistIntent,
  listPersistedIntents,
} from "@/lib/intent/intent-engine";
import {
  planAndPersistWorkflow,
  WorkflowValidationError,
} from "@/lib/workflow/planner";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";

const PlanWorkflowSchema = z.object({
  intentId: z.string().min(1).optional(),
  objective: z.string().trim().min(2).max(1000).optional(),
  clientContext: ClientContextInputSchema.partial().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = PlanWorkflowSchema.parse(await request.json());

    let intentId: string | null = body.intentId ?? null;
    let structuredIntent;
    let context;

    if (intentId) {
      const { intents } = await listPersistedIntents(ctx.organizationId, 50);
      const found = intents.find((i) => i.id === intentId);
      if (!found) {
        return NextResponse.json(
          { error: `Intent ${intentId} not found in organization.` },
          { status: 404 }
        );
      }
      structuredIntent = found.structuredJson;
      context = await buildApplicationContext(ctx, body.clientContext);
    } else if (body.objective) {
      const interpreted = await interpretAndPersistIntent(ctx, {
        objective: body.objective,
        clientContext: body.clientContext,
      });
      intentId = interpreted.intentRecord.id;
      structuredIntent = interpreted.structuredIntent;
      context = interpreted.context;
    } else {
      return NextResponse.json(
        { error: "Either intentId or objective is required to plan a workflow." },
        { status: 400 }
      );
    }

    const workflow = await planAndPersistWorkflow(ctx, {
      intentId,
      structuredIntent,
      context,
    });

    return jsonOk({ workflow, structuredIntent }, 201);
  } catch (err) {
    if (err instanceof WorkflowValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code, issues: err.issues },
        { status: 422 }
      );
    }
    if (err instanceof AiConfigurationError || err instanceof AiUnavailableError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    if (err instanceof AiRateLimitError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 429 });
    }
    if (err instanceof AiTimeoutError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 504 });
    }
    if (err instanceof AiInvalidResponseError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 502 });
    }
    return handleApiError(err);
  }
}

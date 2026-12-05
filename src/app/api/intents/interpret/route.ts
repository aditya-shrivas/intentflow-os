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
import { ClientContextInputSchema } from "@/lib/intent/context-engine";
import { interpretAndPersistIntent } from "@/lib/intent/intent-engine";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";

const InterpretRequestSchema = z.object({
  objective: z.string().trim().min(2, "Objective must be at least 2 characters.").max(1000),
  clarificationResponse: z.string().trim().max(500).optional(),
  clientContext: ClientContextInputSchema.partial().optional(),
  language: z.enum(["auto", "en", "hi", "mr"]).optional(),
  model: z.string().trim().max(80).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = InterpretRequestSchema.parse(await request.json());

    const result = await interpretAndPersistIntent(ctx, {
      objective: body.objective,
      clarificationResponse: body.clarificationResponse,
      clientContext: body.clientContext,
      preferredLanguage: body.language,
      model: body.model,
    });

    return jsonOk(result);
  } catch (err) {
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

import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  getIntegrationStudioCatalog,
  registerTrustedCapabilityPreset,
  testReadOnlyCapability,
  toggleCapabilityEnabled,
} from "@/lib/services/integrations.service";

const StudioMutationSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("toggle"),
    actionId: z.string().min(1),
    enabled: z.boolean(),
  }),
  z.object({
    mode: z.literal("test_readonly"),
    actionId: z.string().min(1),
    params: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    mode: z.literal("register_trusted"),
    presetKey: z.string().min(1),
    title: z.string().min(2).max(100),
    horizonDays: z.number().int().min(1).max(90).default(7),
  }),
]);

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const catalog = await getIntegrationStudioCatalog(ctx);
    return jsonOk(catalog);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = StudioMutationSchema.parse(await request.json());

    if (body.mode === "toggle") {
      const catalog = await toggleCapabilityEnabled(ctx, body.actionId, body.enabled);
      return jsonOk(catalog);
    }
    if (body.mode === "test_readonly") {
      const testResult = await testReadOnlyCapability(
        ctx,
        body.actionId,
        body.params ?? {}
      );
      return jsonOk(testResult);
    }
    const catalog = await registerTrustedCapabilityPreset(ctx, {
      presetKey: body.presetKey,
      title: body.title,
      horizonDays: body.horizonDays,
    });
    return jsonOk(catalog, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

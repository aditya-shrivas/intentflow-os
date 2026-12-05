import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { buildWhatIfPreview } from "@/lib/services/approvals.service";

const PreviewSchema = z.object({
  actionKey: z.string().min(1),
  params: z.record(z.string(), z.unknown()).default({}),
  resourceRef: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const body = PreviewSchema.parse(await request.json());
    const preview = await buildWhatIfPreview(ctx, body);
    return jsonOk({ preview });
  } catch (err) {
    return handleApiError(err);
  }
}

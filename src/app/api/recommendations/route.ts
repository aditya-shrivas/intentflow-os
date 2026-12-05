import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { getProactiveBriefing } from "@/lib/services/recommendations.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const briefing = await getProactiveBriefing(ctx);
    return jsonOk(briefing);
  } catch (err) {
    return handleApiError(err);
  }
}

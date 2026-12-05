import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { getIntegrationStudioCatalog } from "@/lib/services/integrations.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "dashboard:read" });
    const catalog = await getIntegrationStudioCatalog(ctx);
    return jsonOk({
      total: catalog.actions.length,
      executableCount: catalog.actions.filter((a) => a.executable && a.enabled).length,
      actions: catalog.actions,
      presets: catalog.presets,
      canManage: catalog.canManage,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

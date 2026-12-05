import type { NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { listCustomers } from "@/lib/services/operations.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "customers:read" });
    const result = await listCustomers(ctx.organizationId);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

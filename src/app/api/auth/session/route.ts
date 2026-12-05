import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { ORG_COOKIE_NAME } from "@/lib/auth/session-cookie";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";

const SwitchOrgSchema = z.object({
  organizationId: z.string().min(1),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request);
    return jsonOk(ctx);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = SwitchOrgSchema.parse(await request.json());
    // requireAuthContext verifies membership in requestedOrgId and throws 403 if unauthorized!
    const ctx = await requireAuthContext(request, {
      requestedOrgId: body.organizationId,
    });

    const response = NextResponse.json(ctx);
    response.cookies.set(ORG_COOKIE_NAME, ctx.organizationId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}

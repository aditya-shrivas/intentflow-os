import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  listNotifications,
  markAllNotificationsRead,
  toggleNotificationRead,
} from "@/lib/services/operations.service";

const PatchNotifSchema = z
  .object({
    notificationId: z.string().min(1).optional(),
    read: z.boolean().optional(),
  })
  .optional();

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, {
      permission: "notifications:read",
    });
    const result = await listNotifications(ctx.organizationId);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, {
      permission: "notifications:update",
    });
    const body = PatchNotifSchema.parse(await request.json().catch(() => undefined));
    if (body?.notificationId) {
      await toggleNotificationRead(
        ctx.organizationId,
        body.notificationId,
        body.read ?? true
      );
    } else {
      await markAllNotificationsRead(ctx.organizationId);
    }
    const result = await listNotifications(ctx.organizationId);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

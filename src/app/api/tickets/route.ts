import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  assignSupportTicket,
  listSupportTickets,
} from "@/lib/services/operations.service";

const AssignTicketSchema = z.object({
  ticketId: z.string().min(1),
  assigneeUserId: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "tickets:read" });
    const filter = request.nextUrl.searchParams.get("filter") ?? "all";
    const result = await listSupportTickets(ctx.organizationId, { filter });
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, { permission: "tickets:assign" });
    const body = AssignTicketSchema.parse(await request.json());
    const ticket = await assignSupportTicket(
      ctx,
      body.ticketId,
      body.assigneeUserId
    );
    return jsonOk({ ticket });
  } catch (err) {
    return handleApiError(err);
  }
}

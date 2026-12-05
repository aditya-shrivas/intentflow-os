import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import { decidePurchaseOrder } from "@/lib/services/purchase-orders.service";

const DecidePurchaseOrderSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuthContext(request, {
      permission: "purchase_orders:approve",
    });
    const { id } = await context.params;
    const body = DecidePurchaseOrderSchema.parse(await request.json());
    const purchaseOrder = await decidePurchaseOrder(ctx, id, body.decision);
    return jsonOk({ purchaseOrder });
  } catch (err) {
    return handleApiError(err);
  }
}

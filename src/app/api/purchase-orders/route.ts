import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError, jsonOk } from "@/lib/services/api-helpers";
import {
  createPurchaseOrderDraft,
  listPurchaseOrders,
} from "@/lib/services/purchase-orders.service";

const CreatePurchaseOrderSchema = z.object({
  supplierId: z.string().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive().max(10000),
      })
    )
    .min(1),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().max(120).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, {
      permission: "purchase_orders:read",
    });
    const status = request.nextUrl.searchParams.get("status") ?? "all";
    const result = await listPurchaseOrders(ctx.organizationId, status);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuthContext(request, {
      permission: "purchase_orders:draft",
    });
    const body = CreatePurchaseOrderSchema.parse(await request.json());
    const po = await createPurchaseOrderDraft(ctx, body);
    return jsonOk({ purchaseOrder: po }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

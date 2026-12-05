import { NextResponse, type NextRequest } from "next/server";
import { requireAuthContext } from "@/lib/auth/rbac";
import { handleApiError } from "@/lib/services/api-helpers";
import { recordBlockedPaymentDeletion } from "@/lib/services/payments.service";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuthContext(request, { permission: "payments:read" });
    const { id } = await context.params;
    await recordBlockedPaymentDeletion(ctx, id);
    return NextResponse.json(
      {
        error:
          "Forbidden: Financial ledger records are immutable and cannot be deleted.",
        code: "IMMUTABLE_LEDGER_POLICY",
        paymentId: id,
      },
      { status: 403 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { Role } from "@prisma/client";
import { buildSyntheticDataset } from "@/lib/seed/synthetic-data";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "@/lib/auth/session-cookie";
import { hasPermission, requireAuthContext } from "@/lib/auth/rbac";
import { getDashboardSummary } from "@/lib/services/dashboard.service";
import { listPayments } from "@/lib/services/payments.service";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";
import {
  createPurchaseOrderDraft,
  decidePurchaseOrder,
} from "@/lib/services/purchase-orders.service";

describe("Phase 2 Synthetic Dataset (Indian B2B/Retail INR)", () => {
  it("generates exact deterministic counts, INR minor units, shortages, and failed payments", () => {
    const data = buildSyntheticDataset(new Date("2026-12-03T12:00:00.000Z"));
    expect(data.organizations).toHaveLength(2);
    expect(data.suppliers).toHaveLength(20);
    expect(data.products).toHaveLength(100);
    expect(data.customers).toHaveLength(300);
    expect(data.orders).toHaveLength(1500);
    expect(data.payments).toHaveLength(1500);
    expect(data.tickets).toHaveLength(150);

    const failed7d = data.payments.filter(
      (p) =>
        p.status === "FAILED" &&
        p.attemptedAt >= new Date("2026-11-26T12:00:00.000Z")
    );
    expect(failed7d.length).toBeGreaterThan(10);

    const uniqueCauses = new Set(failed7d.map((p) => p.failureReason));
    expect(uniqueCauses.size).toBeGreaterThanOrEqual(4);
  });
});

describe("Session Cookie Integrity & Server RBAC", () => {
  it("validates HMAC-signed session tokens and rejects tampered tokens", () => {
    const token = signSessionToken("usr_ananya_mgr", "ananya.rao@bharatmart.in");
    const verified = verifySessionToken(token);
    expect(verified?.email).toBe("ananya.rao@bharatmart.in");

    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifySessionToken(tampered)).toBeNull();
  });

  it("enforces role permissions and permanently blocks payment deletion", () => {
    expect(hasPermission(Role.VIEWER, "payments:read")).toBe(true);
    expect(hasPermission(Role.VIEWER, "reports:create")).toBe(false);
    expect(hasPermission(Role.ANALYST, "payments:analyze")).toBe(true);
    expect(hasPermission(Role.ANALYST, "purchase_orders:approve")).toBe(false);
    expect(hasPermission(Role.SUPPORT_EXECUTIVE, "tickets:assign")).toBe(true);
    expect(hasPermission(Role.MANAGER, "purchase_orders:approve")).toBe(true);

    // Immutable financial ledger policy: NO role can delete payments
    for (const role of Object.values(Role)) {
      expect(hasPermission(role, "payments:delete")).toBe(false);
    }
  });

  it("rejects unauthenticated requests (401) and cross-tenant access (403)", async () => {
    const unauthReq = new NextRequest("http://localhost:3000/api/payments");
    await expect(
      requireAuthContext(unauthReq, { permission: "payments:read" })
    ).rejects.toMatchObject({ status: 401 });

    // Kavya Iyer only belongs to org_bharatmart, NOT org_deccan_supply
    const token = signSessionToken("usr_kavya_analyst", "kavya.iyer@bharatmart.in");
    const crossTenantReq = new NextRequest(
      "http://localhost:3000/api/payments?orgId=org_deccan_supply",
      {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
      }
    );
    await expect(
      requireAuthContext(crossTenantReq, { permission: "payments:read" })
    ).rejects.toMatchObject({ status: 403 });

    // Valid tenant + valid permission succeeds; lacking permission fails with 403
    const validReq = new NextRequest("http://localhost:3000/api/purchase-orders", {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
    });
    const ctx = await requireAuthContext(validReq, { permission: "payments:analyze" });
    expect(ctx.organizationId).toBe("org_bharatmart");
    expect(ctx.role).toBe(Role.ANALYST);

    await expect(
      requireAuthContext(validReq, { permission: "purchase_orders:approve" })
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("Tenant-Scoped Business Services", () => {
  it("computes INR dashboard telemetry, payment failure causes, and stockout forecasts", async () => {
    const dash = await getDashboardSummary("org_bharatmart");
    expect(dash.currency).toBe("INR");
    expect(dash.kpis.totalOrders).toBe(950);
    expect(dash.kpis.stockoutRiskCount).toBeGreaterThanOrEqual(8);

    const pay = await listPayments("org_bharatmart", {
      status: "FAILED",
      windowDays: 7,
    });
    expect(pay.analysis.failedCount).toBeGreaterThan(0);
    expect(pay.analysis.causes.length).toBeGreaterThan(0);

    const inv = await listInventoryWithForecast("org_bharatmart", {
      maxDays: 7,
    });
    expect(inv.items.length).toBeGreaterThanOrEqual(8);
  });

  it("drafts and approves a purchase order within tenant boundary", async () => {
    const mockManagerCtx = {
      userId: "usr_ananya_mgr",
      email: "ananya.rao@bharatmart.in",
      fullName: "Ananya Rao",
      organizationId: "org_bharatmart",
      organizationName: "BharatMart Retail Pvt. Ltd.",
      role: Role.MANAGER,
      roleLabel: "Manager" as const,
      authMode: "local-session" as const,
      dataSource: "local-seeded-fallback" as const,
      memberships: [],
    };

    const draft = await createPurchaseOrderDraft(mockManagerCtx, {
      supplierId: "sup_001",
      items: [{ productId: "prd_001", quantity: 25 }],
      notes: "Vitest PO test",
    });
    expect(draft.status).toBe("PENDING_APPROVAL");
    expect(draft.totalPaise).toBeGreaterThan(0);

    const submitted = await decidePurchaseOrder(
      mockManagerCtx,
      draft.id,
      "APPROVE"
    );
    expect(submitted.status).toBe("SUBMITTED");
  });
});

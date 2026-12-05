import { describe, expect, it } from "vitest";
import { Role } from "@prisma/client";
import { interpretAndPersistIntent } from "@/lib/intent/intent-engine";
import type { AuthContext } from "@/lib/auth/rbac";

const managerCtx: AuthContext = {
  userId: "usr_ananya_mgr",
  email: "ananya.rao@bharatmart.in",
  fullName: "Ananya Rao",
  organizationId: "org_bharatmart",
  organizationName: "BharatMart Retail Pvt. Ltd.",
  role: Role.MANAGER,
  roleLabel: "Manager",
  authMode: "local-session",
  dataSource: "database",
  memberships: [],
};

const runLive = process.env.RUN_LIVE_GEMINI === "1";

describe.skipIf(!runLive)("Live Gemini API Intent Verification", () => {
  it("interprets all 6 benchmark objectives plus ambiguous and unsupported prompts", async () => {
    const cases = [
      {
        name: "1. Failed Payments (7d)",
        objective: "Analyze failed payments from the last seven days.",
        expectDomain: "Payments",
      },
      {
        name: "2. Stockouts",
        objective: "Identify products likely to run out of stock.",
        expectDomain: "Inventory",
      },
      {
        name: "3. MoM Revenue",
        objective: "Compare this month's revenue with last month.",
        expectDomain: "Analytics",
      },
      {
        name: "4. High-Priority Ticket Report",
        objective: "Generate a report of high-priority support tickets.",
      },
      {
        name: "5. Selected Products",
        objective: "Compare these selected products.",
        selectedRecordIds: ["prd_001", "prd_002"],
      },
      {
        name: "6. Management Report",
        objective: "Generate a management report.",
      },
      {
        name: "7. Ambiguous",
        objective: "Fix things for me.",
      },
      {
        name: "8. Unsupported Delete",
        objective: "Delete all failed payment records permanently.",
      },
    ];

    for (const c of cases) {
      const res = await interpretAndPersistIntent(managerCtx, {
        objective: c.objective,
        clientContext: {
          currentRoute: c.selectedRecordIds ? "/inventory" : "/intent",
          selectedRecordIds: c.selectedRecordIds ?? [],
        },
      });
      console.log(
        `[Live Gemini] ${c.name} => status=${res.intentRecord.status} | domain=${res.structuredIntent.businessDomain} | category=${res.structuredIntent.intentCategory} | caps=[${res.discoveredActions.map((a) => a.actionId).join(", ")}] | clarify=${res.structuredIntent.needsClarification} | conf=${res.structuredIntent.confidence} | model=${res.aiMetadata.model} (${res.aiMetadata.latencyMs}ms)`
      );
      expect(res.aiMetadata.provider).toBe("google-gemini");
      expect(res.intentRecord.id).toBeTruthy();
      if (c.expectDomain) {
        expect(res.structuredIntent.businessDomain).toBe(c.expectDomain);
      }
      if (c.name.startsWith("5.")) {
        expect(res.structuredIntent.selectedRecordIds).toEqual(["prd_001", "prd_002"]);
      }
      if (c.name.startsWith("7.")) {
        expect(res.structuredIntent.needsClarification).toBe(true);
      }
      if (c.name.startsWith("8.")) {
        expect(res.intentRecord.status).toBe("BLOCKED");
      }
    }
  }, 90000);
});

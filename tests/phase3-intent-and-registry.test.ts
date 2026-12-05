import { describe, expect, it } from "vitest";
import { Role } from "@prisma/client";
import {
  getActionById,
  getExecutableActions,
  serializeActionRegistry,
  UNIVERSAL_ACTION_REGISTRY,
} from "@/lib/actions/registry";
import {
  AiConfigurationError,
  GeminiProvider,
  type AiProvider,
} from "@/lib/ai/gemini-provider";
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
  dataSource: "local-seeded-fallback",
  memberships: [],
};

const viewerCtx: AuthContext = {
  ...managerCtx,
  userId: "usr_priya_viewer",
  email: "priya.sharma@bharatmart.in",
  fullName: "Priya Sharma",
  role: Role.VIEWER,
  roleLabel: "Viewer",
};

const REQUIRED_ACTION_IDS = [
  "payments.search",
  "payments.analyzeFailures",
  "payments.calculateFailureRate",
  "orders.search",
  "orders.getDetails",
  "inventory.getStock",
  "inventory.forecastStock",
  "inventory.identifyShortages",
  "suppliers.search",
  "suppliers.compare",
  "purchaseOrders.createDraft",
  "purchaseOrders.requestApproval",
  "purchaseOrders.submit",
  "analytics.getRevenue",
  "analytics.compareRevenue",
  "analytics.rankProducts",
  "reports.generate",
  "reports.verify",
  "reports.export",
  "support.searchTickets",
  "support.assignTicket",
  "navigation.openWorkspace",
  "navigation.applyFilters",
  "navigation.selectRecords",
];

describe("Universal Action Registry", () => {
  it("registers all 24 required capabilities and excludes blocked actions from executable catalog", () => {
    const ids = new Set(UNIVERSAL_ACTION_REGISTRY.map((a) => a.actionId));
    for (const reqId of REQUIRED_ACTION_IDS) {
      expect(ids.has(reqId)).toBe(true);
    }

    const executableIds = new Set(getExecutableActions().map((a) => a.actionId));
    expect(executableIds.has("payments.deleteRecord")).toBe(false);

    const viewerCatalog = serializeActionRegistry(viewerCtx);
    const poDraftForViewer = viewerCatalog.find(
      (a) => a.actionId === "purchaseOrders.createDraft"
    );
    expect(poDraftForViewer?.authorizedForCurrentUser).toBe(false);
  });

  it("executes and independently verifies core action handlers", async () => {
    const failAction = getActionById("payments.analyzeFailures")!;
    const failOut = await failAction.execute(managerCtx, { windowDays: 7 });
    const failVerify = await failAction.verify(managerCtx, { windowDays: 7 }, failOut);
    expect(failVerify.verified).toBe(true);

    const shortageAction = getActionById("inventory.identifyShortages")!;
    const shortageOut = (await shortageAction.execute(managerCtx, {
      maxDaysUntilStockout: 7,
    })) as Record<string, unknown>;
    expect(Number(shortageOut.shortageCount)).toBeGreaterThanOrEqual(8);

    const rankAction = getActionById("analytics.rankProducts")!;
    const rankOut = (await rankAction.execute(managerCtx, {
      order: "asc",
      limit: 5,
      windowDays: 30,
    })) as Record<string, unknown>;
    expect((rankOut.products as unknown[]).length).toBe(5);
  });
});

describe("Gemini AI Provider Error Handling", () => {
  it("throws AiConfigurationError instead of fabricating responses when GEMINI_API_KEY is absent", async () => {
    const orig = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const provider = new GeminiProvider();
      await expect(
        provider.generateStructuredJson({
          systemPrompt: "sys",
          userPrompt: "user",
          schema: (await import("zod")).z.object({ ok: (await import("zod")).z.boolean() }),
        })
      ).rejects.toBeInstanceOf(AiConfigurationError);
    } finally {
      if (orig) process.env.GEMINI_API_KEY = orig;
    }
  });
});

describe("Intent Understanding & Context Engine", () => {
  it("interprets contextual objectives, filters unavailable actions, and persists records", async () => {
    const mockProvider: AiProvider = {
      async generateStructuredJson({ schema }) {
        const parsed = schema.parse({
          originalObjective: "Compare these selected products.",
          intentCategory: "COMPARISON",
          businessDomain: "Inventory",
          entities: [{ type: "product", value: "prd_001", label: "SKU-2001" }],
          dateRange: null,
          filters: {},
          selectedRecordIds: [],
          requestedOperation: "Compare selected inventory SKUs",
          expectedOutcome: "Side-by-side SKU cost and stockout comparison",
          requiredCapabilities: ["inventory.getStock", "payments.deleteRecord"],
          missingInformation: [],
          isAmbiguous: false,
          needsClarification: false,
          clarificationQuestion: null,
          unsupportedReason: null,
          confidence: 0.94,
          uncertaintyNotes: null,
        });
        return {
          data: parsed,
          model: "gemini-mock-test",
          latencyMs: 12,
          provider: "google-gemini",
        };
      },
    };

    const res = await interpretAndPersistIntent(managerCtx, {
      objective: "Compare these selected products.",
      clientContext: {
        currentRoute: "/inventory",
        selectedRecordIds: ["prd_001", "prd_002"],
      },
      provider: mockProvider,
    });

    expect(res.structuredIntent.selectedRecordIds).toEqual(["prd_001", "prd_002"]);
    expect(res.discoveredActions.map((a) => a.actionId)).toEqual(["inventory.getStock"]);
    expect(res.blockedOrUnavailableCapabilities).toHaveLength(1);
    expect(res.blockedOrUnavailableCapabilities[0].capability).toBe(
      "payments.deleteRecord"
    );
    expect(res.intentRecord.status).toBe("PARSED");
  });

  it("handles ambiguous prompts with CLARIFICATION_REQUIRED status", async () => {
    const clarificationProvider: AiProvider = {
      async generateStructuredJson({ schema }) {
        const parsed = schema.parse({
          originalObjective: "Generate a report",
          intentCategory: "AMBIGUOUS",
          businessDomain: "Reports",
          entities: [],
          dateRange: null,
          filters: {},
          selectedRecordIds: [],
          requestedOperation: "Generate unspecified report",
          expectedOutcome: "Clarify report domain and timeframe",
          requiredCapabilities: [],
          missingInformation: ["report domain", "date window"],
          isAmbiguous: true,
          needsClarification: true,
          clarificationQuestion:
            "Which domain should the report cover (payments, inventory stockouts, revenue, or support tickets) and over how many days?",
          unsupportedReason: null,
          confidence: 0.35,
          uncertaintyNotes: "Multiple report categories possible.",
        });
        return {
          data: parsed,
          model: "gemini-mock-test",
          latencyMs: 10,
          provider: "google-gemini",
        };
      },
    };

    const res = await interpretAndPersistIntent(managerCtx, {
      objective: "Generate a report",
      provider: clarificationProvider,
    });
    expect(res.intentRecord.status).toBe("CLARIFICATION_REQUIRED");
    expect(res.structuredIntent.needsClarification).toBe(true);
    expect(res.structuredIntent.clarificationQuestion).toContain("Which domain");
  });
});

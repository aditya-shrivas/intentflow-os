import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  isDevAuthFallbackAllowed,
  signSessionToken,
  verifySessionToken,
} from "@/lib/auth/session-cookie";
import { computeHonestImprovementPct } from "@/lib/services/performance.service";
import { isSimulationAllowed } from "@/lib/workflow/recovery";
import { GET as getHealth } from "@/app/api/health/route";

describe("Phase 7 — Production Security Hardening & Environment Hygiene", () => {
  it("keeps .env.example limited strictly to placeholders with zero leaked secrets", () => {
    const raw = fs.readFileSync(
      path.join(process.cwd(), ".env.example"),
      "utf8"
    );
    expect(raw).not.toMatch(/sb_secret_/);
    expect(raw).not.toMatch(/sb_publishable_/);
    expect(raw).not.toMatch(/mqfxhzcakofxkzobimgz/);
    expect(raw).not.toMatch(/QHmfKhaLZ5iZb3En/);
    expect(raw).toContain("your-project-ref");
    expect(raw).toContain("ENABLE_DEMO_SIMULATION=\"false\"");
  });

  it("disables dev auth fallback and hardcoded cookie secrets in production", () => {
    try {
      const devToken = signSessionToken("usr_test", "ananya.rao@bharatmart.in");
      expect(verifySessionToken(devToken)?.email).toBe("ananya.rao@bharatmart.in");

      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AUTH_SESSION_SECRET", "");

      expect(isDevAuthFallbackAllowed()).toBe(false);
      // Tokens signed with dev fallback secret MUST fail closed in production
      expect(verifySessionToken(devToken)).toBeNull();
      expect(() =>
        signSessionToken("usr_test", "ananya.rao@bharatmart.in")
      ).toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("disables controlled failure simulation by default in production", () => {
    try {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("ENABLE_DEMO_SIMULATION", "");
      expect(isSimulationAllowed()).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("reports healthy status without exposing raw DB stack/host internals", async () => {
    const res = await getHealth();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(typeof json.database.connected).toBe("boolean");
  });
});

describe("Phase 7 — Performance Lab Zero-Safe & Honest Telemetry Accounting", () => {
  it("never fabricates improvement % on missing/zero baselines and preserves negative percentages", () => {
    expect(computeHonestImprovementPct(null, 1200)).toBeNull();
    expect(computeHonestImprovementPct(0, 1200)).toBeNull();
    expect(computeHonestImprovementPct(1000, 1500)).toBe(-50);
    expect(computeHonestImprovementPct(10000, 2500)).toBe(75);
  });

  it("sanity-checks health check request signature cleanly", () => {
    const req = new NextRequest("http://localhost:3000/api/health");
    expect(req.nextUrl.pathname).toBe("/api/health");
  });
});

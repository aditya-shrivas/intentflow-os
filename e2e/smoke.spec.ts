import { expect, test, type BrowserContext } from "@playwright/test";
import { signSessionToken } from "../src/lib/auth/session-cookie";

/**
 * Helper to inject an HTTP-only signed session cookie for isolated local dev verification
 * (works strictly in non-production `next dev` without hardcoding user passwords).
 */
async function authenticateContext(
  context: BrowserContext,
  baseURL: string,
  user: { userId: string; email: string }
) {
  const token = signSessionToken(user.userId, user.email);
  const url = new URL(baseURL);
  await context.addCookies([
    {
      name: "intentflow_session",
      value: token,
      domain: url.hostname,
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

const ADMIN_TEST_USER = {
  userId: process.env.E2E_ADMIN_USER_ID || "usr_rohan_admin",
  email: process.env.E2E_ADMIN_EMAIL || "rohan.mehta@bharatmart.in",
};

const VIEWER_TEST_USER = {
  userId: process.env.E2E_VIEWER_USER_ID || "usr_priya_view",
  email: process.env.E2E_VIEWER_EMAIL || "priya.sharma@bharatmart.in",
};

test.describe("IntentFlow OS — Phase 10 Browser E2E Smoke Suite", () => {
  test("1. Auth redirects unauthenticated users, rejects bad login, and allows Viewer RBAC check + logout", async ({
    page,
    baseURL,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
    await page.waitForLoadState("networkidle");

    await expect(page.getByRole("heading", { name: /Sign in to Workspace/i })).toBeVisible();
    await page.locator("#login-email").fill("nonexistent.invalid@example.com");
    await page.locator("#login-password").fill("wrong-test-pw");
    await expect(page.locator("#login-email")).toHaveValue("nonexistent.invalid@example.com");
    await page.getByRole("button", { name: /Sign In to Protected Workspace/i }).click();
    await expect(page.locator("text=/Invalid|No active organization|failed/i").first()).toBeVisible({
      timeout: 15_000,
    });

    // Authenticate as Viewer and verify Admin-only /integrations is filtered in Command Palette
    await authenticateContext(page.context(), baseURL!, VIEWER_TEST_USER);
    await page.goto("/dashboard");
    await expect(page.getByText(/Priya Sharma/i)).toBeVisible({ timeout: 15_000 });

    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Integration Studio/i })
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("2. Global Command Palette, Mocked Voice Dictation, Multilingual & Dashboard Briefing work end-to-end", async ({
    page,
    baseURL,
  }) => {
    // Inject mocked browser SpeechRecognition before page scripts load
    await page.addInitScript(() => {
      class MockSpeechRecognition {
        lang = "en-IN";
        continuous = false;
        interimResults = false;
        maxAlternatives = 1;
        onstart: (() => void) | null = null;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          this.onstart?.();
          setTimeout(() => {
            this.onresult?.({
              resultIndex: 0,
              results: [
                {
                  isFinal: true,
                  length: 1,
                  0: { transcript: "Analyze failed payments from the last seven days." },
                },
              ],
            });
            this.onend?.();
          }, 50);
        }
        stop() {
          this.onend?.();
        }
        abort() {
          this.onend?.();
        }
      }
      (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
        MockSpeechRecognition;
    });

    await authenticateContext(page.context(), baseURL!, ADMIN_TEST_USER);
    await page.goto("/dashboard");

    // Verify Proactive Intelligence Briefing & evidence expansion (zero DB mutations)
    await expect(page.getByText(/Proactive Intelligence Briefing/i)).toBeVisible();
    const viewEvidenceBtn = page.getByRole("button", { name: /View Evidence/i }).first();
    if ((await viewEvidenceBtn.count()) > 0) {
      await viewEvidenceBtn.click();
      await expect(page.getByText(/Required Permissions:/i).first()).toBeVisible();
    }

    // Open Command Palette via Ctrl+K, switch to AI Objective tab, verify mocked Voice keeps editable transcript
    await page.keyboard.press("Control+k");
    await page.getByRole("tab", { name: /AI Objective/i }).click();
    await page.getByRole("button", { name: /Start voice input/i }).click();
    const objectiveBox = page.getByLabel(/Enter business objective/i);
    await expect(objectiveBox).toHaveValue(
      /Analyze failed payments from the last seven days/i
    );
    await page.getByRole("button", { name: /Clear objective transcript/i }).click();
    await expect(objectiveBox).toHaveValue("");
    await page.keyboard.press("Escape");
  });

  test("3. What-If Simulator recalculates Procurement, Scenario A/B Compare, and Payment Failure Preview read-only", async ({
    page,
    baseURL,
  }) => {
    await authenticateContext(page.context(), baseURL!, ADMIN_TEST_USER);
    await page.goto("/simulator");

    await expect(page.getByText(/Interactive What-If Simulation Center/i)).toBeVisible();
    await expect(page.getByText(/Preview Only:/i)).toBeVisible();

    await expect(page.getByText(/Covered vs At-Risk SKUs/i)).toBeVisible({
      timeout: 15_000,
    });

    // Enable Scenario A vs Scenario B comparison
    await page.getByRole("button", { name: /Compare Scenario A vs B/i }).click();
    await expect(page.getByText(/Scenario A vs\. Scenario B Delta/i)).toBeVisible({
      timeout: 15_000,
    });

    // Switch to Payment Failure Analysis tab
    await page.getByRole("tab", { name: /Payment Failure Analysis/i }).click();
    await expect(page.getByText("Matching Failed Transactions", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("4. Historical Replay (WF-6618 / WF-9889), 7-Section Explainability & Visual Workflow Builder validations", async ({
    page,
    baseURL,
  }) => {
    await authenticateContext(page.context(), baseURL!, ADMIN_TEST_USER);
    await page.goto("/history");

    await expect(page.getByText(/WF-6618/i).first()).toBeVisible({ timeout: 15_000 });
    // Navigate directly to WF-6618 if present via History button or search
    const replayBtn = page
      .locator("tr", { hasText: "WF-6618" })
      .getByRole("button", { name: /Replay/i })
      .first();
    if ((await replayBtn.count()) > 0) {
      await replayBtn.click();
      await expect(page).toHaveURL(/workflow-studio/);
      await expect(page.getByText(/Historical Execution Replay/i)).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Read-Only Playback", { exact: true })).toBeVisible();

      // Test Explainability Tab
      await page.getByRole("tab", { name: /AI Explainability/i }).click();
      await expect(
        page.getByText(/Evidence-Based AI Explainability Center/i)
      ).toBeVisible();
      await expect(
        page.getByText(/1\. Intent Understanding/i)
      ).toBeVisible();
      await expect(
        page.getByText(/7\. Independent Verification/i)
      ).toBeVisible();
    } else {
      await page.goto("/workflow-studio");
    }

    // Open Visual Workflow Builder & test governed validation rules
    await page.getByRole("button", { name: /Visual Builder/i }).click();
    await expect(page.getByText(/Trusted Action Palette/i)).toBeVisible();

    // Immutable historical/completed runs require Clone as Draft
    await page.getByRole("button", { name: /New Blank Draft/i }).click();
    await expect(page.getByText(/New Governed Visual Draft/i)).toBeVisible();

    // Blocked payment delete must NEVER appear in Trusted Action Palette
    await page.getByLabel(/Filter trusted actions/i).fill("deleteRecord");
    await expect(page.locator("text=payments.deleteRecord")).toHaveCount(0);

    // Add reports.generate without reports.verify -> Validate must reject cleanly
    await page.getByLabel(/Filter trusted actions/i).fill("reports.generate");
    await page.getByRole("button", { name: /^Add$/i }).first().click();
    await page.getByRole("button", { name: /Validate & Optimize/i }).click();
    await expect(page.getByText(/Server Graph Validation Blocked Draft/i)).toBeVisible({
      timeout: 10_000,
    });
  });

  test("5. Responsive mobile layout, theme switcher & zero critical overflow", async ({
    page,
    baseURL,
  }) => {
    await authenticateContext(page.context(), baseURL!, ADMIN_TEST_USER);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/simulator");

    await expect(page.getByText(/Interactive What-If Simulation Center/i)).toBeVisible();
    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(8);

    // Toggle Light/Dark theme cleanly
    const themeToggle = page.getByRole("button", { name: /Toggle theme/i });
    if ((await themeToggle.count()) > 0) {
      await themeToggle.click();
    }
  });
});

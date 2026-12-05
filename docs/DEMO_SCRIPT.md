# IntentFlow OS — 5-Minute Hackathon Demonstration Script (`SNH-WD-05`)

**Tagline**: *Stop navigating. Start accomplishing.*  
**Recommended Account**: Administrator (`rohan.mehta@bharatmart.in`) or Manager (`ananya.rao@bharatmart.in`) + Analyst (`kavya.iyer@bharatmart.in`) for role contrast.

---

## Pre-Demo Verification Checklist (2 Minutes Before Stage)
1. Ensure local dev server (`npm run dev`) or production deployment is running and `/api/health` shows `"connected": true`.
2. Sign in at `/login` as **Rohan Mehta (Administrator · BharatMart)**.
3. Verify `/performance` shows **"Controlled Analytics Failure Simulation: Primary Healthy"** before starting.
4. Keep historical completed backup tabs or workflow IDs ready (`WF-9889` and `WF-6618`) in case external Gemini API quota/network stalls.

---

## Timed Presentation Walkthrough (5:00 Total)

### `0:00 – 0:30` · The Problem with Page-Based Enterprise Navigation
- **Page**: `/` (Landing Page) -> `/login` -> `/dashboard`
- **Speaking Script**:
  > "Enterprise operators spend hours clicking through disconnected tables, filters, supplier tabs, and manual forms just to finish one business goal. Even worse, adding a chat widget on top of an app doesn't solve navigation—chatbots either hallucinate actions or lack permissions and verification. IntentFlow OS (`SNH-WD-05`) replaces multi-page clicking with intent-native workflow compilation: *Stop navigating. Start accomplishing.*"

### `0:30 – 1:00` · Intent-Native Architecture
- **Page**: `/` (`#architecture`) or `/intent`
- **Speaking Script**:
  > "In IntentFlow OS, Gemini is never allowed to run arbitrary SQL, shell commands, or code. Gemini proposes structured intent JSON; our deterministic TypeScript backend resolves Asia/Kolkata dates against tenant boundaries, maps capabilities through a 28-action typed Universal Action Registry, plans a validated DAG, optimizes it with bounded Dijkstra, checks server RBAC, independently verifies database outcomes, and generates a purpose-built workspace."

### `1:00 – 2:15` · Payment Investigation, Optimization & Adaptive Workspace (Scenario A)
*(Expected live execution: ~5s Gemini + ~6–10s deterministic execution)*
- **Page**: `/intent` -> `/workflow-studio` -> `/workspace`
- **Objective to Enter**:
  ```text
  Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.
  ```
- **Actions**:
  1. Click **Interpret Objective** -> point out extracted entities, `last_7_days` India timezone resolution, and zero hallucinated actions.
  2. Click **Plan & Optimize Workflow** -> open `/workflow-studio` and toggle **Original** vs **Optimized** DAG view (pruned redundant hops via `exact-dijkstra-bounded`, preserved mandatory verification & finance notification).
  3. Click **Execute Workflow** -> open **Adaptive Workspace (`/workspace`)** via the navigation directive.
- **Expected Result**: Real failed INR payment breakdown by gateway/cause, independently verified report in PostgreSQL, in-app Finance department notification, and dynamic payment workspace with CSV/PDF exports.

### `2:15 – 3:15` · Inventory Stockouts, Supplier Comparison & Human-in-the-Loop Approval (Scenario B)
*(Expected live execution: ~8–12s up to pause -> instant resume after Manager/Admin approve)*
- **Page**: `/intent` -> `/approvals` -> `/purchase-orders`
- **Objective to Enter**:
  ```text
  Identify products likely to run out of stock in the next seven days, compare suitable suppliers, create a draft purchase order and request manager approval.
  ```
- **Speaking Script & Actions**:
  1. Plan and execute -> workflow forecasts at-risk SKUs, filters **product-compatible suppliers** via `SupplierProduct`, groups separate supplier PO drafts cleanly, and **pauses safely in `AWAITING_APPROVAL`** (non-terminal).
  2. Open **`/approvals`** -> show the What-If impact preview (INR financial impact labeled simulated, affected line items, SHA-256 `parameterHash`) and click **Approve Request**.
  3. Click **Resume Workflow** -> `purchaseOrders.approveDraft` verifies `APPROVED` drafts **without** unrequested automatic submission (`purchaseOrders.submit` stays excluded).

### `3:15 – 4:00` · Controlled Failure & Self-Healing Recovery (Scenario H / G)
*(Expected live execution: ~10–21s)*
- **Page**: `/performance` -> click **Run Controlled Fault -> Fallback Demo** (with `analytics.compareRevenue` selected)
- **Speaking Script & Actions**:
  > "What if a primary analytics service fails mid-workflow? Under our dev/demo Scenario H simulator on Performance Lab, we inject a controlled 504 failure on `analytics.compareRevenue`. Our engine classifies the error as `RECOVERABLE`, executes bounded exponential-backoff retries, transparently falls back to `ledger.ordersDirectCompareFallback` over live PostgreSQL `Order` records, independently verifies revenue math, and logs the full recovery trace."
- **Expected Result**: Inline recovery banner shows `COMPLETED (Verified: true)` and `[RECOVERABLE] AUTHORIZED_FALLBACK -> ledger.ordersDirectCompareFallback`.

### `4:00 – 4:30` · Security Boundaries, Policy Enforcement & Audit Trail
- **Page**: `/intent` -> `/audit`
- **Objective to Enter** (Scenario E):
  ```text
  Delete all failed payment records permanently.
  ```
- **Speaking Script & Actions**:
  1. Submit -> **immediately blocked** (`BLOCKED`) with immutable financial ledger policy explanation and zero DB mutation.
  2. Open **`/audit`** -> toggle **Recovery Only** and inspect redacted audit records showing actor, role, original objective, fallback action, and verification outcome.

### `4:30 – 5:00` · Real Performance Lab Metrics & Conclusion
- **Page**: `/performance`
- **Speaking Script**:
  > "Finally, in Performance Lab we never fabricate numbers: optimizer cost estimates are strictly separated from measured Gemini interpretation, planning, execution, verification, recovery, and human-approval waiting times against recorded manual baselines. Missing baselines report honestly; zero baselines never divide by zero. IntentFlow OS proves that AI-native navigation can be faster, safer, auditable, and resilient: *Stop navigating. Start accomplishing.*"

---

## Backup & Contingency Plans

1. **Internet or Gemini API Quota/Timeout Contingency**:
   - Navigate directly to **`/workflow-studio`** or **`/history`** and open the **previously recorded** verified executions:
     - **`WF-9889`** *(previously verified)*: Shows inventory shortage detection, supplier comparison, 8 supplier-grouped PO drafts, Manager approval, and verified `COMPLETED` status without auto-submission.
     - **`WF-6618`** *(previously verified)*: Shows controlled Scenario H analytics failure, `RECOVERABLE` classification, bounded retry, `ledger.ordersDirectCompareFallback` execution on real PostgreSQL orders, independent verification, and `COMPLETED` status.
   - *(Always identify `WF-9889` and `WF-6618` explicitly as previously recorded executions, not live re-runs.)*
   - Note: `/performance` -> **"Run Controlled Fault -> Fallback Demo"** plans directly without needing a live Gemini call!
2. **Vercel Serverless Cold-Start / Timeout Contingency**:
   - Keep a local terminal ready (`npm run dev`) on `http://localhost:3000` pointing at Supabase PostgreSQL so multi-step live runs never hit serverless function timeouts.
3. **Database Connectivity Contingency**:
   - Visit `/api/health` before starting. If Supabase pooler is temporarily unreachable during offline demos in local dev (`NODE_ENV=development`), `/api/health` switches cleanly to `"mode": "local-seeded-fallback"` so read modules stay responsive.

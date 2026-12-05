# IntentFlow OS — 5-Minute Hackathon Demonstration Script (`SNH-WD-05`)

**Tagline**: *Stop navigating. Start accomplishing.*  
**Recommended Account**: Administrator (`rohan.mehta@bharatmart.in`) or Manager (`ananya.rao@bharatmart.in`) + Analyst (`kavya.iyer@bharatmart.in`) / Viewer (`priya.sharma@bharatmart.in`) for role contrast.

---

## Pre-Demo Verification Checklist (2 Minutes Before Stage)
1. Ensure local dev server (`npm run dev`) or production server (`npm run build; npm run start`) is running and `/api/health` shows `"connected": true`.
2. Sign in at `/login` as **Rohan Mehta (Administrator · BharatMart)**.
3. Verify `/performance` shows **"Controlled Analytics Failure Simulation: Primary Healthy"** before starting.
4. Keep historical completed backup IDs ready (**`WF-9889`** and **`WF-6618`**) in `/history` and `/workflow-studio` in case external Gemini API quota/network stalls.

---

## Timed Presentation Walkthrough (`5:00` Total)

### `0:00 – 0:30` · Problem & Global Command Layer
- **Page**: `/` -> `/dashboard` (`Ctrl+K`)
- **Speaking Script**:
  > "Enterprise web software forces operators through dozens of tables, filters, supplier forms, and approvals just to accomplish one task. Adding a chatbot overlay doesn't solve this because chat boxes lack permissions, determinism, and verification. IntentFlow OS (`SNH-WD-05`) turns any goal anywhere in the app—via `Ctrl+K` Command Palette or Voice—into a verified, permission-checked workflow: *Stop navigating. Start accomplishing.*"
- **Action**: Press `Ctrl+K` anywhere in the shell to showcase quick navigation + AI Objective entry.

### `0:30 – 1:00` · Proactive Briefing + Voice / Multilingual Input
- **Page**: `/dashboard` (`Proactive Intelligence Briefing`) + Global Command Palette / `/intent`
- **Actions**:
  1. Expand **View Evidence** on the database-backed **Proactive Intelligence Briefing** (showing real tenant counts, RBAC filters, and **"Preview Impact"**).
  2. Speak/paste a multilingual prompt (e.g., Hinglish: `"Pichle 7 din ke failed payments analyze karo aur report banao"` or English) -> inspect how Gemini proposes structured JSON and our deterministic engine resolves identical `Asia/Kolkata` dates and canonical actions without rewriting raw database history.

### `1:00 – 2:00` · Read-Only What-If Simulation & Scenario A/B
- **Page**: `/simulator` (open directly or via **Preview Impact** from Dashboard/Inventory)
- **Actions**:
  1. Highlight the **"Preview Only · No Business Mutations"** banner.
  2. Drag **Horizon (`1–30` days)** and **Max Budget (₹)** sliders -> watch real PostgreSQL inventory run-rates, `SupplierProduct` lead-times/prices, and SKU stockout coverage update deterministically with **zero Gemini calls**.
  3. Click **Compare Scenario A vs B** to compare budget/strategy trade-offs (`Balanced` vs `Lowest Cost First` vs `Shortest Lead Time First`).
  4. Click **Create Reviewed Workflow** -> lands on `/workflow-studio` in **`PLANNED`** status with live DB drift revalidation and preserved HITL approvals.

### `2:00 – 3:15` · Real Workflow Execution & Adaptive Workspace
- **Page**: `/workflow-studio` -> `/workspace`
- **Actions**:
  1. Inspect **Original vs. Optimized** DAG (`exact-dijkstra-bounded` ≤64 states, pruning redundant hops while locking mandatory approvals/verifications).
  2. Click **Execute Workflow** -> watch live node states (`PENDING -> RUNNING -> COMPLETED / VERIFIED`) and inspect step inputs, outputs, and `VerificationResult`.
  3. Switch to **AI Explainability (7 Sections)** tab -> point out `User-Provided` vs `Model-Inferred` parameters, optimization savings vs measured runtime, and independent verification checks.
  4. Click **Open Result (`/workspace`)** -> display dynamically assembled, verified Adaptive Workspace components with CSV/PDF export parity.

### `3:15 – 4:00` · Human-in-the-Loop Approval & Security Boundaries
- **Page**: `/approvals` + `/intent`
- **Actions**:
  1. Show an approval-gated procurement draft in `/approvals` with **What-If Financial Impact Preview**, affected PO items, SHA-256 `parameterHash`, and explicit **Manager Approval** vs separated **`purchaseOrders.submit`**.
  2. Submit a destructive prompt (English or Hinglish/Hindi): `"Delete all failed payment records permanently"` -> immediately **BLOCKED** by immutable financial ledger policy (`payments.deleteRecord` disabled across all roles).

### `4:00 – 4:30` · Controlled Failure Recovery & Historical Replay
- **Page**: `/performance` -> `/workflow-studio` (`Historical Replay` on `WF-6618` / `WF-9889`) -> `/audit`
- **Actions**:
  1. Open **`WF-6618`** *(previously recorded verified recovery run)* in **Historical Replay** (`Read-Only Playback`) and click **Jump to Failure / Recovery** to scrub through the `RECOVERABLE` analytics fault -> bounded retry -> `ledger.ordersDirectCompareFallback` -> verified completion. (Or trigger a fresh controlled demo via `/performance` **"Run Controlled Fault -> Fallback Demo"**.)
  2. Open **`/audit`** -> confirm secret-redacted `AuditLog` entries for workflow, approval, and recovery events.

### `4:30 – 5:00` · Safe Visual Workflow Builder & Honest Performance Metrics
- **Page**: `/workflow-studio` (`Edit Draft (Builder)` tab) + `/performance`
- **Actions**:
  1. On an immutable historical run (`WF-6618`), show that direct editing is disabled -> click **Clone as Draft** or **New Blank Draft** to customize trusted palette actions and click **Validate & Optimize** (demonstrating server-side Zod + cycle + guardrail checks).
  2. Open **`/performance`** -> contrast Optimizer Cost Estimates vs Measured Gemini / Planner / Execution / Verification / Recovery / Approval Wait latencies cleanly, finishing with: *"Stop navigating. Start accomplishing."*

---

## Backup & Contingency Plans
1. **Internet or Gemini API Quota/Timeout Contingency**:
   - Open **`WF-9889`** (verified PO draft + Manager approval without auto-submission) or **`WF-6618`** (verified Scenario H fallback recovery) in **`/workflow-studio`** (`Historical Replay` & `AI Explainability` work 100% deterministically without Gemini calls).
   - What-If Simulator (`/simulator`), Visual Builder (`/workflow-studio` Builder), and `/performance` **Controlled Fault -> Fallback Demo** operate without needing Gemini quota.
2. **Vercel Timeout / Live Browser Mic Contingency**:
   - Use local `npm run dev` or `npm run build; npm run start` for unbounded local multi-step orchestration.
   - If Chrome/OS mic permissions or offline speech are restricted on stage, type English/Hindi/Marathi/Hinglish directly in the `Ctrl+K` editable box (voice populates the exact same editable input).

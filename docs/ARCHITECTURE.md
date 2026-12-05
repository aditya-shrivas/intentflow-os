# IntentFlow OS — System Architecture (`SNH-WD-05`)

> **Stop navigating. Start accomplishing.**

IntentFlow OS compiles natural-language operational objectives into verified, shortest-valid execution workflows backed by PostgreSQL, server-side RBAC, human-in-the-loop approvals, self-healing recovery, and generative task workspaces.

---

## 1. High-Level End-to-End Architecture

```mermaid
flowchart LR
    U[User / Browser Shell] -->|Natural Objective + Context| API[/api/intents/interpret & /api/workflows/plan]
    API --> AUTH[Server RBAC & Tenant Isolation]
    AUTH --> GEM[Gemini Provider: Structured Intent JSON]
    GEM --> DATE[Deterministic Asia/Kolkata Date Resolver]
    DATE --> REG[Typed Universal Action Registry]
    REG --> DAG[DAG Workflow Planner]
    DAG --> OPT[Bounded Dijkstra Optimizer]
    OPT --> ENG[Deterministic Execution Engine]
    ENG -->|Approval Gate| HITL[Human Approval Center]
    HITL -->|Approved Hash| ENG
    ENG -->|Simulated/Transient Fault| REC[Self-Healing Recovery & Ledger Fallback]
    REC --> VER[Independent Post-Execution Verification]
    ENG --> VER
    VER --> WS[Adaptive Generative Workspace]
    VER --> AUD[Redacted Audit Trail & Performance Lab]
    ENG --> DB[(Supabase PostgreSQL via Prisma)]
```

---

## 2. Intent Interpretation & Context Pipeline

1. **Context Extraction (`src/lib/intent/context-engine.ts`)**: Captures `currentRoute`, filters, active workflow, and `selectedRecordIds`. Validates and strips cross-tenant `selectedRecordIds` against PostgreSQL before planning.
2. **Gemini Structured Parsing (`src/lib/ai/gemini-provider.ts`, `src/lib/intent/intent-engine.ts`)**: Calls `@google/genai` server-side using Zod schema validation (`StructuredIntentSchema`), configured model `gemini-3.5-flash-lite`, deadline + per-attempt timeout, and Gemini-only fallback (`gemini-3.5-flash`) with exponential backoff on `429`/`503`.
3. **Deterministic Guardrails & Date Resolution (`src/lib/intent/date-resolver.ts`)**:
   - Resolves relative intervals (`today`, `last_7_days`, `this_month`, `last_month`, `next_7_days`) deterministically in `Asia/Kolkata`.
   - Enforces compound objective preservation (`requestedOperations`), detects ambiguous objectives (`CLARIFICATION_REQUIRED`), and rejects restricted actions (`BLOCKED`, e.g., `payments.deleteRecord`) or prompt-injection attempts.

---

## 3. Universal Action Registry, DAG Planner & Bounded Optimization

- **Action Registry (`src/lib/actions/registry.ts`) & Integration Studio (`src/lib/services/integrations.service.ts`)**:
  - 28 built-in typed actions plus validated trusted preset support (`registerTrustedCapabilityPreset`).
  - Every `ActionDefinition` declares Zod `inputSchema`/`outputSchema`, `requiredPermissions`, `riskLevel` (`READ`, `WRITE`, `APPROVAL_REQUIRED`, `BLOCKED`), `retryBehavior`, `execute`, and independent `verify`.
  - Mandatory security/verification guardrails (`payments.deleteRecord`, `reports.verify`, `purchaseOrders.approveDraft`, `purchaseOrders.submit`) are locked against disabling.
- **DAG Planner (`src/lib/workflow/planner.ts`)**:
  - Compiles structured intents into dependency-verified steps (e.g., `inventory.identifyShortages -> suppliers.compare -> purchaseOrders.createDraft -> purchaseOrders.requestApproval -> navigation.openWorkspace`).
  - Separates draft authorization (`purchaseOrders.approveDraft`) from explicit PO submission (`purchaseOrders.submit`).
  - Validates acyclic ordering (Kahn's algorithm), unknown actions, output reference resolution, and tenant/permission constraints.
- **Shortest Valid Optimizer (`src/lib/workflow/optimizer.ts`)**:
  - Uses explicit multi-factor cost scoring (user interaction, estimated latency, API calls, redundancy penalty, risk cost).
  - Executes **`exact-dijkstra-bounded`** (up to 64 explored search states) with **`dependency-heuristic`** fallback while preserving mandatory hard constraints (mutations, approvals, verifications).

---

## 4. Execution, Verification, Approval & Recovery Lifecycles

```mermaid
stateDiagram-v2
    [*] --> PLANNED
    PLANNED --> RUNNING: Atomic Step Claim (PENDING -> RUNNING)
    RUNNING --> AWAITING_APPROVAL: APPROVAL_REQUIRED Gate
    AWAITING_APPROVAL --> RUNNING: Authorized Manager/Admin Approve + Matching Param Hash
    AWAITING_APPROVAL --> BLOCKED: Rejected / Expired / Hash Changed
    RUNNING --> RECOVERING: Transient or RECOVERABLE Fault
    RECOVERING --> RUNNING: Bounded Retry (Read-Only) or Authorized Fallback
    RUNNING --> VERIFYING: Independent DB Postcondition Check
    VERIFYING --> COMPLETED: All Steps Verified
    RUNNING --> PARTIALLY_COMPLETED: Cancelled / Blocked After Partial Progress
    RUNNING --> FAILED: Unrecoverable Step Failure
```

### Key Reliability & Governance Guarantees
- **Approval Lifecycle (`src/lib/services/approvals.service.ts`)**: Computes SHA-256 `parameterHash`, generates deterministic What-If previews (`/api/approvals/preview`), checks requester separation of duties on high-value approvals (`>= ₹5,00,000`), invalidates stale approvals if parameters change, and expires overdue approvals.
- **Self-Healing Recovery (`src/lib/workflow/recovery.ts`)**:
  - Classifies errors: `RETRYABLE`, `RECOVERABLE`, `CLARIFICATION_REQUIRED`, `AUTHORIZATION_REQUIRED`, `TERMINAL`.
  - Runs bounded jittered retries ONLY on `IDEMPOTENT_RETRY` reads.
  - Invokes tenant-scoped PostgreSQL read-only fallbacks (`ledger.ordersDirectCompareFallback`, `ledger.ordersDirectAggregateFallback`, `ledger.orderItemsRankFallback`, `ledger.paymentsDirectAggregateFallback`).
  - Reconciles interrupted `RUNNING` steps (`reconcileUncertainWrite` + `STALE_CLAIM_RECOVERY`) using configurable `staleClaimAgeMs` without stealing active locks.
  - Supports Admin-only, dev/demo-gated controlled Scenario H fault simulation via Performance Lab (`/performance`).

---

## 5. Adaptive Generative UI, Telemetry, Audit & Security Model

- **Adaptive Workspace (`src/lib/workspace/component-registry.ts`, `src/lib/workspace/workspace-engine.ts`)**: Maps executed workflow results into 4 deterministic workspaces (`PAYMENT_INVESTIGATION`, `INVENTORY_INTELLIGENCE`, `REVENUE_INTELLIGENCE`, `SUPPORT_OPERATIONS`) built from 17 Zod-validated trusted component specs without executing arbitrary JSX/HTML/URLs or duplicating writes on refresh.
- **Security Model (`src/lib/auth/rbac.ts`, `src/lib/auth/session-cookie.ts`, `src/proxy.ts`)**:
  - 5 roles (`Viewer`, `Analyst`, `Support Executive`, `Manager`, `Administrator`) stored in PostgreSQL `OrganizationMembership`.
  - Supabase Auth primary authentication with HTTP-only session cookie fallback allowed **only** in dev/test (`NODE_ENV !== "production"`).
  - Sensitive field redaction (`redactSensitiveValue`) on all structured `AuditLog` entries (`src/lib/services/audit.service.ts`).
- **PostgreSQL Persistence (`prisma/schema.prisma`)**: 28 relational models spanning core ERP entities (`Organization`, `User`, `OrganizationMembership`, `Customer`, `Product`, `Inventory`, `InventoryMovement`, `Order`, `OrderItem`, `Payment`, `Supplier`, `SupplierProduct`, `PurchaseOrder`, `PurchaseOrderItem`, `SupportTicket`, `Report`, `Notification`) and intent/engine tables (`Intent`, `Workflow`, `WorkflowStep`, `StepDependency`, `ActionDefinition`, `Approval`, `VerificationResult`, `AuditLog`, `WorkflowCheckpoint`, `PerformanceMetric`, `Integration`).

---

## 6. Universal Intelligence, Simulation, Replay & Explainability Extensions

- **Command Palette, Voice & Multilingual (`src/components/layout/command-palette.tsx`, `src/components/shared/voice-input-control.tsx`, `src/lib/intent/intent-engine.ts`)**: `Ctrl+K` palette offers zero-AI authorized quick navigation alongside reviewed objective interpretation with Web Speech API (`en-IN`, `hi-IN`, `mr-IN`) and canonical Hindi/Marathi/Hinglish/English intent mapping.
- **Proactive Intelligence Briefing (`src/lib/services/recommendations.service.ts`, `/api/recommendations`)**: Zero-AI deterministic PostgreSQL rule evaluation across Payments, Inventory, Revenue, Support (`slaRemainingHours`), and Governance without auto-mutation.
- **What-If Simulation Center (`/simulator`, `src/lib/services/simulator.service.ts`)**: Read-only procurement strategy/budget/lead-time scenario comparison, payment denominator preview, and live-revalidated conversion into reviewed `PLANNED` workflows.
- **Read-Only Replay & 7-Section Explainability (`src/lib/services/workflow-evidence.service.ts`, `/api/workflows/[id]/evidence`)**: Chronological playback from persisted database logs/verifications/approvals with compressed stepping and evidence-grounded explainability.


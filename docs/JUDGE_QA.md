# IntentFlow OS — Judge Questions & Technical Answers

All answers below describe **actual implemented behavior** in this repository.

---

### 1. What problem does IntentFlow OS solve?
Enterprise web apps force users through repetitive manual paths across tables, date pickers, cross-module forms, and approvals to finish a single task. IntentFlow OS (`SNH-WD-05`) compiles a natural-language business objective into the shortest valid, permission-checked, verified, and auditable workflow that updates real application state.

### 2. Why is it different from a chatbot?
A chatbot talks about data or emits unvalidated text. IntentFlow OS is an **intent-native execution platform**: Gemini can only output structured JSON matching a strict Zod schema. Deterministic TypeScript code maps intents into typed registry actions, verifies RBAC and tenant ownership, enforces human approvals, executes shared services against PostgreSQL, independently verifies results, and renders a structured dynamic UI.

### 3. Why is it different from conventional navigation?
Conventional navigation requires humans to discover routes, set filters, join supplier/SKU tables manually, and track progress across screens. IntentFlow OS collapses multi-screen workflows into one validated execution DAG while keeping all traditional manual UI screens active over the exact same backend services.

### 4. How does Gemini interpret objectives?
`src/lib/ai/gemini-provider.ts` uses `@google/genai` server-side with `gemini-3.5-flash-lite` (and Gemini-only fallback `gemini-3.5-flash`), enforcing `timeoutMs`, overall deadline `totalDeadlineMs`, bounded retries on `429`/`503`, and compact prompts containing user role permissions, current UI route/selected IDs, and available action IDs—never raw database tables.

### 5. How are structured intents validated?
`StructuredIntentSchema` (Zod) validates every Gemini JSON response in `src/lib/intent/intent-engine.ts`. Unknown capabilities are filtered against the registry, compound sub-requests (`requestedOperations`) are checked so operations aren't silently dropped, dates are resolved deterministically in `Asia/Kolkata`, and cross-tenant `selectedRecordIds` are stripped against PostgreSQL (`context-engine.ts`).

### 6. How is the action registry designed?
`src/lib/actions/registry.ts` defines 28 strongly typed `ActionDefinition` entries (+ extensible vetted presets in `integrations.service.ts`). Each entry binds a Zod `inputSchema`, `outputSchema`, `requiredPermissions`, `riskLevel` (`READ | WRITE | APPROVAL_REQUIRED | BLOCKED`), `retryBehavior`, deterministic `execute`, and independent `verify`.

### 7. How is a DAG generated?
`src/lib/workflow/planner.ts` maps structured intents and context parameters into explicit workflow steps with `dependsOn` edges and `${step.field}` parameter references (for example, `inventory.identifyShortages -> suppliers.compare -> purchaseOrders.createDraft -> purchaseOrders.requestApproval`). Draft approval (`purchaseOrders.approveDraft`) is explicitly separated from optional submission (`purchaseOrders.submit`).

### 8. How does dependency resolution work?
Steps declare explicit `dependsOn` keys persisted as `StepDependency` rows in PostgreSQL. Before claiming a step, `engine.ts` ensures every upstream dependency has completed and produced outputs in `outputsByStepKey`, then resolves `${stepKey.path}` templates safely (including array IDs such as `productIds` and `purchaseOrderIds`).

### 9. Why use bounded Dijkstra optimization?
Exhaustive planning over dynamic action graphs grows combinatorially. `src/lib/workflow/optimizer.ts` models action subset/ordering choices as a shortest-path search (`exact-dijkstra-bounded`) capped at **64 states**, pruning redundant reads and unnecessary navigation hops in milliseconds while falling back cleanly to `dependency-heuristic` if the bound is hit.

### 10. What are the optimizer cost components?
Each candidate edge combines deterministic costs: user interaction friction, estimated step latency, API call overhead, redundant-action penalties, and risk/approval cost. These **estimated** optimizer costs are explicitly separated from real measured execution latencies in Performance Lab.

### 11. Is the generated path globally optimal?
Within the explored **bounded state space (≤64 states)** and hard-constraint rules (never skipping required mutations, approvals, or independent verifications), `exact-dijkstra-bounded` returns the lowest-cost valid graph; if a graph exceeds the 64-state bound, `dependency-heuristic` provides a fast deterministic valid path. So it is **optimal within the bounded search space**, not claimed as an unbounded global optimum over arbitrary external domains.

### 12. How are permissions enforced?
Permissions (`Viewer`, `Analyst`, `Support Executive`, `Manager`, `Administrator`) live in PostgreSQL `OrganizationMembership` and are resolved server-side in `requireAuthContext` (`src/lib/auth/rbac.ts`). Checks occur in: (1) API route entrypoints, (2) intent action filtering, (3) planner validation, (4) runtime step revalidation before execution, and (5) approval decision authorization.

### 13. How is tenant isolation maintained?
Every query, mutation, report, approval, audit record, notification, checkpoint, and telemetry row includes `organizationId`. Context `selectedRecordIds` from the browser are re-queried against PostgreSQL (`context-engine.ts`), cross-tenant IDs are stripped, and workflow continuation/lookup verifies `organizationId` equality (`403`/`null` on mismatch).

### 14. How are prompt injections handled?
`intent-engine.ts` detects policy-override / system-prompt bypass / raw-SQL / code-execution language upfront and marks injected prompts `BLOCKED`, never passes raw prompts to SQL or `eval`, validates Gemini output strictly via Zod against registered action IDs, and validates all permissions server-side regardless of LLM output.

### 15. How are hallucinated actions prevented?
The planner and engine (`validateWorkflowGraph`) reject any `actionKey` not found in `ActionRegistry`, not marked `implemented && executable`, or disabled in Integration Studio (`disabledActionSet`). Gemini cannot invent endpoints, functions, or schemas.

### 16. How does human approval work?
Steps with `approvalRequired: true` pause the workflow in **`AWAITING_APPROVAL`** (a non-terminal paused state) and create a persistent `Approval` row bound to a SHA-256 `parameterHash` and expiration timestamp (`approvals.service.ts`). In `/approvals` or `/workspace`, Managers/Administrators inspect a deterministic What-If preview before approving/rejecting. Separation of duties blocks requesters from self-approving high-value (`>= ₹5,00,000`) or dual-controlled requests unless decided by another authorized approver/Admin. Changed parameters automatically invalidate prior approvals.

### 17. How does independent verification work?
Nearly every significant read/mutation step runs a dedicated `verify(ctx, input, output)` handler after execution that **independently re-queries PostgreSQL** (e.g., comparing returned failed payment counts/causes, live revenue recalculations, supplier compatibility, PO line totals/status, ticket assignments, and report contents) and saves `VerificationResult` rows containing both `expectedJson` and `observedJson`.

### 18. How does self-healing recovery work?
`src/lib/workflow/recovery.ts` classifies faults (`RETRYABLE`, `RECOVERABLE`, `CLARIFICATION_REQUIRED`, `AUTHORIZATION_REQUIRED`, `TERMINAL`). `IDEMPOTENT_RETRY` reads perform bounded exponential-backoff retries with jitter. Approved analytics actions fall back to real tenant-scoped PostgreSQL handlers (`ledger.ordersDirectCompareFallback`, `ledger.ordersDirectAggregateFallback`, `ledger.orderItemsRankFallback`, `ledger.paymentsDirectAggregateFallback`). All recovery steps are logged in `AuditLog` (`RECOVERED`).

### 19. What happens when Gemini fails?
`gemini-provider.ts` retries transient `429`/`503` failures up to `maxRetries` within `totalDeadlineMs`, automatically tries configured `GEMINI_FALLBACK_MODELS` (`gemini-3.5-flash`), and if all Gemini calls still fail, surfaces structured provider errors (`AiTimeoutError`, `AiRateLimitError`, `AiUnavailableError`) cleanly to the UI without fabricating intent results.

### 20. What happens when a business API fails?
The workflow engine classifies the error. If transient and read-idempotent, it retries with jitter; if a verified fallback exists (`analytics.*`, `payments.analyzeFailures`), it recovers seamlessly against PostgreSQL; otherwise it persists failure diagnostics (`WorkflowDiagnostics`) cleanly with `FAILED` or `PARTIALLY_COMPLETED` status so prior progress isn't lost.

### 21. How are duplicate side effects prevented?
Mutating steps declare `retryBehavior: "IDEMPOTENCY_KEY"` and receive deterministic `${workflowId}:${stepKey}` idempotency keys persisted across `WorkflowCheckpoint`, `PurchaseOrder`, `Report`, `Notification`, and `Approval` tables. Already-completed steps reuse persisted checkpoint outputs when resumed.

### 22. How does checkpoint continuation work?
Before executing a step, `engine.ts` checks for `StepStatus.COMPLETED` outputs and PostgreSQL `WorkflowCheckpoint` state, skipping completed steps cleanly. If a previous invocation crashed mid-step (`StepStatus.RUNNING`), after `staleClaimAgeMs` expires the engine first runs `reconcileUncertainWrite` (checking whether the report/PO/approval already persisted) before safely releasing and reclaiming the step—never stealing active locks (`ageMs < staleClaimAgeMs`).

### 23. How does dynamic UI generation work?
`src/lib/workspace/workspace-engine.ts` maps executed workflow domain and steps into one of 4 purpose-built templates using 17 Zod-validated trusted components (`src/lib/workspace/component-registry.ts`). `validateDynamicWorkspace` strips unknown components, blocks unsafe URLs/scripts, and enforces RBAC on actions/bindings. Refreshing `/workspace` re-reads persisted records without re-running mutations.

### 24. How are performance improvements measured?
`src/lib/services/performance.service.ts` records real PostgreSQL `PerformanceMetric` rows splitting Gemini latency, planner latency, execution latency, verification latency, recovery latency, and human approval waiting time (`decidedAt - createdAt`), alongside stopwatch-timed manual navigation baselines. Missing/zero baselines show `"Baseline not recorded"` (no division by zero); incomplete workflows never report speedup %; slower runs honestly display negative improvements.

### 25. How can new trusted capabilities be registered?
Administrators open **Integration Studio (`/integrations`)** to inspect schemas, toggle non-locked capabilities, test read-only handlers live (`mode: "test_readonly"`), or register vetted trusted presets (`registerTrustedCapabilityPreset` in `integrations.service.ts`—e.g., parameterized inventory shortage watches) without allowing arbitrary code execution.

### 26. How would the architecture scale?
Read/write services are stateless Next.js handlers backed by PostgreSQL indexes and connection pooling (`pgbouncer=true`). For high-throughput background execution beyond single HTTP lifetimes, the existing PostgreSQL step-claim (`PENDING -> RUNNING`) + `WorkflowCheckpoint` model already supports distributed worker polling without redesigning business logic or database schemas.

### 27. What are the current limitations?
- Financial transactions, payment ledger actions, and PO submissions remain **simulated** inside PostgreSQL (no live payment gateway or ERP webhooks).
- Department notifications are **in-app only** (no SMTP email or Slack push delivery).
- Dynamic workflows map to domain-specific planner templates + trusted component blueprints rather than open-ended arbitrary code generation.
- Custom preset creation in Integration Studio is constrained to vetted preset templates for security.
- Playwright browser UI automation tests have not been run in this phase (verified via 40 passing Vitest API/service/engine integration checks + developer manual QA).

### 28. What are the future improvements?
- Automated Playwright CI test suite covering full browser interactions across dark/light themes.
- Outbound transactional adapters (SMTP notifications, webhook connectors with signed Vault credentials, real ERP sandbox connectors).
- Background queue runner consuming the existing `WorkflowStep` atomic-claim table for multi-minute asynchronous workflows on serverless hosts.
- Multi-branch `AND/OR` conditional workflow planning over arbitrary custom preset graphs.

### 29. What is the business value?
Operations teams reduce multi-page navigation friction, manual filter errors, and orphaned procurement requests into auditable, single-objective workflows with measurable time/click savings, built-in compliance guardrails, and automatic fallback resilience—while preserving traditional manual views on identical data.

### 30. Why should judges select this solution?
Unlike superficial AI chat overlays, IntentFlow OS delivers an **authentic, security-hardened enterprise architecture** for `SNH-WD-05`: real PostgreSQL persistence (28 tables), genuine Gemini structured parsing, bounded Dijkstra DAG optimization, server-enforced 5-role RBAC & tenant isolation, parameter-hashed HITL approvals, self-healing fallback & stale-lock reconciliation, independent DB postcondition verification, honest performance instrumentation, and 40/40 automated integration checks passing cleanly.

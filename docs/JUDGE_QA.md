# IntentFlow OS — Judge Questions & Technical Answers

All answers below reflect **actual implemented and verified behavior** in this repository (`SNH-WD-05`).

---

### 1. What problem does IntentFlow OS solve?
Enterprise apps trap users in multi-page navigation across tables, filters, supplier forms, and approval queues to accomplish single business goals. IntentFlow OS compiles natural-language objectives—spoken or typed from anywhere in the app—into optimized, permission-checked, verified, and self-healing workflows over real PostgreSQL data while keeping manual screens in sync on the same shared services.

### 2. Why is it different from a chatbot?
A chatbot talks in prose or unvalidated sidebars. IntentFlow OS is an **intent-native execution engine**: Gemini only outputs strict Zod-validated structured intent JSON; deterministic TypeScript services handle RBAC, tenant scoping, DAG compilation, optimization, human approvals, PostgreSQL execution, independent postcondition verification, recovery, and purpose-built dynamic workspaces.

### 3. Why is it better than conventional navigation?
Conventional navigation forces users to know routes, pick dates, cross-reference inventory with supplier matrices, and chase statuses across modules. IntentFlow OS collapses multi-screen friction into one validated execution plan with measurable latency/click reduction while letting operators inspect every simulated, live, and historical step cleanly.

### 4. How does Gemini interpret objectives?
`src/lib/ai/gemini-provider.ts` runs `@google/genai` strictly server-side using `GEMINI_API_KEY` and `GEMINI_MODEL` (`gemini-3.5-flash-lite`, with Gemini-only fallback `gemini-3.5-flash`), enforcing per-call timeouts, bounded retries, and compact prompts containing authorized action IDs and context—never raw database tables.

### 5. How are voice and multilingual inputs handled?
The UI uses the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) in `en-IN`, `hi-IN`, or `mr-IN` to dictate directly into an editable text input—no audio files are uploaded to external storage, and typed fallback always works cleanly. Our Gemini prompt and intent engine (`src/lib/intent/intent-engine.ts`) normalize English, Hindi (Devanagari), Marathi, and Hinglish into the exact same canonical actions and `Asia/Kolkata` date windows while keeping security policies uniform across all languages.

### 6. How are context and entity references preserved across screens?
`src/lib/intent/context-engine.ts` merges the active route, page filters, browser `selectedRecordIds`, and `previousIntentId`/`previousWorkflowId`. Every `selectedRecordId` is re-queried against PostgreSQL (`organizationId` filter), silently stripping cross-tenant IDs and triggering `CLARIFICATION_REQUIRED` if ambiguous selections lack valid backing records.

### 7. How is the Universal Action Registry designed?
`src/lib/actions/registry.ts` defines 28 strongly typed `ActionDefinition` operations (+ vetted custom presets via `/integrations`), each declaring Zod `inputSchema`/`outputSchema`, required RBAC permissions, risk tier (`READ | WRITE | APPROVAL_REQUIRED | BLOCKED`), idempotency contract, `execute`, and independent `verify`.

### 8. How are DAG workflows generated and optimized?
`src/lib/workflow/planner.ts` decomposes intents into topological steps with `dependsOn` and `${stepKey.path}` bindings, rejects cycles with Kahn's algorithm, and passes candidates to `src/lib/workflow/optimizer.ts` (`exact-dijkstra-bounded` capped at 64 states with `dependency-heuristic` fallback) to prune redundant reads/navigation hops while preserving mandatory governance and verification steps.

### 9. Are AI plans guaranteed to be safe and free of hallucinations?
Yes—two layers guarantee it:
1. Gemini never generates executable code, SQL, URLs, or UI components—only registered `ActionId` references inside a Zod schema.
2. Both `validateWorkflowGraph` (`planner.ts`) and `validateVisualDraftGraph` (`workflow-builder.service.ts`) reject unknown actions, disabled capabilities, cycles, self-dependencies, code/SQL injection strings, missing `reports.verify` guards, or unauthorized permission escalations.

### 10. How does the Visual Workflow Builder stay governed?
Implemented in `/workflow-studio` (`Edit Draft (Builder)` tab, `src/lib/services/workflow-builder.service.ts`, `/api/workflows/builder`):
- Only enabled & RBAC-authorized actions appear in `Trusted Action Palette` (`payments.deleteRecord` never appears).
- Immutable historical/completed runs (`WF-9889`, `WF-6618`, `WF-2059`, `WF-1435`, or non-`PLANNED` workflows) cannot be mutated in place (`409 Conflict`)—operators use **Clone as Draft** or **New Blank Draft**.
- Draft saves enforce optimistic concurrency (`expectedVersion`), server validation, and explicit **Review & Execute** confirmation.

### 11. How do Proactive Intelligence Briefings avoid spam or leakage?
`src/lib/services/recommendations.service.ts` computes live tenant-scoped signals (failed INR payments, low-stock SKUs, overdue tickets, pending approvals) directly from PostgreSQL filtered by the signed-in user's role (`Viewer`, `Analyst`, `Support Executive`, `Manager`, `Administrator`). Zero recommendations are fabricated, no mutations occur, and **"Preview Impact"** routes straight into read-only simulation.

### 12. How do you guarantee the What-If Simulator makes zero DB mutations?
`src/lib/services/simulator.service.ts` only performs PostgreSQL `findMany` / read aggregations inside Procurement, Payment Failure, Scenario A/B, and Workflow Impact previews—zero creates/updates on `PurchaseOrder`, `Product`, `Report`, `Approval`, or `Notification`, and zero Gemini calls on slider changes. This zero-mutation contract is also directly verified in `tests/phase9-simulation-replay-explainability.test.ts`.

### 13. What happens when a simulated scenario converts to a real workflow?
`/api/simulator/convert` rejects unauthorized roles, re-queries live PostgreSQL tables against the simulation's `snapshotTimestamp` to detect drift (e.g., stock or supplier changes), generates a clean **`PLANNED`** workflow (never auto-executing), preserves mandatory HITL approval (`purchaseOrders.requestApproval` + `purchaseOrders.approveDraft`), and excludes unrequested `purchaseOrders.submit`.

### 14. How do human approvals work in detail?
High-risk mutations create persistent `Approval` rows tied to a SHA-256 `parameterHash`, expiration window, and What-If preview (`approvals.service.ts`). In `/approvals`, Managers/Administrators approve or reject; dual control (`>= ₹5,00,000`) enforces separation of duties from the requester. Parameter modifications invalidate stale approvals automatically, and PO approval stays distinct from vendor submission.

### 15. How does independent outcome verification work?
Nearly every workflow action pairs `execute` with an independent `verify` check that re-queries PostgreSQL (`Payment`, `Order`, `PurchaseOrder`, `SupportTicket`, `Report`, `Notification`) and persists a `VerificationResult` row storing `expectedJson`, `observedJson`, and exact pass/fail evidence.

### 16. How does self-healing recovery work?
`src/lib/workflow/recovery.ts` classifies failures (`RETRYABLE`, `RECOVERABLE`, `CLARIFICATION_REQUIRED`, `AUTHORIZATION_REQUIRED`, `TERMINAL`). Transient reads retry with jitter; analytics failures invoke authorized tenant-scoped fallbacks (`ledger.ordersDirectCompareFallback`, `ledger.ordersDirectAggregateFallback`, `ledger.orderItemsRankFallback`, `ledger.paymentsDirectAggregateFallback`) and record verified `AuditLog` entries (`WF-6618` / Scenario H).

### 17. How do checkpoints & stale `RUNNING` claims resume cleanly?
`WorkflowCheckpoint` stores `${workflowId}:${stepKey}` outputs so resumed runs skip already-completed steps deterministically. If a prior run crashed mid-step, after `staleClaimAgeMs` expires the engine runs `reconcileUncertainWrite` first (preventing duplicate POs, reports, or approvals) while blocking active-lock theft on healthy in-flight steps.

### 18. How does Historical Execution Replay preserve auditability?
`src/lib/services/workflow-evidence.service.ts` and `WorkflowReplayPanel` reconstruct chronological timelines purely read-only from persisted `Workflow`, `WorkflowStep`, `VerificationResult`, `Approval`, `AuditLog`, and `PerformanceMetric` rows—preserving `WF-6618`, `WF-9889`, `WF-2059`, and `WF-1435` byte-for-byte intact.

### 19. How does 7-Section AI Explainability stay truthful?
`WorkflowExplainabilityPanel` renders 7 evidence-grounded sections (`/api/workflows/[id]/evidence`): (1) Intent Understanding strictly separating `User-Provided` text vs `Model-Inferred` entities, (2) Planning, (3) Bounded Optimization vs Measured Runtime, (4) Deterministic Business Decisions, (5) Security & Governance, (6) Recovery, and (7) Independent Verification links. Missing evidence is reported honestly rather than synthesized.

### 20. How is multi-tenant RBAC and security enforced?
`requireAuthContext` (`src/lib/auth/rbac.ts`) resolves `userId`, active `organizationId`, and role (`Viewer`, `Analyst`, `Support Executive`, `Manager`, `Administrator`) strictly server-side from Supabase Auth (with signed local cookie fallback strictly disabled in `NODE_ENV === "production"`). All DB queries scope by `organizationId`, `payments.deleteRecord` is permanently blocked (`403`), and audit logs redact sensitive keys.

### 21. How are Dynamic Workspaces secured?
`src/lib/workspace/workspace-engine.ts` maps workflows into 4 templates across 17 Zod-validated React components (`component-registry.ts`), strips untrusted scripts/URLs/sources, checks RBAC bindings, and rehydrates persisted PostgreSQL data on reload without re-running mutations.

### 22. How is Performance Lab accuracy guaranteed?
`src/lib/services/performance.service.ts` explicitly separates optimizer estimates from measured Gemini, planning, execution, verification, recovery, and human-approval waiting durations alongside manual stopwatch baselines. Unrecorded or zero baselines never divide by zero, and incomplete runs omit misleading speedup percentages.

### 23. What automated testing backs the platform?
Integration & unit checks via **Vitest** (across Phases 2–10 covering RBAC, tenant isolation, intent engine, Dijkstra optimization, pause/resume approvals, Scenario H recovery, multilingual equivalence, read-only What-If simulation, historical replay, explainability, and Visual Builder validation) PLUS **Playwright** browser E2E smoke tests running real Chromium against live `next dev` + Supabase PostgreSQL (`e2e/smoke.spec.ts`), zero ESLint/TS errors, and Webpack production builds (`npx next build --webpack`). *(Live Gemini calls and browser mic audio remain gated/manual.)*

### 24. What are the known limitations and production safeguards?
- Financial ledger writes and PO submissions are simulated in PostgreSQL (no real bank/ERP connectors), and notifications are in-app only.
- In production (`NODE_ENV === "production"`), local dev cookie/memory fallbacks fail closed (`isDevAuthFallbackAllowed()` returns `false`), `AUTH_SESSION_SECRET` requires 16+ non-default chars, `ENABLE_DEMO_SIMULATION` defaults to `"false"`, and `/api/health` redacts raw stack/host errors.
- Always rotate credentials cleanly per [DEPLOYMENT.md](DEPLOYMENT.md) and consider Vercel serverless execution bounds vs background workers for multi-minute queues.

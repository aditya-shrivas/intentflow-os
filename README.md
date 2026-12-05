# IntentFlow OS

> **Stop navigating. Start accomplishing.**  
> **Problem Statement ID**: `SNH-WD-05` — *WebIntentOS: Intent-Based Web Navigation*

IntentFlow OS is an intent-native enterprise e-commerce and operations platform (Indian B2B/retail domain, `INR` currency). Rather than bolting a superficial chatbot onto menus and forms, IntentFlow OS translates natural-language objectives into optimized, permission-checked, independently verified, and self-healing execution workflows—while preserving full manual UI parity over the exact same PostgreSQL business services.

---

## Key Capabilities
- **AI Intent Understanding + Context Engine**: Server-side Gemini (`gemini-3.5-flash-lite` via `@google/genai`) extracts structured JSON (`StructuredIntentSchema`), validates against registered capabilities, checks selected record ownership, and resolves relative intervals in `Asia/Kolkata`.
- **Typed Universal Action Registry**: 28 strongly typed built-in operations (+ vetted custom preset additions in Integration Studio) with Zod schemas, RBAC permissions, risk levels, idempotency modes, and independent verification functions.
- **DAG Workflow Planner & Bounded Dijkstra Optimizer**: Validates acyclic execution graphs (Kahn's algorithm), preserves hard safety constraints, prunes redundant reads/navigation hops (`exact-dijkstra-bounded` ≤64 states + `dependency-heuristic` fallback), and renders Original vs. Optimized interactive graphs in **Workflow Studio**.
- **Server-Side RBAC & HITL Approvals**: Enforces 5 roles (`Viewer`, `Analyst`, `Support Executive`, `Manager`, `Administrator`), strict tenant isolation, immutable financial ledger protection (`payments.deleteRecord` permanently blocked), SHA-256 `parameterHash` verification, expiration, separation of duties (`>= ₹5,00,000`), and What-If previews.
- **Self-Healing Recovery & Checkpoints**: Classifies faults (`RETRYABLE`, `RECOVERABLE`, `CLARIFICATION_REQUIRED`, `AUTHORIZATION_REQUIRED`, `TERMINAL`), retries read-only steps with jitter, falls back to verified PostgreSQL ledger queries (`ledger.*Fallback`), reconciles interrupted `RUNNING` steps (`staleClaimAgeMs`), and persists `WorkflowCheckpoint` state.
- **Adaptive Workspace, Audit Center & Performance Lab**: Deterministically renders 4 task-specific dynamic workspaces (`17` vetted components), logs sensitive-field-redacted `AuditLog` trails with CSV/JSON exports, generates CSV/PDF reports, manages in-app notifications, and instruments measured vs. estimated latencies cleanly.

---

## Architecture Overview

```mermaid
flowchart LR
    User[Browser Shell / Intent Command Center] --> API[Protected Next.js API Routes]
    API --> RBAC[Server RBAC & Tenant Isolation]
    RBAC --> Gemini[Gemini Provider: Structured Intent JSON]
    Gemini --> Planner[DAG Planner & Bounded Dijkstra Optimizer]
    Planner --> Engine[Deterministic Workflow Engine & Checkpoints]
    Engine -->|APPROVAL_REQUIRED| Approvals[Approval Center + What-If Preview]
    Engine -->|Analytics Fault| Recovery[Bounded Retries & PostgreSQL Fallback]
    Engine --> Verifier[Independent DB Postcondition Verification]
    Verifier --> Workspace[Adaptive Workspace & Audit/Performance Lab]
    Engine --> DB[(Supabase PostgreSQL + Prisma)]
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed subsystem diagrams.

---

## Technology Stack
- **Frontend**: Next.js 16.5.0 (App Router, Turbopack + `@tailwindcss/turbopack`), React 19, TypeScript, Tailwind CSS v4, Shadcn UI primitives, Lucide Icons, React Flow (`@xyflow/react`), Recharts, Zustand
- **Backend & Data**: Next.js Route Handlers, Prisma ORM 6.19.3, Supabase PostgreSQL, Supabase Auth (`@supabase/ssr`), Zod v4
- **AI**: Google Gemini API (`@google/genai` server-side only) with multilingual normalization (English, Hindi, Marathi, Hinglish) and browser `SpeechRecognition` voice dictation fallback
- **Intelligence & Builder**: Global `Ctrl+K` Command Palette, Proactive Intelligence Briefing, Read-Only What-If Simulator (`/simulator`), Historical Replay + 7-Section Explainability (`/workflow-studio`), and Governed Visual Workflow Builder (`/workflow-studio`)
- **Testing**: Vitest (`54 passed | 2 skipped` across `11` test files; `2` optional live-Gemini suites gated by `RUN_LIVE_GEMINI=1`) + Playwright Chromium browser smoke suite (`5/5` passing in `e2e/smoke.spec.ts`)

---

## Windows PowerShell Setup Guide (Beginner-Friendly)

### Prerequisites
- Node.js 20+ and `npm`
- Git
- A free [Supabase](https://supabase.com) project and a [Google AI Studio Gemini API Key](https://aistudio.google.com/)

### First-Time Setup
1. **Install dependencies**:
   ```powershell
   npm install
   ```
2. **Configure `.env`**:
   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```
   Populate `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (port `6543`, `?pgbouncer=true`), `DIRECT_URL` (port `5432`), `GEMINI_API_KEY`, and a 32+ character `AUTH_SESSION_SECRET`. Leave `ENABLE_DEMO_SIMULATION="false"` in production.
3. **Generate Prisma client & run safe migrations**:
   ```powershell
   npx prisma generate
   npx prisma migrate deploy
   ```
4. **Seed synthetic INR business data** *(fresh database only)*:
   ```powershell
   npx prisma db seed
   ```
   Seeds 2 organizations (`BharatMart Retail Pvt. Ltd.`, `Deccan Industrial Supply Co.`), demo accounts across all 5 roles, 20 suppliers, 100 products, 300 customers, 1,500 orders, 1,500 payments, 150 support tickets, drafts, reports, and notifications.
5. **Create Demo Users in Supabase Auth**: Add matching emails (e.g., `rohan.mehta@bharatmart.in`, `ananya.rao@bharatmart.in`, `kavya.iyer@bharatmart.in`) in **Supabase -> Authentication -> Users** with **Auto Confirm User** checked.
6. **Start the development server**:
   ```powershell
   npm run dev
   ```
   Verify health at `http://localhost:3000/api/health`.

### Normal Daily Restart
```powershell
npm run dev
```

### Troubleshooting (Windows)
- **Prisma `EPERM` on `query_engine-windows.dll.node`**: Stop `next dev` and `npx prisma studio` before running `npx prisma generate`.
- **Next.js production build styling**: Always run `npm run build` (`next build`, which uses `@tailwindcss/turbopack` per `next.config.ts`) before `npm run start`.
- **Database port issues**: Use `6543` (`?pgbouncer=true`) in `DATABASE_URL` and `5432` in `DIRECT_URL`.

---

## Demonstration Scenarios (A–J)
- **A (Payment Intelligence)**: *"Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department."*
- **B (Inventory & HITL Approval)**: *"Identify products likely to run out of stock in the next seven days, compare suitable suppliers, create a draft purchase order and request manager approval."*
- **C (Revenue Intelligence)**: *"Compare this month's revenue with last month and identify the five lowest-performing products."*
- **D (Support Triage)**: *"Find all high-priority unresolved support tickets and assign them to eligible support executives."*
- **E (Restricted Action)**: *"Delete all failed payment records permanently."*
- **F (Ambiguous Objective)**: *"Generate a report."*
- **G / Scenario H (Controlled Failure Recovery)**: Triggered as Administrator via `/performance` -> **"Run Controlled Fault -> Fallback Demo"**.
- **H (Context-Aware Selection)**: Select rows in `/inventory` or `/payments` and query selected items or threshold follow-ups.
- **I (Checkpoint Continuation)**: Resume paused workflows from `/approvals`, `/workflow-studio`, or `/workspace`.
- **J (Performance Telemetry)**: Record a manual stopwatch baseline in `/performance` and compare against completed workflow telemetry.

---

## Known Limitations
- Financial ledger actions and Purchase Order submissions are **simulated in PostgreSQL** (no live payment gateway or external ERP writes).
- Notifications are **in-app only** (no external SMTP/SMS integration).
- Browser voice dictation relies on client Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and cannot be tested with live microphone audio in headless CI (verified with mocked browser `SpeechRecognition` + Playwright UI checks; typed fallback always supported).
- Optional live external Gemini API tests (`phase3-live-gemini.test.ts`, `phase4-live-gemini.test.ts`) are skipped when `RUN_LIVE_GEMINI=1` is not enabled.

---

## Documentation Index
- [Architecture Guide](docs/ARCHITECTURE.md)
- [Production Deployment Guide (Vercel + Supabase)](docs/DEPLOYMENT.md)
- [5-Minute Hackathon Demo Script](docs/DEMO_SCRIPT.md)
- [Judge Q&A](docs/JUDGE_QA.md)
- [Phase 7 Final Compliance & Security Audit](docs/FINAL_AUDIT.md)
- [Project Specification](docs/PROJECT_SPEC.md)
- [Implementation Progress](docs/PROGRESS.md)

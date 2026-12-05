# IntentFlow OS — Project Specification

- **Project Name**: IntentFlow OS
- **Problem Statement ID**: SNH-WD-05
- **Problem Statement**: WebIntentOS — Intent-Based Web Navigation
- **Tagline**: Stop navigating. Start accomplishing.
- **Domain**: Enterprise E-commerce and Business Operations

---

## 1. Problem Statement & Core Mandate

Traditional websites force users to navigate menus, pages, filters, and forms to accomplish objectives. IntentFlow OS is an intent-native web application where users express natural-language objectives and the system dynamically constructs the shortest valid interaction workflow.

**Mandatory Requirements**:
- Natural-language intent interpretation
- Context-aware workflow generation
- Shortest valid workflow optimization
- Permission validation
- Actual application and API execution
- Independent state verification
- Failure detection
- Recovery or clarification
- Persistent auditable action history

The system is **not** a chatbot overlay. It manipulates actual application state through typed actions and shared business services.

**Example Objective**:
> "Investigate failed payments from the last seven days, identify common causes and generate a report."

The system automatically interprets the objective, generates an optimized workflow, validates permissions, retrieves real database records, analyzes results, generates a persistent report, verifies the result, and displays a dynamically generated workspace.

---

## 2. Technology Stack

- **Framework**: Next.js App Router (Next.js 16), React 19, TypeScript
- **Styling & UI**: Tailwind CSS v4, Shadcn UI primitives, Lucide React, Framer Motion (selective), Geist / Inter typography
- **Visualization & Graph**: Recharts, React Flow (`@xyflow/react`)
- **State & Validation**: Zustand (selective), Zod
- **Backend & Data**: Next.js API Route Handlers, Supabase PostgreSQL, Prisma ORM, Supabase Auth
- **AI & Workflow Engine**: Gemini API (official SDK), Custom deterministic TypeScript DAG workflow engine, PostgreSQL-backed workflow checkpoints, lightweight polling for execution progress
- **Testing & Deployment**: Vitest, selective Playwright testing, Vercel deployment
- **Constraints**: Stable compatible dependencies via npm. Avoid unnecessary microservices, Redis, BullMQ, separate backend servers, and excessive dependencies.

---

## 3. Core Architecture

```
User Objective
  → Context Extraction
  → Structured Intent
  → Action Discovery (Typed Universal Action Registry)
  → Workflow Planning (DAG Planner)
  → Optimization (Shortest Valid Workflow Optimizer)
  → Permission Validation (Server-side RBAC + Tenant Isolation)
  → Approval if Required (Human-in-the-loop)
  → Actual Execution (Deterministic Engine + Shared Services)
  → State Verification (Independent Post-Execution Check)
  → Recovery / Clarification (Self-Healing Fallback or Prompt)
  → Dynamic Workspace (Generative UI)
  → Audit History (Persistent Immutable Log)
```

- The LLM proposes structured plans only.
- Trusted backend code validates, authorizes, executes, and verifies every step.
- Manual and AI-driven operations share the same database and business services.
- Never execute arbitrary AI-generated code, SQL, or shell commands.

---

## 4. Complete Application Features

1. Professional landing page
2. Authentication and role-based access control
3. Enterprise dashboard
4. Orders management
5. Payment investigation *(prioritized)*
6. Inventory management and stock forecasting *(prioritized)*
7. Supplier comparison *(prioritized)*
8. Purchase order management *(prioritized)*
9. Customer management
10. Support ticket management
11. Reports and notifications *(prioritized)*
12. AI Intent Command Center
13. Visual Workflow Studio
14. Typed universal action registry
15. DAG workflow planner
16. Shortest valid workflow optimizer
17. Deterministic execution engine
18. Dynamic generative UI
19. Human-in-the-loop approvals
20. What-if execution preview
21. Independent state verification
22. Self-healing recovery
23. Persistent Audit Center
24. Intent History
25. Workflow continuation
26. Integration Studio
27. Performance Lab

---

## 5. Design System & Layout

### Theme & Palette
Refined dark theme by default with a complementary light theme, inspired by Linear, Vercel, Stripe Dashboard, and Retool.

| Token | Dark Value | Role |
|---|---|---|
| Main Background | `#090D16` | App canvas |
| Sidebar | `#0D1320` | Left navigation rail |
| Surface | `#111827` | Cards & panels |
| Elevated Surface | `#172033` | Popovers, drawers, active surfaces |
| Border | `#263244` | Subtle 1px structural dividers |
| Primary Accent | `#6366F1` | Primary actions & active states |
| Secondary Accent | `#8B5CF6` | AI intent & workflow highlights |
| Primary Text | `#F8FAFC` | Headings & primary copy |
| Secondary Text | `#94A3B8` | Metadata & muted labels |
| Success | `#22C55E` | Verified / healthy |
| Warning | `#F59E0B` | Pending approval / risk |
| Error | `#EF4444` | Failed / blocked |

### Application Shell
- Collapsible sidebar with grouped navigation:
  - **Overview**: Dashboard, Intent Command Center
  - **Business Operations**: Orders, Payments, Inventory, Suppliers, Purchase Orders, Customers, Support Tickets
  - **Intelligence**: Workflow Studio, Dynamic Workspace, Reports, Intent History
  - **Governance**: Approval Center, Audit Center, Security Center
  - **Developer Tools**: Integration Studio, Performance Lab
  - **System**: Notifications, Settings, Help
- Breadcrumbs, global intent command bar, `Ctrl+K` command palette, organization selector, notification center, theme switcher, user profile, optional right-side execution inspector.

### Landing Page
- Professional navigation & original IntentFlow OS branding
- Hero headline: *"Stop navigating. Start accomplishing."* + supporting description + Launch Workspace CTA
- Interactive intent-to-workflow demonstration
- Traditional navigation vs intent-native navigation comparison
- Product capabilities & dynamic workspace preview
- Security & approval explanation + self-healing workflow explanation
- Enterprise use cases + architecture overview + professional footer
- No fabricated customer testimonials or performance claims.

---

## 6. Security & RBAC

- **Roles**: `Viewer`, `Analyst`, `Support Executive`, `Manager`, `Administrator`
- Server-side authorization, organization membership, tenant isolation, resource ownership, and risk-based approvals.
- Manager approval required for sensitive purchase order submission.
- Financial operations remain simulated.
- Never trust permissions supplied by the frontend or AI.

---

## 7. Required Demonstration Workflows

Commands must not be hardcoded as exact strings; the intent engine must parse natural variations:

- **A.** Investigate failed payments from the last seven days and generate a report.
- **B.** Identify products expected to run out of stock within seven days and prepare purchase orders using suitable suppliers.
- **C.** Compare this month's revenue with last month's and identify five worst-performing products.
- **D.** Find unresolved high-priority support tickets and assign them.
- **E.** Block unauthorized deletion of payment records.
- **F.** Inject an analytics failure and recover through an authorized fallback.
- **G.** Compare products selected in the actual inventory interface.
- **H.** Request clarification for ambiguous objectives.
- **I.** Restore interrupted workflows without duplicate side effects.
- **J.** Register an approved additional capability and use it in a new workflow.

---

## 8. Phased Implementation Plan

- **Phase 1**: Project initialization and professional frontend
- **Phase 2**: Database, authentication and business APIs
- **Phase 3**: AI intent engine and action registry
- **Phase 4**: Workflow planning, optimization and execution
- **Phase 5**: Dynamic UI, security and approvals
- **Phase 6**: Verification, recovery, audit and advanced features
- **Phase 7**: Final testing, documentation and deployment preparation
- **Phase 8**: Universal AI Command Palette (`Ctrl+K`), voice dictation fallback, multilingual understanding (English/Hindi/Marathi/Hinglish), and Proactive Intelligence Briefing
- **Phase 9**: Read-only What-If Simulation Center (`/simulator`), live workflow execution visualization, read-only Historical Replay, and 7-section AI Explainability
- **Phase 10**: Governed Visual Workflow Builder MVP (`/workflow-studio`), Playwright browser E2E smoke suite (`e2e/smoke.spec.ts`), final security audit, and hackathon documentation

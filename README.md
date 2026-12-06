# IntentFlow OS

### Stop navigating. Start accomplishing.

**An AI-powered, intent-native enterprise web application that transforms natural-language objectives into optimized, governed, executable and independently verified business workflows.**

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?logo=supabase&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma)
![Google Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?logo=google)
![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-black?logo=vercel)
![Tests](https://img.shields.io/badge/Tests-59_Passed-brightgreen)
![Status](https://img.shields.io/badge/Status-Deployed-brightgreen)

---

## Hackathon Information

| Parameter | Details |
|---|---|
| Hackathon | SpectoV National Hackathon 2026 |
| Participant | Aditya Shrivas |
| Track | Web Development |
| Problem Statement ID | SNH-WD-05 |
| Problem Statement | WebIntentOS: Intent-Based Web Navigation |
| Project Title | IntentFlow OS |
| Application Domain | Enterprise E-Commerce and Business Operations |
| Deployment | Vercel |
| Database | Supabase PostgreSQL |
| AI Provider | Google Gemini |
| Project Status | Implemented and Deployed |

---

## Live Application & Demo Access

### Live Project

**[Launch IntentFlow OS](https://intentflow-os-ten.vercel.app/)**

### GitHub Repository

**[View Source Code](https://github.com/aditya-shrivas/intentflow-os)**

### Demo Credentials for Hackathon Evaluators

The deployed application provides an authenticated demonstration environment with pre-populated synthetic enterprise data.

| Field | Credentials |
|---|---|
| Email | rohan.mehta@bharatmart.in |
| Password | rohanmehta |
| Account Name | Rohan Mehta |
| Role | Administrator |
| Organization | BharatMart Retail Pvt. Ltd. |

### How to Access the Demo

1. Open the live application using the link above.
2. Click **Sign In** or **Launch Workspace**.
3. Enter the provided demonstration credentials.
4. Access the Enterprise Operations Dashboard.
5. Navigate to the AI Intent Command Center.
6. Enter a natural-language business objective.
7. Interpret the intent, generate a workflow and inspect its optimization.
8. Execute the authorized workflow and explore its verified results.

**Demo environment notice:** This account is intended for hackathon evaluation. All business records are synthetic. Financial transactions and external purchase order submissions are simulated. Please avoid unnecessary modifications to shared demonstration records.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Problem Statement](#problem-statement)
- [Target Users](#target-users)
- [Proposed Solution](#proposed-solution)
- [Key Differentiators](#key-differentiators)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [End-to-End Execution Workflow](#end-to-end-execution-workflow)
- [Workflow Optimization](#workflow-optimization)
- [Technology Stack](#technology-stack)
- [Application Modules](#application-modules)
- [Authentication and Authorization](#authentication-and-authorization)
- [Database and Dataset](#database-and-dataset)
- [Demonstration Scenarios](#demonstration-scenarios)
- [Performance and Results](#performance-and-results)
- [Testing and Quality Assurance](#testing-and-quality-assurance)
- [Local Installation](#local-installation)
- [Production Deployment](#production-deployment)
- [Scalability and Future Scope](#scalability-and-future-scope)
- [Known Limitations](#known-limitations)
- [Documentation](#documentation)
- [Web Development Track Checklist](#web-development-track-checklist)
- [Author](#author)

---

## Project Overview

IntentFlow OS is an intelligent, intent-native enterprise e-commerce and operations platform designed to fundamentally improve how users interact with complex web applications.

Traditional enterprise applications require users to understand navigation structures, locate relevant modules, apply filters, perform multiple operations and manually verify results.

IntentFlow OS replaces this navigation-centric experience with an outcome-centric interaction model.

Users simply express what they want to accomplish in natural language. The application interprets the objective, identifies relevant business capabilities, constructs an execution workflow, optimizes unnecessary operations, enforces authorization policies, executes trusted backend services and independently verifies the resulting business state.

Unlike conventional AI chatbots, IntentFlow OS is designed to perform actual application operations rather than merely generate textual recommendations.

The platform preserves conventional manual UI functionality while providing an intelligent intent-driven alternative over the same PostgreSQL-backed business services.

The application demonstrates this approach using an Indian B2B and retail enterprise environment with INR-denominated financial records, inventory management, procurement, customer operations and support workflows.

---

## Problem Statement

### SNH-WD-05 — WebIntentOS: Intent-Based Web Navigation

Modern web applications are predominantly navigation-driven.

Users must understand the application's information architecture and manually navigate multiple pages, forms, filters and dashboards to accomplish business objectives.

For complex enterprise applications, this creates significant operational friction.

### Existing Challenges

- Excessive manual navigation across multiple application modules.
- Repetitive filtering, searching and data extraction.
- Fragmented business workflows.
- Increased cognitive load for new users.
- Manual coordination between departments.
- Difficulty identifying the shortest valid execution path.
- Limited contextual understanding of user objectives.
- Inconsistent verification of completed operations.
- Limited visibility into execution failures and recovery.
- Security risks associated with unrestricted AI-driven automation.

### Example of Traditional Navigation

To investigate failed payments, a finance employee may need to:

1. Open the Payments module.
2. Select the required date range.
3. Apply failed-payment filters.
4. Analyze individual failure reasons.
5. Calculate the affected transaction volume.
6. Prepare a report.
7. Verify the report.
8. Notify the finance department.

IntentFlow OS allows the same objective to be expressed through a single natural-language command.

> Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.

The application handles the required planning, authorization, execution and verification.

---

## Target Users

IntentFlow OS is designed for enterprise users who regularly interact with complex operational applications.

| Stakeholder | Primary Use Cases |
|---|---|
| Finance Teams | Payment investigations, financial reporting and transaction analysis |
| Inventory Managers | Stockout forecasting and inventory monitoring |
| Procurement Teams | Supplier comparison and purchase order preparation |
| Business Analysts | Revenue analysis and operational intelligence |
| Support Executives | Support ticket analysis and triage |
| Operations Managers | Cross-module workflow execution and approvals |
| Administrators | Governance, integrations, auditing and security |
| Non-Technical Users | Natural-language navigation and simplified application interaction |

The underlying architecture can potentially be adapted to other enterprise domains by registering additional trusted business capabilities.

---

## Proposed Solution

IntentFlow OS introduces an intent-driven execution layer over a functional enterprise web application.

The solution combines:

- AI-powered natural-language understanding.
- Context-aware objective interpretation.
- Strongly typed business capabilities.
- Directed Acyclic Graph workflow planning.
- Bounded shortest-path optimization.
- Deterministic backend execution.
- Server-enforced authorization.
- Human-in-the-loop governance.
- Independent database verification.
- Self-healing recovery mechanisms.
- Adaptive operational workspaces.
- Persistent audit and performance telemetry.

The fundamental design principle is:

**AI interprets the objective. Trusted backend services determine what is permitted, execute the operations and verify the outcome.**

The language model is never granted unrestricted access to arbitrary SQL, shell commands, external URLs or executable code.

---

## Key Differentiators

| Capability | Traditional Web Application | Conventional AI Chatbot | IntentFlow OS |
|---|---|---|---|
| User interaction | Menu-driven | Conversational | Intent-driven and manual |
| Context understanding | Limited | Language context | Language and application context |
| Workflow planning | Manual | Suggested steps | Structured executable DAG |
| Workflow optimization | User-dependent | Generally advisory | Bounded Dijkstra-based optimization |
| Backend operations | Manual actions | Often informational | Trusted service execution |
| Authorization | Application permissions | Integration-dependent | Server-enforced RBAC |
| Sensitive operations | Manual approval | Integration-dependent | Human-in-the-loop approval gates |
| Result verification | Often manual | Textual confirmation | Independent database checks |
| Failure recovery | User intervention | Limited | Bounded retries and authorized fallbacks |
| Auditability | Application-dependent | Conversation logs | Persistent execution evidence |
| User interface | Fixed pages | Chat interface | Task-specific adaptive workspaces |

IntentFlow OS is not simply a chatbot attached to a website. It is an intelligent execution architecture integrated with actual application services.

---

## Key Features

### 1. AI Intent Understanding and Context Engine

The AI Intent Command Center allows users to express business objectives in natural language.

Google Gemini interprets the objective and extracts structured information using validated JSON schemas.

Key capabilities include:

- Natural-language objective interpretation.
- Business domain classification.
- Multi-operation intent extraction.
- Structured parameter identification.
- Relative date-range resolution.
- Context-aware follow-up commands.
- Selected record ownership validation.
- Ambiguous objective clarification.
- Unsupported and restricted operation detection.
- Multilingual intent normalization.

The system uses the `StructuredIntentSchema` and Zod validation to ensure that AI-generated instructions conform to supported application capabilities.

Relative dates are resolved using the `Asia/Kolkata` business timezone.

### 2. Typed Universal Action Registry

The Universal Action Registry acts as a controlled interface between AI interpretation and backend execution.

The recorded demonstration configuration contains:

- 28 registered actions.
- 27 enabled actions.
- Restricted financial ledger deletion.
- Support for vetted internal read-only capability presets.

Every registered action defines:

- Action identifier.
- Description.
- Input parameter schema.
- Required permissions.
- Risk classification.
- Execution handler.
- Idempotency behavior.
- Verification method.
- Recovery policy.

Example registered capabilities include:

- `payments.search`
- `payments.analyzeFailures`
- `payments.calculateFailureRate`
- `orders.search`
- `orders.getDetails`
- `inventory.getStock`
- `inventory.forecastStock`
- `inventory.identifyShortages`
- `suppliers.compare`
- `purchaseOrders.createDraft`
- `purchaseOrders.requestApproval`
- `purchaseOrders.approveDraft`
- `reports.generate`
- `reports.verify`
- `notifications.notifyDepartment`

The Integration Studio provides a visual interface for inspecting registered capabilities and testing authorized read-only handlers.

Arbitrary code, SQL, shell commands and untrusted external URLs are not accepted as executable capabilities.

### 3. DAG-Based Workflow Planning

Complex objectives are converted into Directed Acyclic Graphs representing executable business operations and their dependencies.

The workflow planner:

- Identifies required operations.
- Resolves action dependencies.
- Validates input parameters.
- Detects cyclic dependencies.
- Preserves mandatory verification steps.
- Preserves approval requirements.
- Rejects unauthorized operations.
- Constructs executable workflow candidates.

Kahn's algorithm is used for acyclic graph validation.

The resulting graph can be inspected interactively through the Visual Workflow Studio.

### 4. Bounded Dijkstra Workflow Optimization

IntentFlow OS uses a bounded Dijkstra-based optimization approach to identify lower-cost valid execution plans.

Optimization considers:

- Redundant navigation operations.
- Duplicate database reads.
- Reusable analytical results.
- Action dependencies.
- Estimated execution cost.
- Mandatory safety constraints.
- Required verification and approval steps.

The optimizer supports:

- `exact-dijkstra-bounded` search over a bounded state space of up to 64 states.
- `dependency-heuristic` fallback when appropriate.

The optimizer does not remove mandatory business mutations, authorization requirements or verification constraints merely to reduce execution cost.

The Workflow Studio displays both the original candidate graph and optimized graph for transparent comparison.

### 5. Visual Workflow Studio and Live Execution

The Workflow Studio provides interactive visualization of planned and executed workflows.

Features include:

- Original and optimized DAG visualization.
- Interactive workflow nodes.
- Validated input inspection.
- Execution state visualization.
- Action permission inspection.
- Actual execution output.
- Optimization decision timeline.
- Estimated versus measured execution information.
- Verification evidence.
- Workflow execution, cancellation and continuation.
- Persistent execution history.

React Flow is used to visualize workflow graphs.

### 6. Deterministic Backend Execution

The execution engine performs operations using registered and authorized backend services.

The language model proposes structured objectives, but execution remains under deterministic application control.

The engine supports:

- Dependency-aware execution.
- Server-side permission checks.
- Typed action execution.
- Persistent execution state.
- Idempotency safeguards.
- Approval-aware continuation.
- Independent postcondition verification.
- Controlled failure recovery.

This separation reduces the risk of unrestricted or unpredictable AI-driven operations.

### 7. Independent State Verification

IntentFlow OS does not treat an AI-generated success message as proof of successful execution.

Registered verification functions independently inspect relevant PostgreSQL state and operation-specific postconditions.

Examples include:

- Validating report totals against underlying transaction records.
- Confirming purchase order draft creation.
- Checking approval state.
- Verifying persisted workflow results.
- Confirming in-app notification creation.

Verification results are exposed through workflow inspection, reports and audit records.

### 8. Adaptive Dynamic Workspaces

After interpreting and executing an objective, IntentFlow OS can present a task-specific operational workspace.

The application supports four principal dynamic workspace types:

1. Payment Failure Investigation.
2. Inventory and Procurement.
3. Revenue Analytics.
4. Support SLA Triage.

The workspace system uses 17 vetted components from a trusted component registry.

Workspaces may contain:

- Relevant KPI cards.
- Context-specific charts.
- Interactive data filters.
- Database-backed results.
- Authorized operational controls.
- Report links.
- Export functionality.
- Workflow continuation controls.

Rather than generating arbitrary executable frontend code, the system renders validated and predefined components.

### 9. Human-in-the-Loop Approval Center

Sensitive business operations require appropriate human authorization.

The Approval Center provides:

- Approval request queues.
- Risk classification.
- What-If impact previews.
- Approval and rejection controls.
- Request expiration.
- Parameter integrity verification.
- Separation-of-duties enforcement.
- Persistent approval history.

SHA-256 parameter hashes bind approval decisions to specific operation parameters.

The implementation includes separation-of-duties controls for applicable high-value operations at or above ₹5,00,000.

Approving a purchase order draft does not automatically authorize external purchase order submission.

### 10. Interactive What-If Simulator

The What-If Simulation Center enables users to explore operational scenarios before executing business changes.

Supported simulation categories include:

- Procurement and inventory.
- Payment failure analysis.
- Workflow impact preview.

Users can compare:

- Procurement budgets.
- Stockout forecasting horizons.
- Supplier selection strategies.
- Lowest-cost procurement.
- Shortest-lead-time procurement.
- Balanced supplier selection.
- Payment failure scenarios.
- Proposed workflow actions and approval requirements.

The simulator is read-only.

Running a simulation does not create purchase orders, modify inventory, persist business reports, send notifications or bypass approvals.

Converting a scenario into an executable workflow requires validation against current application state.

### 11. Self-Healing Workflow Execution

The execution engine supports controlled recovery from eligible operational failures.

Failure classifications include:

- `RETRYABLE`
- `RECOVERABLE`
- `CLARIFICATION_REQUIRED`
- `AUTHORIZATION_REQUIRED`
- `TERMINAL`

Recovery mechanisms include:

- Bounded exponential-backoff retries.
- Jitter for eligible read-only operations.
- Authorized PostgreSQL fallback queries.
- Persistent execution checkpoints.
- Stale execution claim reconciliation.
- Safe workflow continuation.
- Independent verification following recovery.

The system does not blindly retry sensitive mutations.

Controlled fault injection is restricted to development and explicitly enabled demonstration environments.

### 12. Global AI Command Palette

The global command palette can be opened using `Ctrl + K`.

It provides centralized access to:

- Quick application navigation.
- Natural-language business objectives.
- Context-aware interaction.
- Recent intents.
- Existing workflow history.
- Relevant application modules.

Simple authorized navigation commands can be handled without additional AI calls.

### 13. Voice-Based Interaction

Users can dictate objectives using browser-based speech recognition.

Voice interaction supports:

- Speech-to-text input.
- Editable transcription.
- Start and stop controls.
- Cancellation.
- Typed fallback.
- Language selection.

The implementation uses the browser Web Speech API through `SpeechRecognition` or `webkitSpeechRecognition`.

The application does not store raw microphone audio.

Availability depends on browser support, permissions and the speech recognition service.

### 14. Multilingual Intent Understanding

IntentFlow OS supports natural-language objectives in:

- English.
- Hindi.
- Marathi.
- Hinglish.

Example:

> Last seven days ke failed payments analyze karo aur report generate karo.

Multilingual inputs are normalized into the same structured intent and validated execution model.

Authorization and policy enforcement remain applicable regardless of the language used.

### 15. Proactive Intelligence Briefing

The Enterprise Dashboard provides proactive operational recommendations based on deterministic database analytics.

Supported intelligence categories include:

- Elevated payment failure rates.
- Inventory stockout risks.
- Revenue performance.
- Support SLA risks.
- Governance and interrupted workflow concerns.

Recommendations include supporting evidence and can be reviewed as proposed objectives.

Reviewing a recommendation does not automatically execute business mutations.

### 16. Historical Workflow Replay

Historical Replay reconstructs recorded workflow execution events.

Features include:

- Chronological event playback.
- Play and pause controls.
- Timeline scrubbing.
- Playback speed adjustment.
- Execution state inspection.
- Recovery event visualization.
- Verification evidence inspection.

Replay is read-only and does not re-execute historical business operations.

### 17. AI Explainability Center

The Explainability Center provides a structured, seven-section view of workflow decision evidence.

It helps users understand:

- Interpreted objectives.
- Extracted parameters.
- Selected business capabilities.
- Workflow planning decisions.
- Optimization decisions.
- Authorization and governance evidence.
- Execution, recovery and verification outcomes.

Explanations are grounded in recorded workflow evidence rather than unsupported AI-generated claims.

### 18. Governed Visual Workflow Builder

The Visual Workflow Builder enables authorized users to create and customize workflow drafts.

Capabilities include:

- Creating a blank workflow draft.
- Cloning an existing workflow.
- Adding trusted registered actions.
- Editing validated parameters.
- Modifying permitted dependencies.
- Graph validation.
- Workflow optimization.
- Reviewed execution.

Security controls include:

- RBAC-filtered action palette.
- Zod parameter validation.
- Cycle and self-dependency rejection.
- Mandatory verification preservation.
- Mandatory approval preservation.
- Optimistic concurrency protection.
- Historical workflow immutability.

Users cannot register arbitrary executable code through the builder or bypass backend authorization.

### 19. Persistent Audit Center

The Audit Center records tenant-scoped application events.

Recorded evidence includes:

- Intent interpretation.
- Workflow planning.
- Authorization checks.
- Execution events.
- Approval requests and decisions.
- Blocked operations.
- Recovery attempts.
- Verification results.

Sensitive fields are redacted from audit data where applicable.

The Audit Center supports filtering, event inspection and CSV/JSON exports.

### 20. Verified Reports and Notifications

IntentFlow OS generates persistent operational reports from database-backed business services.

Report categories include:

- Failed payment root-cause reports.
- Revenue comparison reports.
- Inventory stockout forecasts.
- Supplier allocation reports.
- Support operational reports.

Report generation includes independent verification where required by the workflow.

The platform also provides CSV/PDF reporting capabilities and in-app notifications for relevant departments.

Notifications do not represent external email or SMS delivery.

### 21. Performance Lab

The Performance Lab provides instrumentation for evaluating workflow execution and optimization.

It records:

- Measured intent runs.
- Estimated workflow costs.
- Original and optimized step counts.
- Execution latency.
- Verification and recovery information.
- Manual navigation baselines.
- Optimizer steps saved.
- Verified recoveries.

Estimated optimization benefits are distinguished from measured execution times.

The platform does not assume that every AI-assisted workflow is faster than manual navigation.

---

## System Architecture

IntentFlow OS uses a modular full-stack architecture that separates frontend interaction, AI interpretation, workflow planning, deterministic execution, governance and persistent data services.

### High-Level Architecture

```mermaid
flowchart TD
    U["User: Text / Voice / Manual UI"]
    FE["Next.js + React Frontend"]
    API["Protected Next.js API Routes"]
    AUTH["Supabase Auth + Server RBAC"]
    CTX["Context and Tenant Validation"]
    AI["Google Gemini Intent Engine"]
    SCHEMA["Structured JSON + Zod Validation"]
    REG["Typed Universal Action Registry"]
    PLAN["DAG Workflow Planner"]
    OPT["Bounded Dijkstra Optimizer"]
    ENG["Deterministic Execution Engine"]
    HITL["Human-in-the-Loop Approval"]
    REC["Recovery and Checkpoints"]
    DB[("Supabase PostgreSQL + Prisma")]
    VER["Independent Postcondition Verification"]
    WS["Adaptive Workspace and Reports"]
    AUDIT["Audit Center and Performance Lab"]

    U --> FE
    FE --> API
    API --> AUTH
    AUTH --> CTX
    CTX --> AI
    AI --> SCHEMA
    SCHEMA --> REG
    REG --> PLAN
    PLAN --> OPT
    OPT --> ENG
    ENG -->|"Sensitive action"| HITL
    HITL -->|"Authorized continuation"| ENG
    ENG -->|"Eligible failure"| REC
    REC --> ENG
    ENG --> DB
    ENG --> VER
    VER --> DB
    VER --> WS
    WS --> FE
    ENG --> AUDIT
    VER --> AUDIT
    AUDIT --> DB
```

### Architectural Layers

| Layer | Responsibility |
|---|---|
| Presentation Layer | Dashboard, command palette, workflow studio and dynamic workspaces |
| API Layer | Protected HTTP endpoints and request validation |
| Authentication Layer | Supabase authentication and session handling |
| Authorization Layer | RBAC, tenant isolation and policy enforcement |
| Intelligence Layer | Gemini-powered structured intent interpretation |
| Capability Layer | Typed trusted action registry |
| Planning Layer | Dependency graph construction and validation |
| Optimization Layer | Bounded shortest-path optimization |
| Execution Layer | Deterministic service execution and checkpoints |
| Governance Layer | Human approvals and integrity validation |
| Verification Layer | Independent postcondition checks |
| Persistence Layer | PostgreSQL business records, reports, workflows and audit data |
| Observability Layer | Performance telemetry, replay and explainability |

For additional architecture details, refer to [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## End-to-End Execution Workflow

```mermaid
flowchart TD
    A["User enters natural-language objective"]
    B["Capture user role, tenant and application context"]
    C["Gemini interprets structured intent"]
    D{"Intent valid and sufficiently clear?"}
    E["Request clarification or reject restricted action"]
    F["Resolve trusted registered actions"]
    G["Construct and validate workflow DAG"]
    H["Optimize valid execution path"]
    I["Present workflow for review"]
    J["Server authorization and execution"]
    K{"Human approval required?"}
    L["Pause and request authorized approval"]
    M{"Approval granted?"}
    N["Stop or retain governed workflow state"]
    O["Execute authorized backend operation"]
    P{"Execution successful?"}
    Q["Classify failure and attempt eligible recovery"]
    R["Independently verify resulting state"]
    S{"Verification successful?"}
    T["Reconcile or record unsuccessful outcome"]
    V["Persist results, reports and audit evidence"]
    W["Render contextual workspace"]

    A --> B --> C --> D
    D -->|No| E
    D -->|Yes| F --> G --> H --> I --> J --> K
    K -->|Yes| L --> M
    M -->|No| N
    M -->|Yes| O
    K -->|No| O
    O --> P
    P -->|No| Q
    Q -->|"Eligible recovery"| O
    Q -->|"Terminal failure"| T
    P -->|Yes| R --> S
    S -->|No| T
    S -->|Yes| V --> W
```

### Example Business Objective

> Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.

The objective is translated into registered business operations such as:

1. Analyze failed payments.
2. Identify common failure causes.
3. Generate the operational report.
4. Independently verify report data.
5. Notify the finance department.
6. Present the relevant operational workspace.

The exact execution graph is determined by the validated objective, current application context and required safety constraints.

---

## Workflow Optimization

### Recorded Optimization Example

A recorded payment investigation and workspace-navigation objective demonstrated the following optimization:

| Metric | Original Candidate | Optimized Workflow |
|---|---:|---:|
| Workflow steps | 4 | 2 |
| Estimated workflow cost | 47.85 | 18 |
| Estimated execution duration | 185 ms | 100 ms |

**Estimated workflow cost reduction: 62.4%.**

The optimized workflow retains the required payment analysis and workspace navigation operations while eliminating redundant reads and navigation hops.

```mermaid
flowchart LR
    A["Analyze failed payments and root causes"]
    B["Open contextual payments workspace"]
    A --> B
```

A separate compound payment investigation, report generation and finance notification workflow demonstrated a reduction from seven candidate steps to five optimized steps.

### Optimization Principles

- Preserve valid action dependencies.
- Preserve mandatory approvals.
- Preserve independent verification.
- Avoid redundant database reads.
- Remove unnecessary navigation operations.
- Reuse validated analytical results.
- Reject unsafe optimization paths.

**Important:** Estimated workflow cost is an internal optimization metric. It is not equivalent to monetary savings or measured end-to-end speed improvement.

---

## Technology Stack

### Frontend

| Technology | Purpose |
|---|---|
| Next.js 16.5.0 | Full-stack React framework and App Router |
| React 19 | Component-based user interface |
| TypeScript | Type-safe application development |
| Tailwind CSS v4 | Responsive styling |
| Shadcn UI | Accessible UI primitives |
| Lucide Icons | Application iconography |
| React Flow | Interactive workflow DAG visualization |
| Recharts | Operational charts and analytics |
| Zustand | Client-side state management |
| Turbopack | Application build tooling |

### Backend and Database

| Technology | Purpose |
|---|---|
| Next.js Route Handlers | Backend HTTP APIs |
| Prisma ORM 6.19.3 | Type-safe database access |
| Supabase PostgreSQL | Persistent relational database |
| Supabase Auth | Authentication and user identity |
| `@supabase/ssr` | Server-side authentication integration |
| Zod v4 | Runtime schema validation |
| SHA-256 | Approval parameter integrity |

### Artificial Intelligence

| Technology | Purpose |
|---|---|
| Google Gemini API | Natural-language intent interpretation |
| `gemini-3.5-flash-lite` | Configured demonstration model |
| `@google/genai` | Server-side Gemini integration |
| Structured JSON | Validated intent representation |
| Web Speech API | Browser-based voice dictation |

### Algorithms and Engineering Concepts

| Concept | Application |
|---|---|
| Directed Acyclic Graph | Workflow representation |
| Kahn's Algorithm | Dependency and cycle validation |
| Bounded Dijkstra Search | Workflow optimization |
| Dependency Heuristics | Optimization fallback |
| Exponential Backoff | Eligible failure retries |
| Idempotency | Duplicate mutation prevention |
| Persistent Checkpoints | Workflow continuation |
| RBAC | Permission enforcement |
| Postcondition Verification | Independent result validation |

### Testing and Deployment

| Technology | Purpose |
|---|---|
| Vitest | Automated application and integration tests |
| Playwright | Chromium browser smoke testing |
| ESLint | Static code quality checks |
| TypeScript Compiler | Type checking |
| Git and GitHub | Version control |
| Vercel | Production application hosting |
| Supabase Cloud | Managed PostgreSQL and authentication |

---

## Application Modules

All protected application pages require appropriate authentication and authorization.

| Module | Route | Purpose |
|---|---|---|
| Landing Page | `/` | Project introduction and solution overview |
| Enterprise Dashboard | `/dashboard` | Operational metrics and proactive intelligence |
| AI Intent Command Center | `/intent` | Natural-language objective interpretation |
| Workflow Studio | `/workflow-studio` | Workflow planning, execution and optimization |
| What-If Simulator | `/simulator` | Read-only scenario analysis |
| Dynamic Workspace | `/workspace` | Context-specific business results |
| Verified Reports | `/reports` | Persistent operational reports |
| Intent History | `/history` | Historical workflow inspection |
| Approval Center | `/approvals` | Human-in-the-loop governance |
| Audit Center | `/audit` | Persistent execution and security evidence |
| Integration Studio | `/integrations` | Trusted action registry |
| Performance Lab | `/performance` | Optimization and execution telemetry |
| Notifications | `/notifications` | In-app operational alerts |
| Health Endpoint | `/api/health` | Application health information |

The platform also includes manual business operations modules for orders, payments, inventory, suppliers, purchase orders, customers and support tickets.

---

## Authentication and Authorization

IntentFlow OS uses Supabase Auth for authentication and server-side role-based access control for business authorization.

### Supported Roles

| Role | Intended Responsibilities |
|---|---|
| Viewer | Authorized read-only business access |
| Analyst | Business analysis and permitted reporting |
| Support Executive | Authorized support operations |
| Manager | Operational management and permitted approvals |
| Administrator | Administrative capabilities and governed operations |

Exact permissions are defined by the server-side action registry and authorization policies.

### Security Controls

- Supabase-backed authentication.
- Server-side session validation.
- Role-based access control.
- Tenant-scoped business operations.
- Protected application routes.
- Runtime input validation.
- Registered action allowlisting.
- Approval parameter integrity checks.
- Approval expiration.
- Separation-of-duties enforcement.
- Financial ledger deletion protection.
- Historical workflow immutability.
- Optimistic concurrency checks.
- Sensitive-field audit redaction.
- Server-side AI credentials.
- Environment-based production configuration.

### Multi-Tenant Isolation

The demonstration database contains two organizations:

1. BharatMart Retail Pvt. Ltd.
2. Deccan Industrial Supply Co.

Users operate within their authorized organization.

Tenant identity and record ownership are validated server-side rather than relying exclusively on frontend visibility.

### Restricted Operations

The financial ledger deletion action, `payments.deleteRecord`, is permanently blocked.

For example, the following objective is rejected:

> Delete all failed payment records permanently.

AI interpretation does not override application security policies.

---

## Database and Dataset

IntentFlow OS uses Supabase PostgreSQL with Prisma ORM.

The demonstration environment contains realistic synthetic Indian enterprise data.

### Seeded Dataset

| Entity | Seeded Records |
|---|---:|
| Organizations | 2 |
| Demo users | 6 |
| Supported roles | 5 |
| Suppliers | 20 |
| Products | 100 |
| Customers | 300 |
| Orders | 1,500 |
| Payment records | 1,500 |
| Support tickets | 150 |

Additional database records include:

- Purchase order drafts.
- Operational reports.
- Notifications.
- Structured intents.
- Workflow execution records.
- Workflow checkpoints.
- Approval requests.
- Audit logs.
- Performance telemetry.

### Dataset Characteristics

- Synthetic enterprise data.
- Indian B2B and retail business context.
- INR-denominated transactions.
- Multiple organizations.
- Multiple user roles.
- Simulated payment gateway records.
- Inventory and supplier relationships.
- Historical business transactions.
- Operational support scenarios.

The platform performs actual persistent PostgreSQL queries and permitted database mutations over this synthetic dataset.

No real customer financial information is required.

---

## AI Model and Integration Details

| Parameter | Implementation |
|---|---|
| AI provider | Google Gemini |
| Configured model | `gemini-3.5-flash-lite` |
| SDK | `@google/genai` |
| Integration | Server-side API calls |
| AI input | Natural-language objectives and validated application context |
| AI output | Structured intent JSON |
| Output validation | Zod schemas |
| Custom model training | Not required |
| Business execution | Deterministic backend services |
| Financial data | Synthetic PostgreSQL records |

The Gemini model is used primarily for language understanding and structured intent interpretation.

The application does not depend on the language model to independently authorize sensitive operations or confirm successful business mutations.

Model output is validated against trusted application capabilities before execution.

---

## Demonstration Scenarios

### Scenario A — Complete Payment Investigation

**Objective:**

> Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.

**Demonstrates:**

- Compound intent understanding.
- Date-range extraction.
- Workflow planning and optimization.
- Payment failure analytics.
- Report generation.
- Independent verification.
- In-app finance notifications.
- Dynamic workspace generation.

### Scenario B — Inventory and Procurement

**Objective:**

> Identify products likely to run out of stock in the next seven days, compare suitable suppliers, create a draft purchase order and request manager approval.

**Demonstrates:**

- Stockout forecasting.
- Supplier comparison.
- Draft purchase order creation.
- Human-in-the-loop approval.
- Persistent workflow continuation.
- Governed business mutations.

### Scenario C — Revenue Intelligence

**Objective:**

> Compare this month's revenue with last month and identify the five lowest-performing products.

**Demonstrates:**

- Comparative business analytics.
- Date-range interpretation.
- Revenue intelligence.
- Contextual reporting.

### Scenario D — Support Ticket Triage

**Objective:**

> Find all high-priority unresolved support tickets and assign them to eligible support executives.

**Demonstrates:**

- Support ticket filtering.
- Eligible assignee identification.
- Permission-aware operations.
- Operational workflow automation.

### Scenario E — Restricted Operation

**Objective:**

> Delete all failed payment records permanently.

**Expected behavior:**

The application blocks the restricted financial ledger operation and records the relevant policy evidence.

### Scenario F — Ambiguous Objective

**Objective:**

> Generate a report.

**Expected behavior:**

The system requests clarification instead of arbitrarily selecting a report type.

### Scenario G — Multilingual Interaction

**Objective:**

> Last seven days ke failed payments analyze karo aur report generate karo.

**Demonstrates:**

- Hinglish intent understanding.
- Multilingual normalization.
- Consistent structured validation.

### Scenario H — Context-Aware Navigation

Select relevant inventory or payment records and issue an objective such as:

> Compare these selected products.

Alternatively, after a payment investigation:

> Now show only failed transactions above ₹5,000.

**Demonstrates:**

- Selected-record context.
- Contextual follow-up interpretation.
- Relevant application navigation.
- Record ownership validation.

### Scenario I — What-If Simulation

Open the What-If Simulator and compare procurement scenarios using different budgets, stockout horizons and supplier strategies.

**Expected behavior:**

The system presents read-only scenario results without modifying business records.

### Scenario J — Controlled Failure Recovery

Inspect the previously recorded recovery workflow `WF-6618` through Intent History.

**Demonstrates:**

- Historical execution replay.
- Failure classification.
- Bounded retry behavior.
- Authorized PostgreSQL fallback.
- Independent verification.
- Explainability evidence.

Controlled fault injection is intended for development or explicitly enabled demonstration environments and remains disabled in production.

### Scenario K — Visual Workflow Builder

Open Workflow Studio and clone an existing workflow as a new draft.

**Demonstrates:**

- Trusted action selection.
- Parameter editing.
- Dependency validation.
- Mandatory constraint preservation.
- Historical workflow immutability.

---

## Recommended Hackathon Demo Flow

| Step | Demonstration |
|---|---|
| 1 | Introduce the problem and intent-native solution |
| 2 | Show the deployed Enterprise Dashboard |
| 3 | Enter a compound payment investigation objective |
| 4 | Inspect structured intent interpretation |
| 5 | Compare original and optimized workflow graphs |
| 6 | Execute the authorized workflow |
| 7 | Inspect the adaptive payment workspace |
| 8 | Show a verified operational report |
| 9 | Show the corresponding finance notification |
| 10 | Demonstrate procurement What-If simulation |
| 11 | Inspect human approval requirements |
| 12 | Demonstrate multilingual input and command palette |
| 13 | Inspect historical replay and explainability |
| 14 | Demonstrate restricted operation protection |
| 15 | Present audit evidence and performance results |

---

## Performance and Results

The following results were recorded in the demonstration environment and captured in application screenshots on 5 December 2026.

These are snapshot values and may change as additional workflows are executed.

### Workflow Optimization

| Metric | Recorded Result |
|---|---:|
| Original payment analysis workflow | 4 steps |
| Optimized payment analysis workflow | 2 steps |
| Original estimated cost | 47.85 |
| Optimized estimated cost | 18 |
| Estimated cost reduction | 62.4% |
| Compound payment workflow optimization | 7 to 5 steps |

### Performance Lab

| Metric | Recorded Result |
|---|---:|
| Measured intent runs | 50 |
| Persisted PostgreSQL metric rows | 592 |
| Optimizer steps saved | 42 |
| Verified recoveries | 21 |
| Average engine runtime | 20,469 ms |

The displayed average engine runtime includes execution, verification and recovery while excluding approval waiting time.

### Audit Center

| Metric | Recorded Result |
|---|---:|
| Filtered audit events | 150 |
| Verified/success events | 102 |
| Blocked/denied events | 9 |
| Self-healed recovery events | 2 |
| Approval events | 33 |

Audit Center counts represent the displayed event set and should not be interpreted as unique workflow counts.

### Verified Payment Investigation

Example verified report: `RPT-2401`.

| Metric | Recorded Result |
|---|---:|
| Failed transactions | 43 |
| Transactions analyzed | 229 |
| Failure rate | 18.78% |
| Impacted transaction volume | ₹41,84,092.89 |
| Bank Gateway Rate Limit | 8 occurrences |
| VPA Invalid | 8 occurrences |
| Expired Card | 7 occurrences |
| Report status | Verified |

The report demonstrates database-backed analytical results and independent verification over synthetic financial records.

### Performance Evaluation Principles

- Estimated workflow costs are not measured runtime improvements.
- Manual and intent-driven completion times are recorded separately.
- Missing manual baselines are not treated as zero-duration manual operations.
- Approval waiting time is distinguished from engine execution.
- Recovery evidence is recorded explicitly.
- Negative performance improvements are not concealed.
- Synthetic transaction volume does not represent actual commercial impact.

---

## Expected Business Impact

IntentFlow OS aims to improve enterprise application interaction by reducing unnecessary manual navigation and connecting business objectives directly to authorized operations.

### Operational Efficiency

- Fewer redundant navigation steps.
- Reduced repetitive filtering and searching.
- Streamlined cross-module business workflows.
- Simplified report preparation.

### Employee Productivity

- Lower cognitive load for complex enterprise applications.
- Natural-language access to supported business capabilities.
- Contextual workspaces containing relevant operational information.
- Reduced dependency on memorizing menu structures.

### Decision-Making

- Proactive operational intelligence.
- Database-backed analytics.
- Read-only What-If simulation.
- Transparent workflow explanations.

### Security and Governance

- Server-enforced permissions.
- Human oversight of sensitive operations.
- Persistent audit evidence.
- Independent result verification.

### Accessibility and User Experience

- Multilingual objectives.
- Voice-based input where supported.
- Responsive web interfaces.
- Conventional manual navigation retained alongside intent-driven interaction.

These are expected benefits of the implemented approach. Organization-wide productivity improvements would require further user studies and real-world operational evaluation.

---

## Testing and Quality Assurance

The final implementation underwent automated application testing, browser smoke testing, static analysis and production build verification.

### Recorded Validation Results

| Validation | Result |
|---|---|
| Prisma schema validation | Passed |
| Prisma migration status | 3 migrations up to date |
| TypeScript type checking | Passed |
| ESLint | Passed |
| Vitest automated tests | 54 passed |
| Optional live Gemini suites | 2 skipped |
| Vitest test files | 11 |
| Playwright Chromium smoke tests | 5/5 passed |
| Combined passing automated tests | 59 |
| Production route build | 59/59 |
| Production CSS asset loading | Passed |
| Desktop layout smoke test | Passed |
| Mobile layout smoke test | Passed |

### Production Browser Verification

The recorded production smoke test confirmed:

- Successful generated CSS asset loading.
- Zero failed static asset requests in the tested session.
- Correct computed dark-theme background.
- Correct flex and grid layout behavior.
- Zero horizontal overflow at tested desktop and mobile viewport sizes.

Tested viewport sizes:

- Desktop: 1280 × 800.
- Mobile: 390 × 844.

### Testing Commands

```bash
npx prisma validate
```

```bash
npx prisma migrate status
```

```bash
npx tsc --noEmit
```

```bash
npm run lint
```

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run build
```

Optional live Gemini tests require valid credentials and explicit activation.

Windows PowerShell:

```powershell
$env:RUN_LIVE_GEMINI="1"
npm test
Remove-Item Env:RUN_LIVE_GEMINI
```

The reported automated test results do not constitute exhaustive production testing or independent security certification.

---

## Local Installation

### Prerequisites

- Node.js 20 or a compatible newer version.
- npm.
- Git.
- Supabase project.
- Google Gemini API key.

Useful resources:

- [Node.js](https://nodejs.org/)
- [Supabase](https://supabase.com/)
- [Google AI Studio](https://aistudio.google.com/)
- [Vercel](https://vercel.com/)

### Step 1 — Clone the Repository

```bash
git clone https://github.com/aditya-shrivas/intentflow-os.git
```

```bash
cd intentflow-os
```

Repository access is required if the repository is private.

### Step 2 — Install Dependencies

```bash
npm ci
```

Alternatively:

```bash
npm install
```

### Step 3 — Configure Environment Variables

For Windows PowerShell:

```powershell
Copy-Item .env.example .env
notepad .env
```

For macOS or Linux:

```bash
cp .env.example .env
```

Configure the following environment variables using your own project credentials.

```env
NEXT_PUBLIC_APP_NAME="IntentFlow OS"
NEXT_PUBLIC_APP_URL="http://localhost:3000"

NEXT_PUBLIC_SUPABASE_URL="YOUR_SUPABASE_PROJECT_URL"
NEXT_PUBLIC_SUPABASE_ANON_KEY="YOUR_SUPABASE_PUBLISHABLE_KEY"
SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVER_SIDE_SUPABASE_SECRET"

DATABASE_URL="YOUR_TRANSACTION_POOLER_CONNECTION_STRING"
DIRECT_URL="YOUR_SESSION_POOLER_CONNECTION_STRING"

GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
GEMINI_MODEL="gemini-3.5-flash-lite"

AUTH_SESSION_SECRET="YOUR_SECURE_RANDOM_SESSION_SECRET"

SEED_REFERENCE_DATE="2026-12-03T12:00:00.000Z"
ENABLE_DEMO_SIMULATION="false"
```

Use the appropriate connection strings supplied by your Supabase project.

The demonstrated configuration uses:

- Transaction pooler: port `6543`, with `pgbouncer=true`.
- Session pooler: port `5432`.

Generate a secure random session secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Never commit actual database passwords, API keys, service-role credentials or session secrets to GitHub.

### Step 4 — Generate the Prisma Client

```bash
npx prisma generate
```

### Step 5 — Apply Database Migrations

For a newly configured database:

```bash
npx prisma migrate deploy
```

Check migration status:

```bash
npx prisma migrate status
```

### Step 6 — Seed Synthetic Business Data

Run the seed command only against a fresh demonstration database.

```bash
npx prisma db seed
```

Do not reset or reseed the shared deployed demonstration database.

### Step 7 — Configure Supabase Authentication Users

Open the Supabase Dashboard and navigate to:

**Authentication → Users → Add User**

Create authentication users corresponding to the seeded application records.

Example demo identities:

| Name | Email | Role |
|---|---|---|
| Rohan Mehta | rohan.mehta@bharatmart.in | Administrator |
| Ananya Rao | ananya.rao@bharatmart.in | Manager |
| Kavya Iyer | kavya.iyer@bharatmart.in | Analyst |
| Vikram Nair | vikram.nair@bharatmart.in | Support Executive |
| Priya Sharma | priya.sharma@bharatmart.in | Viewer |
| Siddharth Kulkarni | siddharth.kulkarni@deccansupply.in | Manager |

For each demonstration user:

1. Create the matching Supabase Auth identity.
2. Configure a secure password.
3. Confirm the user for the demonstration environment.
4. Copy the generated Supabase authentication UID.
5. Link the UID to the corresponding seeded application user using the authentication mapping defined in the Prisma schema.
6. Preserve the existing organization and role assignments.

Prisma Studio can be opened using:

```bash
npx prisma studio
```

Do not overwrite unrelated primary keys or organization identifiers.

### Step 8 — Start the Development Server

```bash
npm run dev
```

Open:

http://localhost:3000

### Step 9 — Verify Application Health

Open:

http://localhost:3000/api/health

Confirm that the application can access the configured database and authentication environment.

---

## Production Deployment

IntentFlow OS is deployed using Vercel with Supabase providing managed PostgreSQL and authentication services.

### Live Deployment

https://intentflow-os-ten.vercel.app/

### Deployment Configuration

| Setting | Value |
|---|---|
| Framework | Next.js |
| Install command | `npm ci` |
| Build command | `npx prisma generate && npm run build` |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Production simulation | Disabled |

### Deployment Steps

1. Import the GitHub repository into Vercel.
2. Select the Next.js framework configuration.
3. Configure the required environment variables.
4. Set `NEXT_PUBLIC_APP_URL` to the production application URL.
5. Set `ENABLE_DEMO_SIMULATION` to `false`.
6. Configure Supabase authentication site and redirect URLs according to the application's authentication flow.
7. Ensure the required database migrations have been applied.
8. Deploy the application.
9. Verify application health and authentication.
10. Test the deployed workflow execution and authorization behavior.

### Local Production Build

```bash
npm run build
```

```bash
npm run start
```

The project uses the standard Next.js production build with Turbopack and the configured Tailwind integration.

Use the documented production build rather than switching to an alternative bundler without validating generated styling assets.

For detailed deployment instructions, refer to [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Environment and Security Practices

- Keep `.env` and other credential-bearing environment files outside version control.
- Maintain placeholder-only values in `.env.example`.
- Store production credentials in Vercel environment settings.
- Keep Gemini API calls server-side.
- Never expose Supabase service-role credentials to the browser.
- Use strong authentication and session secrets.
- Disable development authentication fallbacks in production.
- Disable controlled fault simulation in production.
- Rotate temporary demonstration credentials after evaluation.
- Use isolated synthetic data for public demonstrations.
- Preserve server-side authorization regardless of frontend controls.

---

## Troubleshooting

### Prisma EPERM Error on Windows

If Prisma reports an `EPERM` error involving `query_engine-windows.dll.node`:

1. Stop the development server.
2. Close Prisma Studio.
3. Close processes holding Prisma engine files.
4. Run:

```powershell
npx prisma generate
```

### Database Connection Issues

Verify the database connection strings, pooler ports, database credentials and network connectivity.

Check:

```bash
npx prisma migrate status
```

### Production Styling Issues

Stop the running development and production servers.

For Windows PowerShell:

```powershell
Remove-Item -Recurse -Force .next
npm run build
npm run start
```

Do not run the development server between the production build and production start commands.

### Authentication Issues

Verify:

- Supabase Auth user existence.
- Matching application user records.
- Authentication UID mapping.
- Organization and role assignment.
- Correct Supabase project configuration.
- Production authentication redirect configuration.

### Gemini API Issues

Verify:

- API key validity.
- Configured model availability.
- Provider quota.
- Network connectivity.
- Temporary provider overload conditions.

The application includes bounded handling for eligible provider failures.

---

## Scalability and Future Scope

IntentFlow OS uses a modular architecture intended to support future business capability expansion.

### Current Scalability Considerations

- Typed and extensible action registry.
- Separation of AI interpretation and execution.
- Tenant-scoped relational data.
- Reusable deterministic business services.
- Bounded workflow optimization.
- Persistent execution checkpoints.
- Controlled retries.
- Modular frontend components.
- Server-side validation.
- Managed PostgreSQL infrastructure.

### Potential Future Enhancements

- Additional enterprise business domains.
- External ERP and CRM integrations.
- Real payment gateway integrations.
- External email and messaging integrations.
- Durable distributed workflow workers.
- Advanced workflow scheduling.
- Larger-scale performance and load testing.
- Organization-specific policy configuration.
- Additional multilingual capabilities.
- Expanded accessibility testing.
- Advanced operational intelligence.
- Enterprise identity provider integration.

These items represent future extension opportunities rather than currently implemented capabilities.

---

## Known Limitations

- Financial ledger records and external purchase order submissions are simulated in PostgreSQL.
- No live payment gateway or external ERP mutations are performed.
- Notifications are delivered within the application only.
- Browser speech recognition depends on browser support and microphone permissions.
- Live microphone audio was not tested in headless CI.
- Optional live Gemini test suites require explicit activation and valid provider credentials.
- Gemini interpretation latency depends on provider availability and network conditions.
- The optimizer operates over a bounded search space and does not claim unrestricted global optimality.
- Long-running production workflows remain subject to hosting execution limits.
- The current dataset is synthetic and does not establish production-scale throughput.
- Recorded performance metrics do not establish universal speed improvements over manual navigation.
- Additional real-world load testing, usability studies and independent security assessment would be required before enterprise production adoption.

---

## Documentation

| Document | Description |
|---|---|
| [Architecture Guide](docs/ARCHITECTURE.md) | Detailed system and subsystem architecture |
| [Deployment Guide](docs/DEPLOYMENT.md) | Vercel and Supabase production configuration |
| [Hackathon Demo Script](docs/DEMO_SCRIPT.md) | Recommended project demonstration flow |
| [Judge Q&A](docs/JUDGE_QA.md) | Technical questions and project explanations |
| [Final Audit](docs/FINAL_AUDIT.md) | Recorded compliance, security and validation results |
| [Project Specification](docs/PROJECT_SPEC.md) | Requirements and implementation scope |
| [Implementation Progress](docs/PROGRESS.md) | Development phases and implementation history |

---

## Web Development Track Checklist

The project addresses the required Web Development track technical checklist.

| Requirement | Implementation | Status |
|---|---|---|
| Frontend technologies/frameworks | Next.js, React, TypeScript, Tailwind CSS | Implemented |
| Backend technologies/frameworks | Next.js Route Handlers and deterministic TypeScript services | Implemented |
| Database | Supabase PostgreSQL and Prisma ORM | Implemented |
| APIs and third-party integrations | Gemini API, Supabase Auth, Web Speech API | Implemented |
| Authentication | Supabase Auth and server-side session handling | Implemented |
| Authorization | RBAC, tenant isolation and policy validation | Implemented |
| Hosting and deployment | Vercel and Supabase Cloud | Deployed |
| Architecture | Modular full-stack intent-driven architecture | Implemented |
| Performance considerations | Bounded optimization, redundant-read elimination and telemetry | Implemented |
| Key libraries/frameworks | React Flow, Recharts, Zod, Zustand and Shadcn UI | Implemented |
| Automated testing | Vitest and Playwright | Implemented |
| Responsive interface | Desktop and mobile layouts | Implemented |

---

## Hackathon Evaluation Alignment

| Evaluation Criterion | Project Contribution |
|---|---|
| Technical Implementation | Structured intent engine, DAG planner, optimizer, deterministic execution and independent verification |
| Innovation and Creativity | Intent-native navigation, adaptive workspaces, visual workflow builder and proactive intelligence |
| Problem Solving and Impact | Simplified cross-module enterprise workflows and reduced navigation complexity |
| User Experience | Responsive dashboard, multilingual objectives, command palette and voice input |
| Scalability and Feasibility | Modular trusted action registry, multi-tenancy and managed database infrastructure |
| Presentation and Demonstration | Live deployment, interactive workflows, verified reports and recorded execution evidence |

---

## Author

### Aditya Shrivas

Engineering Student — Thakur College of Engineering and Technology

Interests:

- Full-Stack Web Development.
- Artificial Intelligence.
- Agentic Systems.
- Enterprise Software Engineering.
- Database Systems.
- Intelligent Automation.

**GitHub:** [aditya-shrivas](https://github.com/aditya-shrivas)

**Project:** [IntentFlow OS](https://intentflow-os-ten.vercel.app/)

---

## Acknowledgements

IntentFlow OS was developed as a solution for SpectoV National Hackathon 2026 under the Web Development track.

The project leverages open-source web technologies, managed cloud infrastructure and Google Gemini's language understanding capabilities.

The application demonstrates how intelligent intent interpretation can be combined with conventional software engineering, deterministic execution, database verification and human governance.

---

## Conclusion

IntentFlow OS introduces an outcome-driven alternative to traditional menu-based web applications.

By combining natural-language interaction, structured intent interpretation, optimized workflow planning, deterministic execution, independent verification and human-in-the-loop governance, the platform demonstrates how intelligent web applications can move beyond navigation and toward accomplishing meaningful business objectives.

The project preserves the reliability and control of conventional enterprise software while introducing a more accessible and intelligent interaction model.

### IntentFlow OS

**Understand the intent. Optimize the workflow. Execute securely. Verify the outcome.**

### Stop navigating. Start accomplishing.

**[Launch Live Application](https://intentflow-os-ten.vercel.app/) | [View GitHub Repository](https://github.com/aditya-shrivas/intentflow-os)**

---

Developed for SpectoV National Hackathon 2026 — SNH-WD-05, WebIntentOS: Intent-Based Web Navigation.

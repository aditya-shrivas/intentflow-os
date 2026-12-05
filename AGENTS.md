<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# IntentFlow OS — Persistent Agent & Developer Instructions

Always inspect `docs/PROJECT_SPEC.md`, `docs/PROGRESS.md`, and `docs/FINAL_AUDIT.md` before changing core architecture or business rules.

## 1. Architecture Constraints
- **Intent-Native Mandate (`SNH-WD-05`)**: IntentFlow OS is **not** a chatbot overlay. Gemini (`src/lib/ai/gemini-provider.ts`) proposes structured intent JSON only; deterministic TypeScript services validate, authorize, plan, optimize, execute, independently verify, and audit every workflow step.
- **Shared Business Services**: Manual UI routes and AI-driven workflows must execute the exact same PostgreSQL-backed service functions in `src/lib/services/`.
- **Single-App Stack**: Keep Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, Shadcn UI, Supabase PostgreSQL + Auth, Prisma ORM, Zod, React Flow, Recharts, and `@google/genai`. Do not add OpenAI, Groq, Redis, BullMQ, or separate worker servers.

## 2. Security & Data Integrity Rules
- **Server-Side RBAC & Tenant Isolation**: Always resolve identity and membership server-side via `requireAuthContext` in `src/lib/auth/rbac.ts`. Never trust client-supplied `userId`, `role`, `organizationId`, or permission flags.
- **No Arbitrary Execution**: Reject arbitrary AI-generated code, raw SQL, shell commands, or unrestricted external URLs. Only registered `ActionDefinition` handlers and trusted UI components (`src/lib/workspace/component-registry.ts`) may run.
- **Immutable Ledger & Approvals**: Keep financial operations simulated (`payments.deleteRecord` permanently blocked for all roles). Separate purchase order draft approval (`purchaseOrders.approveDraft`) from explicit submission (`purchaseOrders.submit`), enforcing parameter hashes, expiration, and separation of duties.
- **Secrets & Production Auth**: Keep `.env*` ignored by Git and `.env.example` placeholder-only. Never allow dev seeded/cookie fallback or insecure fallback secrets in `NODE_ENV === "production"`. Keep `ENABLE_DEMO_SIMULATION="false"` in production unless explicitly gated for a secure demo.
- **Preserve Historical Auditability**: Never truncate, reset, or rewrite persisted workflow histories (`WF-2059`, `WF-1435`, `WF-9889`, `WF-6618`, `PO-2026-620`).

## 3. Token-Efficient Development & Verification Rules
1. Search targeted symbols before reading files; read only relevant ranges (`<= 150` lines) rather than scanning whole repositories.
2. Run production builds using `npm run build` (`next build`, Turbopack with `@tailwindcss/turbopack` configured in `next.config.ts` to emit all Tailwind v4 CSS utility classes cleanly).
3. Avoid destructive `prisma migrate reset` or re-seeding live databases. Use additive migrations (`npx prisma migrate deploy`).
4. After edits, verify `npx prisma validate`, `npx tsc --noEmit`, `npm run lint`, targeted Vitest suites, `npm test`, `npm run test:e2e` (Playwright smoke suite when UI/auth flows change), and `npm run build`, then update `docs/PROGRESS.md` honestly reporting exact PASS/FAIL/SKIPPED/NOT TESTED status.

# IntentFlow OS — Production Deployment Guide

This guide prepares **IntentFlow OS (`SNH-WD-05`)** for deployment using **GitHub + Vercel + Supabase (PostgreSQL & Auth) + Google Gemini API**.

---

## 1. Pre-Deployment Security & Credential Checklist

> [!WARNING]
> `.env.example` previously included example project credentials during early development. Before pushing to a public repository or deploying, verify `.env.example` contains **placeholders only** (already fixed in Phase 7) and **rotate** any previously exposed Supabase DB password, Service Role key, Gemini API key, and `AUTH_SESSION_SECRET`.

1. Ensure `.gitignore` includes `.env*` and run `git ls-files ".env*"` to confirm no `.env` file is tracked in Git.
2. Rotate Supabase credentials if needed in **Supabase Dashboard -> Project Settings -> Database** and **API Keys**.
3. Generate a strong random 32+ character `AUTH_SESSION_SECRET` (PowerShell):
   ```powershell
   [Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
   ```

---

## 2. Environment Variables Reference

### Public Variables (`NEXT_PUBLIC_*` — safe for browser bundle)
| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Deployed canonical URL (e.g., `https://intentflow-os.vercel.app`) |
| `NEXT_PUBLIC_APP_NAME` | Application title (`IntentFlow OS`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon / publishable client key |

### Server-Only Variables (NEVER prefix with `NEXT_PUBLIC_`)
| Variable | Purpose |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Admin Supabase key (server-side only) |
| `DATABASE_URL` | Supabase Transaction Pooler (`port 6543`, `?pgbouncer=true`) |
| `DIRECT_URL` | Supabase Session Pooler / Direct (`port 5432`) for Prisma migrations |
| `GEMINI_API_KEY` | Google Gemini API key (never exposed to browser) |
| `GEMINI_MODEL` | Primary structured intent model (`gemini-3.5-flash-lite`) |
| `GEMINI_FALLBACK_MODELS` | Comma-separated Gemini fallback models (`gemini-3.5-flash`) |
| `AUTH_SESSION_SECRET` | Random 32+ char secret (required by production safety checks) |
| `SEED_REFERENCE_DATE` | Optional anchor date for synthetic dataset queries (`2026-12-03T12:00:00.000Z`) |
| `BUSINESS_TIMEZONE` | Deterministic relative-date timezone (`Asia/Kolkata`) |
| `ENABLE_DEMO_SIMULATION` | Set `"false"` in production (enable `"true"` only for a controlled demo deployment) |

---

## 3. Supabase Production Setup

1. **Migrations (Safe / Additive)**:
   ```powershell
   npx prisma migrate deploy
   ```
   Never run `prisma migrate reset` on your live database.
2. **Seed Synthetic Demo Data (Fresh DB only)**:
   ```powershell
   npx prisma db seed
   ```
3. **Create Auth Users & Configure Redirect URLs**:
   - In **Supabase Dashboard -> Authentication -> Users**, ensure the seeded email addresses exist and are confirmed.
   - In **Authentication -> URL Configuration**:
     - Set **Site URL** to your production domain (`https://<your-app>.vercel.app`).
     - Add `https://<your-app>.vercel.app/**` and `http://localhost:3000/**` to **Redirect URLs**.
4. **Production Auth Enforcement**:
   - When `NODE_ENV === "production"`, `isDevAuthFallbackAllowed()` returns `false`. Passwordless local cookie fallback and in-memory seeded data fallback are automatically disabled; users must sign in via Supabase Authentication.

---

## 4. Vercel Deployment Steps

1. Push the repository to **GitHub** (double-check `git status` shows no `.env` files).
2. Sign in to [vercel.com](https://vercel.com), click **Add New -> Project**, and import your GitHub repository.
3. Under **Build & Development Settings**:
   - **Framework Preset**: `Next.js`
   - **Install Command**: `npm install`
   - **Build Command**:
     ```bash
     npx prisma generate && npm run build
     ```
     *(Runs `next build` via Turbopack with `@tailwindcss/turbopack` configured in `next.config.ts` so Tailwind CSS v4 utility classes compile cleanly for `npm run start` / Vercel.)*
4. Add every environment variable from Section 2 in **Project Settings -> Environment Variables**.
5. Click **Deploy** (do not deploy live without verifying Supabase credentials and redirect URLs first).

---

## 5. Post-Deploy Health & Auth Verification

1. **Health Endpoint**: Open `https://<your-app>.vercel.app/api/health` and verify HTTP `200` with `"database": { "connected": true, "mode": "postgresql" }` and `"supabaseAuth": { "configured": true }`. Note: in production, raw database connection errors are sanitized.
2. **Authentication Test**: Visit `/login` and sign in with a valid Supabase user (`rohan.mehta@bharatmart.in` or `ananya.rao@bharatmart.in`). Confirm redirect to `/dashboard`.
3. **Serverless Execution & Continuation Notes**:
   - Vercel Hobby serverless functions typically have short execution timeouts (10–60s depending on plan) whereas multi-step workflows invoking live Gemini + PostgreSQL + retries take several seconds (measured 5–21s in integration runs).
   - IntentFlow OS protects long workflows using persistent PostgreSQL checkpoints (`WorkflowCheckpoint`) and atomic step claims (`PENDING -> RUNNING`). If a serverless invocation times out mid-run, refreshing `/workflow-studio` or clicking **Resume** safely continues remaining steps without duplicating already-checkpointed mutations.
   - If Gemini hits strict regional latency or rate limits on serverless cold starts during a live presentation, run locally (`npm run dev` or `npm run build; npm run start`) as an immediate zero-limit alternative.

---

## 6. Troubleshooting Deployment Issues

- **Missing Tailwind utility styles in `npm run start`**: Ensure production builds use `npm run build` (`next build`, Turbopack with `@tailwindcss/turbopack` in `next.config.ts`), not `next build --webpack`.
- **`@prisma/client` missing in Vercel**: Prefix the build command with `npx prisma generate && npm run build`.
- **`401` on `/api/auth/login` in production**: Confirm user exists and is **Auto Confirmed** in **Supabase -> Authentication -> Users** and matches a row in PostgreSQL `User` + `OrganizationMembership`.
- **Database connection timeouts (`P1001`)**: Verify `DATABASE_URL` uses port `6543` with `?pgbouncer=true` and `DIRECT_URL` uses port `5432`.

---

## 7. Automated Test & Playwright Verification (Pre-Release)
1. **Vitest Integration & Security Regression**:
   ```powershell
   npm test
   ```
   *(Runs Phases 2–10 suites against PostgreSQL sequentially without pool exhaustion; live Gemini specs run when `RUN_LIVE_GEMINI=1`.)*
2. **Playwright Chromium Browser Smoke Suite**:
   ```powershell
   npm run test:e2e
   ```
   *(Runs headless Chromium checks against `http://localhost:3005` covering auth/RBAC, Command Palette + mocked voice, What-If Simulator, Historical Replay + Explainability + Visual Workflow Builder validations, and mobile responsive layout without hardcoding credentials.)*
3. **Production Build & Styling Verification**:
   ```powershell
   npm run build
   npm run start
   ```

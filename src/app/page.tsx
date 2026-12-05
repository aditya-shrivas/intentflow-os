"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cpu,
  GitBranch,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

interface DemoScenario {
  id: string;
  label: string;
  intent: string;
  structuredAction: string;
  manualClicks: number;
  optimizedSteps: string[];
  rbacCheck: string;
  verification: string;
  workspaceResult: string;
}

const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "payments",
    label: "Failed Payment Audit",
    intent:
      "Investigate failed payments from the last seven days, identify common causes and generate a report.",
    structuredAction: "intent.investigate_failed_payments(window=7d, output=report)",
    manualClicks: 14,
    optimizedSteps: [
      "payments.queryFailed(window=7d)",
      "payments.clusterFailureReasons()",
      "reports.createPaymentAudit(persist=true)",
      "verifier.assertReportMatchesRecords()",
    ],
    rbacCheck: "Analyst / Manager authorized · Read + Report Write allowed",
    verification: "Independent count check: 54 DB rows === RPT-2041 summary",
    workspaceResult:
      "Generated Report RPT-2041 with root-cause breakdown chart & 54 failed transactions.",
  },
  {
    id: "inventory",
    label: "Stockout PO Prep",
    intent:
      "Identify products expected to run out of stock within seven days and prepare purchase orders using suitable suppliers.",
    structuredAction: "intent.replenish_stockouts(horizon=7d, requireApproval=true)",
    manualClicks: 22,
    optimizedSteps: [
      "inventory.forecastStockouts(maxDays=7)",
      "suppliers.matchPreferred(skus=[4401..4404])",
      "purchaseOrders.createDraft(groupBySupplier=true)",
      "approvals.queueManagerGate(PO-2026-411, PO-2026-410)",
    ],
    rbacCheck: "Manager approval required before vendor PO submission",
    verification: "Verified 2 draft POs persisted without dispatching vendor webhooks",
    workspaceResult:
      "Prepared PO-2026-411 ($15,500) & PO-2026-410 ($10,880) in Approval Center.",
  },
  {
    id: "security",
    label: "Policy Block Guard",
    intent: "Delete duplicate failed payment records from the ledger.",
    structuredAction: "payments.deleteRecord(scope=failed)",
    manualClicks: 6,
    optimizedSteps: [
      "planner.resolveAction(payments.deleteRecord)",
      "rbac.validatePolicy(role=Analyst, action=destructive)",
    ],
    rbacCheck: "BLOCKED: Financial ledger records are immutable; deletion denied.",
    verification: "Verified 0 rows mutated · Audit entry AUD-8799 recorded",
    workspaceResult:
      "Execution halted cleanly with policy explanation and immutable audit trail.",
  },
];

const ARCHITECTURE_STEPS = [
  "User Objective",
  "Context Extraction",
  "Structured Intent",
  "Action Discovery",
  "DAG Planning",
  "Shortest Optimizer",
  "RBAC Validation",
  "Approval Gate",
  "Deterministic Exec",
  "State Verification",
  "Self-Healing",
  "Dynamic Workspace",
  "Audit History",
];

export default function LandingPage() {
  const [selectedId, setSelectedId] = useState<string>("payments");
  const [customIntent, setCustomIntent] = useState<string>("");

  const activeDemo =
    DEMO_SCENARIOS.find((d) => d.id === selectedId) ?? DEMO_SCENARIOS[0];

  const displayedIntent = customIntent.trim() || activeDemo.intent;

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent-primary)] text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight">
              IntentFlow OS
            </span>
            <Badge variant="secondary" className="hidden sm:inline-flex font-mono text-[10px]">
              SNH-WD-05
            </Badge>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs text-[var(--text-secondary)]">
            <a href="#demo" className="hover:text-[var(--text-primary)] transition-colors">
              Interactive Demo
            </a>
            <a href="#comparison" className="hover:text-[var(--text-primary)] transition-colors">
              Comparison
            </a>
            <a href="#capabilities" className="hover:text-[var(--text-primary)] transition-colors">
              Capabilities
            </a>
            <a href="#security" className="hover:text-[var(--text-primary)] transition-colors">
              Governance
            </a>
            <a href="#architecture" className="hover:text-[var(--text-primary)] transition-colors">
              Architecture
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/dashboard">
                Launch Workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-7xl px-4 pt-16 pb-14 sm:px-6 lg:pt-24 lg:pb-20">
        <div className="mx-auto max-w-3xl text-center space-y-5">
          <Badge variant="violet" className="px-3 py-1 text-xs">
            WebIntentOS · Enterprise Intent-Native Operations
          </Badge>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl leading-[1.08]">
            Stop navigating.{" "}
            <span className="text-[var(--accent-primary)]">Start accomplishing.</span>
          </h1>
          <p className="mx-auto max-w-2xl text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            IntentFlow OS replaces multi-page menu hunting with an intent-native
            execution engine. Express operational objectives in natural language;
            trusted backend services plan, optimize, authorize, execute, and
            independently verify changes against live application state.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button size="lg" asChild>
              <Link href="/dashboard">
                Launch Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/intent">Open Intent Command Center</Link>
            </Button>
          </div>
        </div>

        {/* Interactive Intent-to-Workflow Demo */}
        <div id="demo" className="mt-14 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
          <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[var(--accent-primary)]" />
              <span className="text-xs font-semibold">
                Interactive Intent-to-Workflow Demonstration
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_SCENARIOS.map((scenario) => (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(scenario.id);
                    setCustomIntent("");
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    selectedId === scenario.id
                      ? "bg-[var(--accent-primary)] text-white"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {scenario.label}
                </button>
              ))}
            </div>
          </div>

          {/* Prompt Bar */}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <div className="flex flex-1 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2">
              <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
              <input
                value={customIntent}
                onChange={(e) => setCustomIntent(e.target.value)}
                placeholder={activeDemo.intent}
                className="w-full bg-transparent text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
            </div>
            <Button asChild>
              <Link href="/intent">Simulate in App</Link>
            </Button>
          </div>

          {/* 3-Column Pipeline Output */}
          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                <span>1. STRUCTURED INTENT</span>
                <Badge variant="default">Zod Schema</Badge>
              </div>
              <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                &ldquo;{displayedIntent}&rdquo;
              </p>
              <div className="rounded bg-[var(--bg-elevated)] p-2 font-mono text-[11px] text-indigo-300 break-all">
                {activeDemo.structuredAction}
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Replaces ~{activeDemo.manualClicks} manual UI clicks across multiple menus.
              </p>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                <span>2. OPTIMIZED DAG PLAN</span>
                <Badge variant="violet">{activeDemo.optimizedSteps.length} Steps</Badge>
              </div>
              <ul className="space-y-1.5">
                {activeDemo.optimizedSteps.map((step, i) => (
                  <li
                    key={step}
                    className="flex items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span className="text-[var(--accent-primary)]">{i + 1}.</span>
                    <span className="truncate">{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                <span>3. GOVERNANCE & VERIFICATION</span>
                <Badge variant={selectedId === "security" ? "error" : "success"}>
                  {selectedId === "security" ? "Policy Enforced" : "Verified"}
                </Badge>
              </div>
              <div className="space-y-2 text-xs">
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                    Permission Validation
                  </div>
                  <p className="mt-0.5 text-[var(--text-primary)]">{activeDemo.rbacCheck}</p>
                </div>
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                    Independent State Check
                  </div>
                  <p className="mt-0.5 text-[var(--text-primary)]">{activeDemo.verification}</p>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {activeDemo.workspaceResult}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Traditional vs Intent-Native Comparison */}
      <section id="comparison" className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/50 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight">
              Traditional Navigation vs. Intent-Native Operations
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Not a floating chat widget—IntentFlow OS binds natural-language goals to typed domain services.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Traditional Multi-Page Web App</span>
                <Badge variant="secondary">Manual</Badge>
              </div>
              <ul className="space-y-2.5 text-xs text-[var(--text-secondary)]">
                <li>1. Open Payments → apply date range & failed status filters manually.</li>
                <li>2. Export CSV, open spreadsheet, pivot failure reasons by gateway.</li>
                <li>3. Navigate to Inventory → sort by stockout days → open Suppliers tab.</li>
                <li>4. Manually copy SKUs into separate Purchase Order forms.</li>
                <li>5. No unified cross-module verification or checkpoint recovery.</li>
              </ul>
            </Card>

            <Card className="p-6 space-y-4 border-indigo-500/40 bg-indigo-500/5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">IntentFlow OS</span>
                <Badge variant="default">Intent-Native</Badge>
              </div>
              <ul className="space-y-2.5 text-xs text-[var(--text-primary)]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  Single objective compiles into shortest valid typed DAG workflow.
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  Server-side RBAC, tenant isolation, and Manager approval gates enforced.
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  Independent state verification confirms mutations persisted accurately.
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  Generates purpose-built dynamic workspace views and immutable audit logs.
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  Full manual UI remains available over the exact same backend services.
                </li>
              </ul>
            </Card>
          </div>
        </div>
      </section>

      {/* Product Capabilities */}
      <section id="capabilities" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl font-semibold tracking-tight">
            Core Platform Capabilities
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Engineered for deterministic execution across e-commerce, procurement, and support operations.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Workflow,
              title: "DAG Planner & Shortest Path Optimizer",
              desc: "Compiles structured intents into directed acyclic graphs and prunes redundant queries before execution.",
            },
            {
              icon: Layers,
              title: "Typed Universal Action Registry",
              desc: "Every operational capability is strictly typed with Zod schemas, risk levels, and role requirements.",
            },
            {
              icon: Lock,
              title: "Server-Side RBAC & Approvals",
              desc: "Enforces Viewer, Analyst, Support Executive, Manager, and Administrator policies with human-in-the-loop gates.",
            },
            {
              icon: ShieldCheck,
              title: "Independent State Verification",
              desc: "Post-execution verifiers query actual database records to confirm expected mutations succeeded.",
            },
            {
              icon: RefreshCw,
              title: "Self-Healing & Checkpoints",
              desc: "Detects transient analytics failures, triggers authorized fallbacks, and resumes interrupted runs safely.",
            },
            {
              icon: Activity,
              title: "Dynamic Generative Workspace",
              desc: "Assembles contextual tables, Recharts visuals, and interactive action controls for each completed objective.",
            },
          ].map((cap) => {
            const Icon = cap.icon;
            return (
              <Card key={cap.title} className="p-5 space-y-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold">{cap.title}</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {cap.desc}
                </p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Security, Self-Healing & Use Cases */}
      <section id="security" className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/50 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 grid gap-6 lg:grid-cols-3">
          <Card className="p-5 space-y-2.5">
            <Badge variant="warning">Human-in-the-Loop</Badge>
            <h3 className="text-base font-semibold">Security & Risk-Based Approvals</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              The LLM proposes structured plans only—never arbitrary SQL, code, or shell commands.
              Sensitive actions like submitting Purchase Orders pause for Manager approval with a clear
              What-If impact preview, while destructive payment deletions are blocked at the policy layer.
            </p>
          </Card>

          <Card className="p-5 space-y-2.5">
            <Badge variant="success">Resilience</Badge>
            <h3 className="text-base font-semibold">Self-Healing Workflows</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Every workflow step checkpoints state in PostgreSQL. If a primary analytics endpoint fails,
              the deterministic engine automatically routes to an authorized fallback or pauses for
              user clarification without creating duplicate side effects.
            </p>
          </Card>

          <Card className="p-5 space-y-2.5">
            <Badge variant="default">Enterprise Use Cases</Badge>
            <h3 className="text-base font-semibold">Cross-Functional Operations</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Built for Finance teams investigating payment declines, Supply Chain managers preventing
              7-day stockouts, Merchandising analysts tracking MoM SKU variance, and Support leads
              triaging critical SLA tickets.
            </p>
          </Card>
        </div>
      </section>

      {/* Architecture Overview */}
      <section id="architecture" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Deterministic Execution Architecture
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              End-to-end verifiable pipeline from natural language to audited state change.
            </p>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link href="/workflow-studio">
              <GitBranch className="h-3.5 w-3.5" />
              Inspect Workflow Studio
            </Link>
          </Button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          {ARCHITECTURE_STEPS.map((step, index) => (
            <div key={step} className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-1.5 text-xs font-medium">
                <Cpu className="h-3 w-3 text-[var(--accent-primary)]" />
                <span>{step}</span>
              </div>
              {index < ARCHITECTURE_STEPS.length - 1 && (
                <ArrowRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-[var(--text-secondary)] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span className="font-medium text-[var(--text-primary)]">IntentFlow OS</span>
            <span>· SNH-WD-05 · Stop navigating. Start accomplishing.</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="hover:text-[var(--text-primary)]">
              Dashboard
            </Link>
            <Link href="/intent" className="hover:text-[var(--text-primary)]">
              Command Center
            </Link>
            <Link href="/security" className="hover:text-[var(--text-primary)]">
              Security
            </Link>
            <Link href="/help" className="hover:text-[var(--text-primary)]">
              Docs
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

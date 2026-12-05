"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  HelpCircle,
  History,
  Play,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Workflow,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { VoiceInputControl } from "@/components/shared/voice-input-control";
import { StatusBadge } from "@/components/shared/status-badge";
import { getAuthorizedNavRoutes } from "@/lib/navigation";
import { SUGGESTED_INTENT_COMMANDS } from "@/lib/fixtures/enterprise-data";
import { useAppStore } from "@/store/use-app-store";
import type {
  IntentInterpretationResult,
  PersistedIntentRecord,
} from "@/lib/intent/intent-engine";

type PaletteMode = "navigate" | "objective";

interface RecentWorkflowSummary {
  id: string;
  code: string;
  title: string;
  status: string;
}

const CONTEXT_FOLLOW_UP_SUGGESTIONS = [
  "Now show only failed payments above ₹5,000.",
  "Compare these selected products.",
  "Generate a report from these results.",
  "Compare this with last month.",
];

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const session = useAppStore((s) => s.session);
  const selectedInventoryIds = useAppStore((s) => s.selectedInventoryIds);
  const activeFilters = useAppStore((s) => s.activeFilters);
  const lastIntentId = useAppStore((s) => s.lastIntentId);
  const setLastIntentId = useAppStore((s) => s.setLastIntentId);
  const activeWorkflowId = useAppStore((s) => s.activeWorkflowId);
  const setActiveWorkflowId = useAppStore((s) => s.setActiveWorkflowId);
  const setActiveIntentPrompt = useAppStore((s) => s.setActiveIntentPrompt);
  const preferredLanguage = useAppStore((s) => s.preferredLanguage);
  const setPreferredLanguage = useAppStore((s) => s.setPreferredLanguage);

  const [mode, setMode] = useState<PaletteMode>("navigate");
  const [query, setQuery] = useState("");
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  // Recent authorized history & workflows (persisted DB data)
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [recentIntents, setRecentIntents] = useState<PersistedIntentRecord[]>([]);
  const [recentWorkflows, setRecentWorkflows] = useState<RecentWorkflowSummary[]>([]);

  // Inline reviewed AI objective state (never auto-executes privileged mutations)
  const [interpreting, setInterpreting] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [interpreted, setInterpreted] = useState<IntentInterpretationResult | null>(
    null
  );
  const [clarificationReply, setClarificationReply] = useState("");

  // Toggle palette on Ctrl+K / Cmd+K across all authenticated pages
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  // Fetch recent authorized intents and workflows whenever palette opens
  const loadAuthorizedHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const [intRes, wfRes] = await Promise.all([
        fetch("/api/intents?limit=6", { cache: "no-store" }),
        fetch("/api/workflows?limit=5", { cache: "no-store" }),
      ]);
      if (intRes.ok) {
        const iJson = await intRes.json().catch(() => ({}));
        setRecentIntents(iJson.intents ?? []);
      }
      if (wfRes.ok) {
        const wJson = await wfRes.json().catch(() => ({}));
        setRecentWorkflows(wJson.workflows ?? []);
      }
      if (!intRes.ok && !wfRes.ok) {
        setHistoryError("Unable to load persisted intent and workflow history.");
      }
    } catch {
      setHistoryError("Network error while loading recent intents.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setHighlightedIdx(0);
      void loadAuthorizedHistory();
      inputRef.current?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [open, loadAuthorizedHistory]);

  const authorizedRoutes = useMemo(
    () => getAuthorizedNavRoutes(session?.permissions),
    [session?.permissions]
  );

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return authorizedRoutes.slice(0, 8);
    return authorizedRoutes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.group.toLowerCase().includes(q) ||
        r.href.toLowerCase().includes(q)
    );
  }, [authorizedRoutes, query]);

  const navigateToRoute = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };

  const openInCommandCenter = (objectiveText: string) => {
    setActiveIntentPrompt(objectiveText);
    setOpen(false);
    router.push("/intent");
  };

  // Run structured interpretation via existing intent engine (zero duplicate AI logic)
  const interpretObjectiveInPalette = async (
    objectiveText: string,
    clarification?: string
  ) => {
    if (!objectiveText.trim()) return;
    setMode("objective");
    setInterpreting(true);
    setAiError(null);
    try {
      const res = await fetch("/api/intents/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objective: objectiveText.trim(),
          clarificationResponse: clarification?.trim() || undefined,
          language: preferredLanguage,
          clientContext: {
            currentRoute: pathname || "/dashboard",
            selectedRecordIds: selectedInventoryIds,
            activeFilters,
            previousIntentId: lastIntentId,
            previousWorkflowId: activeWorkflowId,
          },
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(payload.error || `Intent interpretation failed (${res.status})`);
        return;
      }
      const resIntent = payload as IntentInterpretationResult;
      setInterpreted(resIntent);
      setLastIntentId(resIntent.intentRecord.id);
      if (resIntent.structuredIntent.filters) {
        const cleanFilters: Record<string, string | number | boolean | null> = {};
        for (const [k, v] of Object.entries(resIntent.structuredIntent.filters)) {
          if (v !== undefined) cleanFilters[k] = v;
        }
        useAppStore.getState().setActiveFilters(cleanFilters);
      }
      setClarificationReply("");
      loadAuthorizedHistory();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Network error during interpretation.");
    } finally {
      setInterpreting(false);
    }
  };

  // Plan only -> opens Workflow Studio for explicit review & execution (never auto-executes privileged ops)
  const handlePlanForReview = async () => {
    if (!interpreted) return;
    setPlanning(true);
    setAiError(null);
    try {
      const res = await fetch("/api/workflows/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intentId: interpreted.intentRecord.id,
          objective: interpreted.structuredIntent.originalObjective,
          structuredIntent: interpreted.structuredIntent,
          clientContext: {
            currentRoute: pathname || "/dashboard",
            selectedRecordIds: interpreted.context.selectedRecordIds,
            activeFilters: interpreted.context.activeFilters,
            previousIntentId: interpreted.intentRecord.id,
            previousWorkflowId: activeWorkflowId,
          },
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(payload.error || "Unable to plan workflow.");
        return;
      }
      setActiveWorkflowId(payload.workflow.id);
      setOpen(false);
      router.push(`/workflow-studio?workflowId=${encodeURIComponent(payload.workflow.id)}`);
    } finally {
      setPlanning(false);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (mode === "navigate") {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIdx((prev) =>
          filteredRoutes.length > 0 ? (prev + 1) % filteredRoutes.length : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIdx((prev) =>
          filteredRoutes.length > 0
            ? (prev - 1 + filteredRoutes.length) % filteredRoutes.length
            : 0
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        const target = filteredRoutes[highlightedIdx];
        if (target && query.trim().length <= 18) {
          navigateToRoute(target.href);
        } else if (query.trim().length > 2) {
          interpretObjectiveInPalette(query.trim());
        }
      }
    } else if (e.key === "Enter" && query.trim().length > 2) {
      e.preventDefault();
      interpretObjectiveInPalette(query.trim());
    }
  };

  const hasFilters = Object.values(activeFilters).some(
    (v) => v !== null && v !== undefined && v !== ""
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="p-0 max-w-2xl overflow-hidden">
        <DialogTitle className="sr-only">
          Global AI Command Palette and Authorized Navigation
        </DialogTitle>

        {/* Mode Switcher Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3.5 py-2">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Palette Modes">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "navigate"}
              onClick={() => {
                setMode("navigate");
                setTimeout(() => inputRef.current?.focus(), 20);
              }}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                mode === "navigate"
                  ? "bg-[var(--accent-primary)] text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              Quick Navigation (No AI)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "objective"}
              onClick={() => {
                setMode("objective");
                setTimeout(() => inputRef.current?.focus(), 20);
              }}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                mode === "objective"
                  ? "bg-[var(--accent-primary)] text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Objective (EN / HI / MR)
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[var(--text-secondary)] font-mono">
              {session?.roleLabel ?? "Session"} · Ctrl+K
            </span>
            <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-secondary)]">
              ESC
            </kbd>
          </div>
        </div>

        {/* Search / Objective Input Bar */}
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
          {mode === "navigate" ? (
            <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
          ) : (
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlightedIdx(0);
            }}
            onKeyDown={handleInputKeyDown}
            aria-label={
              mode === "navigate"
                ? "Search authorized application pages"
                : "Enter business objective in English, Hindi, Marathi, or Hinglish"
            }
            placeholder={
              mode === "navigate"
                ? "Filter authorized routes (e.g. Payments, Approvals, Performance)..."
                : "Type or speak objective (e.g. Now show only failed payments above ₹5,000)..."
            }
            autoFocus
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          {mode === "objective" && (
            <Button
              type="button"
              size="sm"
              disabled={interpreting || query.trim().length < 2}
              onClick={() => interpretObjectiveInPalette(query)}
              className="h-7 shrink-0 text-xs"
            >
              <Play className="h-3 w-3" />
              {interpreting ? "Parsing..." : "Review Intent"}
            </Button>
          )}
        </div>

        {/* Live Context Capture Pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/60 px-3.5 py-1.5 text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Context:
          </span>
          <Badge variant="secondary" className="font-mono text-[10px]">
            Route: {pathname || "/"}
          </Badge>
          {selectedInventoryIds.length > 0 && (
            <Badge variant="violet" className="font-mono text-[10px]">
              Selected IDs: {selectedInventoryIds.length}
            </Badge>
          )}
          {hasFilters && (
            <Badge variant="default" className="font-mono text-[10px]">
              Filters Active
            </Badge>
          )}
          {activeWorkflowId && (
            <Badge variant="secondary" className="font-mono text-[10px]">
              Workflow Linked
            </Badge>
          )}
          {lastIntentId && (
            <Badge variant="secondary" className="font-mono text-[10px]">
              Prev Intent Ready
            </Badge>
          )}
        </div>

        {/* Body */}
        <div className="max-h-[450px] overflow-y-auto p-3 space-y-3">
          {mode === "objective" && (
            <VoiceInputControl
              transcript={query}
              onTranscriptChange={setQuery}
              language={preferredLanguage}
              onLanguageChange={setPreferredLanguage}
              disabled={interpreting || planning}
              compact
            />
          )}

          {aiError && (
            <div className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{aiError}</span>
            </div>
          )}

          {/* Reviewed Inline Intent Result */}
          {mode === "objective" && interpreted && (
            <div className="rounded-md border border-indigo-500/35 bg-indigo-500/5 p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span className="font-semibold text-[var(--text-primary)]">
                    {interpreted.structuredIntent.businessDomain} ·{" "}
                    {interpreted.structuredIntent.intentCategory}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="violet" className="text-[10px] font-mono">
                    {(interpreted.structuredIntent.detectedLanguage ?? "en").toUpperCase()}
                  </Badge>
                  <StatusBadge status={interpreted.intentRecord.status} />
                </div>
              </div>

              {interpreted.structuredIntent.normalizedEnglishObjective && (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Normalized:{" "}
                  <span className="text-[var(--text-primary)]">
                    {interpreted.structuredIntent.normalizedEnglishObjective}
                  </span>
                </p>
              )}

              {interpreted.structuredIntent.needsClarification &&
                interpreted.structuredIntent.clarificationQuestion && (
                  <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-2">
                    <div className="flex items-center gap-1.5 font-medium text-amber-300">
                      <HelpCircle className="h-3.5 w-3.5" />
                      {interpreted.structuredIntent.clarificationQuestion}
                    </div>
                    <div className="flex gap-2">
                      <Input
                        value={clarificationReply}
                        onChange={(e) => setClarificationReply(e.target.value)}
                        placeholder="Provide missing detail..."
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={interpreting || !clarificationReply.trim()}
                        onClick={() =>
                          interpretObjectiveInPalette(
                            interpreted.structuredIntent.originalObjective,
                            clarificationReply
                          )
                        }
                        className="h-8 shrink-0"
                      >
                        <Send className="h-3 w-3" />
                        Reply
                      </Button>
                    </div>
                  </div>
                )}

              {interpreted.structuredIntent.intentCategory === "UNSUPPORTED" && (
                <div className="flex items-start gap-2 rounded border border-red-500/40 bg-red-500/10 p-2 text-red-200">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
                  <span>
                    {interpreted.structuredIntent.unsupportedReason ||
                      "Blocked by server security policy."}
                  </span>
                </div>
              )}

              {interpreted.structuredIntent.requiredCapabilities.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {interpreted.structuredIntent.requiredCapabilities.map((cap) => (
                    <Badge key={cap} variant="secondary" className="font-mono text-[10px]">
                      {cap}
                    </Badge>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    openInCommandCenter(interpreted.structuredIntent.originalObjective)
                  }
                  className="h-7 text-xs"
                >
                  Open in Command Center
                </Button>
                {interpreted.structuredIntent.isFullyActionable && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={planning}
                    onClick={handlePlanForReview}
                    className="h-7 text-xs"
                  >
                    <Workflow className="h-3 w-3" />
                    {planning ? "Planning DAG..." : "Plan & Review in Studio"}
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Mode 1: Authorized Deterministic Route Navigation (Zero AI) */}
          {mode === "navigate" && (
            <div>
              <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Authorized Navigation ({filteredRoutes.length})
              </div>
              {filteredRoutes.length === 0 ? (
                <div className="rounded border border-dashed border-[var(--border-subtle)] p-3 text-center text-xs text-[var(--text-secondary)]">
                  No matching authorized routes. Switch to{" "}
                  <button
                    type="button"
                    onClick={() => setMode("objective")}
                    className="text-indigo-400 hover:underline cursor-pointer"
                  >
                    AI Objective
                  </button>{" "}
                  to interpret &ldquo;{query.trim()}&rdquo;.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredRoutes.map((route, idx) => {
                    const Icon = route.icon;
                    const active = idx === highlightedIdx;
                    return (
                      <button
                        key={route.href}
                        type="button"
                        onClick={() => navigateToRoute(route.href)}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs cursor-pointer ${
                          active
                            ? "bg-indigo-500/15 text-[var(--text-primary)]"
                            : "hover:bg-[var(--bg-surface)]"
                        }`}
                      >
                        <span className="flex items-center gap-2 text-[var(--text-primary)]">
                          <Icon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          {route.title}
                        </span>
                        <span className="text-[10px] text-[var(--text-secondary)]">
                          {route.group}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Contextual Suggestions & Core Operational Prompts */}
          <div>
            <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {mode === "objective"
                ? "Contextual Follow-Ups & Suggested Objectives"
                : "Suggested Intents"}
            </div>
            <div className="grid gap-1 sm:grid-cols-2">
              {(mode === "objective"
                ? [
                    ...CONTEXT_FOLLOW_UP_SUGGESTIONS.map((prompt, i) => ({
                      id: `ctx_${i}`,
                      prompt,
                      tag: "Context",
                    })),
                    ...SUGGESTED_INTENT_COMMANDS.slice(0, 2),
                  ]
                : SUGGESTED_INTENT_COMMANDS.slice(0, 4)
              ).map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => {
                    setQuery(cmd.prompt);
                    setMode("objective");
                    setTimeout(() => inputRef.current?.focus(), 20);
                  }}
                  className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-2 text-left text-[11px] hover:border-[var(--accent-primary)] cursor-pointer"
                >
                  <span className="truncate text-[var(--text-primary)]">{cmd.prompt}</span>
                  <span className="shrink-0 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                    {cmd.tag}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Persisted Recent Intents & Workflows (Tenant-Scoped) */}
          <div className="grid gap-3 sm:grid-cols-2 border-t border-[var(--border-subtle)] pt-3">
            <div>
              <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <History className="h-3 w-3" />
                Recent Authorized Intents
              </div>
              {historyLoading ? (
                <div className="p-2 text-[11px] text-[var(--text-secondary)]">
                  Loading intent history...
                </div>
              ) : historyError ? (
                <div className="p-2 text-[11px] text-amber-300">{historyError}</div>
              ) : recentIntents.length === 0 ? (
                <div className="p-2 text-[11px] text-[var(--text-secondary)]">
                  No recent intents in this tenant.
                </div>
              ) : (
                <div className="space-y-1">
                  {recentIntents.slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] px-2 py-1.5 text-[11px]"
                    >
                      <span className="truncate text-[var(--text-primary)]">
                        {item.rawPrompt}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuery(item.rawPrompt);
                          interpretObjectiveInPalette(item.rawPrompt);
                        }}
                        title="Reuse as new reviewed objective"
                        className="flex items-center gap-1 shrink-0 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-indigo-500/20 cursor-pointer"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        Reuse
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <Clock className="h-3 w-3" />
                Open Existing Workflows
              </div>
              {historyLoading ? (
                <div className="p-2 text-[11px] text-[var(--text-secondary)]">
                  Loading workflows...
                </div>
              ) : recentWorkflows.length === 0 ? (
                <div className="p-2 text-[11px] text-[var(--text-secondary)]">
                  No workflows recorded yet.
                </div>
              ) : (
                <div className="space-y-1">
                  {recentWorkflows.slice(0, 4).map((wf) => (
                    <div
                      key={wf.id}
                      className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] px-2 py-1.5 text-[11px] hover:border-[var(--accent-primary)]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          navigateToRoute(`/workflow-studio?workflowId=${encodeURIComponent(wf.id)}`)
                        }
                        className="min-w-0 flex-1 truncate text-left cursor-pointer"
                      >
                        <span className="font-mono text-indigo-400 mr-1.5">{wf.code}</span>
                        <span className="text-[var(--text-primary)]">{wf.title}</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            navigateToRoute(
                              `/workflow-studio?workflowId=${encodeURIComponent(wf.id)}&tab=replay`
                            )
                          }
                          className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-violet-300 hover:bg-violet-500/20 cursor-pointer"
                        >
                          Replay
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            navigateToRoute(
                              `/workflow-studio?workflowId=${encodeURIComponent(wf.id)}&tab=explainability`
                            )
                          }
                          className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-indigo-500/20 cursor-pointer"
                        >
                          Explain
                        </button>
                        <ArrowRight className="h-3 w-3 text-[var(--text-secondary)]" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

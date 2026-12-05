"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  HelpCircle,
  History,
  Layers,
  Lock,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Workflow,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { VoiceInputControl } from "@/components/shared/voice-input-control";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useApiQuery } from "@/hooks/use-api-query";
import { formatDateTime } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import type {
  IntentInterpretationResult,
  PersistedIntentRecord,
} from "@/lib/intent/intent-engine";

const SUGGESTED_OBJECTIVES = [
  {
    label: "Failed Payments + Report + Notify Finance",
    prompt:
      "Analyze failed payments from the last seven days, identify their common causes, generate a report and notify the finance department.",
  },
  {
    label: "Stockout -> Suppliers -> Draft PO -> Approval",
    prompt:
      "Identify products likely to run out of stock in the next seven days, compare suitable suppliers, create a draft purchase order and request manager approval.",
  },
  {
    label: "Stockout Forecast",
    prompt: "Identify products likely to run out of stock within seven days.",
  },
  {
    label: "Revenue Comparison",
    prompt: "Compare this month's revenue with last month and identify worst performing products.",
  },
  {
    label: "Support SLA Report",
    prompt: "Generate a report of unresolved high-priority support tickets.",
  },
  {
    label: "Compare Selected SKUs",
    prompt: "Compare these selected products.",
  },
  {
    label: "Ambiguous Prompt",
    prompt: "Fix the issues and prepare something for the team.",
  },
  {
    label: "Hindi (Failed Payments)",
    prompt: "पिछले सात दिनों के असफल भुगतानों का विश्लेषण करो और एक रिपोर्ट बनाओ।",
  },
  {
    label: "Marathi (Failed Payments)",
    prompt: "मागील सात दिवसांतील अयशस्वी पेमेंटचे विश्लेषण करा आणि अहवाल तयार करा.",
  },
  {
    label: "Hinglish (Failed Payments)",
    prompt: "Last seven days ke failed payments analyze karo aur report generate karo.",
  },
];

export default function IntentCommandCenterPage() {
  const router = useRouter();
  const prompt = useAppStore((s) => s.activeIntentPrompt);
  const setPrompt = useAppStore((s) => s.setActiveIntentPrompt);
  const selectedInventoryIds = useAppStore((s) => s.selectedInventoryIds);
  const activeFilters = useAppStore((s) => s.activeFilters);
  const lastIntentId = useAppStore((s) => s.lastIntentId);
  const setLastIntentId = useAppStore((s) => s.setLastIntentId);
  const setActiveWorkflowId = useAppStore((s) => s.setActiveWorkflowId);
  const preferredLanguage = useAppStore((s) => s.preferredLanguage);
  const setPreferredLanguage = useAppStore((s) => s.setPreferredLanguage);
  const session = useAppStore((s) => s.session);

  const [interpreting, setInterpreting] = useState(false);
  const [planningWorkflow, setPlanningWorkflow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IntentInterpretationResult | null>(null);
  const [clarificationReply, setClarificationReply] = useState("");

  const {
    data: historyData,
    loading: historyLoading,
    refetch: refetchHistory,
  } = useApiQuery<{ intents: PersistedIntentRecord[]; dataSource: string }>(
    "/api/intents?limit=15"
  );

  const { data: actionsMeta } = useApiQuery<{
    total: number;
    executableCount: number;
  }>("/api/actions");

  const runInterpretation = async (
    objectiveText: string,
    clarificationText?: string
  ) => {
    setInterpreting(true);
    setError(null);

    try {
      const res = await fetch("/api/intents/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objective: objectiveText,
          clarificationResponse: clarificationText,
          language: preferredLanguage,
          clientContext: {
            currentRoute: "/intent",
            selectedRecordIds: selectedInventoryIds,
            activeFilters,
            previousIntentId: lastIntentId,
          },
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || `Intent API failed (${res.status})`);
        return;
      }

      const interpreted = payload as IntentInterpretationResult;
      setResult(interpreted);
      setLastIntentId(interpreted.intentRecord.id);
      if (interpreted.structuredIntent.filters) {
        const cleanFilters: Record<string, string | number | boolean | null> = {};
        for (const [k, v] of Object.entries(interpreted.structuredIntent.filters)) {
          if (v !== undefined) cleanFilters[k] = v;
        }
        useAppStore.getState().setActiveFilters(cleanFilters);
      }
      if (interpreted.structuredIntent.selectedRecordIds?.length > 0) {
        useAppStore
          .getState()
          .setSelectedInventoryIds(interpreted.structuredIntent.selectedRecordIds);
      }
      setClarificationReply("");
      refetchHistory();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error during intent analysis"
      );
    } finally {
      setInterpreting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    await runInterpretation(prompt.trim());
  };

  const handleClarificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clarificationReply.trim() || !result) return;
    await runInterpretation(
      result.structuredIntent.originalObjective,
      clarificationReply.trim()
    );
  };

  const handlePlanInDagStudio = async () => {
    if (!result) return;
    setPlanningWorkflow(true);
    setError(null);
    try {
      const res = await fetch("/api/workflows/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intentId: result.intentRecord.id,
          clientContext: {
            currentRoute: "/intent",
            selectedRecordIds: selectedInventoryIds,
            activeFilters,
          },
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || "Unable to plan workflow from this intent.");
        return;
      }
      setActiveWorkflowId(payload.workflow.id);
      router.push(
        `/workflow-studio?workflowId=${encodeURIComponent(payload.workflow.id)}`
      );
    } finally {
      setPlanningWorkflow(false);
    }
  };

  const historyIntents = historyData?.intents ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Intent Command Center"
        description="Gemini-backed natural-language intent interpretation, context extraction, and Typed Universal Action Registry discovery."
        phaseBadge={
          actionsMeta
            ? `${actionsMeta.executableCount}/${actionsMeta.total} Executable Actions`
            : "Gemini + Action Registry"
        }
        actions={
          <Button size="sm" variant="outline" asChild>
            <Link href="/integrations">
              <Layers className="h-3.5 w-3.5" />
              Action Registry
            </Link>
          </Button>
        }
      />

      {/* Objective Input & Context Bar */}
      <Card className="border-indigo-500/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
            Natural-Language Objective Composer
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
            <span>
              Role:{" "}
              <strong className="text-[var(--text-primary)]">
                {session?.roleLabel ?? "—"}
              </strong>
            </span>
            <span>
              Tenant:{" "}
              <strong className="text-[var(--text-primary)]">
                {session?.organizationName ?? "—"}
              </strong>
            </span>
            <span>
              Selected SKUs:{" "}
              <code className="text-[var(--text-primary)]">
                {selectedInventoryIds.length > 0
                  ? selectedInventoryIds.join(", ")
                  : "none"}
              </code>
            </span>
            {Object.keys(activeFilters).length > 0 && (
              <span>
                Active Filters:{" "}
                <code className="text-[var(--text-primary)]">
                  {JSON.stringify(activeFilters)}
                </code>
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <VoiceInputControl
              transcript={prompt}
              onTranscriptChange={setPrompt}
              language={preferredLanguage}
              onLanguageChange={setPreferredLanguage}
              disabled={interpreting}
            />
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={interpreting}
              aria-label="Natural language objective input"
              placeholder="Express an enterprise objective in English, Hindi, Marathi, or Hinglish..."
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_OBJECTIVES.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={interpreting}
                    onClick={() => setPrompt(item.prompt)}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <Button type="submit" size="sm" disabled={interpreting || !prompt.trim()}>
                <Play className="h-3.5 w-3.5" />
                {interpreting ? "Interpreting with Gemini..." : "Interpret Intent"}
              </Button>
            </div>
          </form>

          {error && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Intent Interpretation Error</div>
                <p className="mt-0.5 opacity-90">{error}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Live Backend Interpretation Result */}
      {result && (
        <div className="space-y-4">
          {/* Clarification Card */}
          {result.structuredIntent.needsClarification &&
            result.structuredIntent.clarificationQuestion && (
              <Card className="border-amber-500/40 bg-amber-500/5">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-amber-400">
                    <HelpCircle className="h-4 w-4" />
                    Clarification Required
                  </CardTitle>
                  <CardDescription>
                    {result.structuredIntent.clarificationQuestion}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={handleClarificationSubmit}
                    className="flex flex-col gap-2 sm:flex-row"
                  >
                    <Input
                      value={clarificationReply}
                      onChange={(e) => setClarificationReply(e.target.value)}
                      placeholder="Provide the missing details..."
                      disabled={interpreting}
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={interpreting || !clarificationReply.trim()}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Submit Clarification
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

          {/* Unsupported / Blocked Warning */}
          {result.structuredIntent.intentCategory === "UNSUPPORTED" && (
            <Card className="border-red-500/40 bg-red-500/5 p-4">
              <div className="flex items-start gap-2.5 text-xs text-red-200">
                <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Unsupported or Blocked Objective</div>
                  <p className="mt-0.5">
                    {result.structuredIntent.unsupportedReason ||
                      "Requested operation violates policy or has no executable capabilities."}
                  </p>
                </div>
              </div>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Structured Intent Breakdown */}
            <Card className="lg:col-span-6">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Structured Intent Output</CardTitle>
                  <CardDescription>
                    Model: {result.aiMetadata.model} · {result.aiMetadata.latencyMs}ms · ID:{" "}
                    <span className="font-mono">{result.intentRecord.id}</span>
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {(result.structuredIntent.detectedLanguage ?? "en").toUpperCase()}
                  </Badge>
                  <Badge variant="violet">
                    {Math.round(result.structuredIntent.confidence * 100)}% conf
                  </Badge>
                  <StatusBadge status={result.intentRecord.status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {result.structuredIntent.normalizedEnglishObjective && (
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 text-[11px]">
                    <span className="text-[var(--text-secondary)]">Normalized English: </span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {result.structuredIntent.normalizedEnglishObjective}
                    </span>
                    {result.structuredIntent.localizedSummary && (
                      <div className="mt-1 text-[var(--text-secondary)]">
                        Summary: {result.structuredIntent.localizedSummary}
                      </div>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
                    <div className="text-[10px] uppercase text-[var(--text-secondary)]">
                      Category
                    </div>
                    <div className="mt-0.5 font-medium">
                      {result.structuredIntent.intentCategory}
                    </div>
                  </div>
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
                    <div className="text-[10px] uppercase text-[var(--text-secondary)]">
                      Business Domain
                    </div>
                    <div className="mt-0.5 font-medium">
                      {result.structuredIntent.businessDomain}
                    </div>
                  </div>
                </div>

                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1">
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">
                    Requested Operations ({result.structuredIntent.requestedOperations.length})
                  </div>
                  <div className="space-y-1 pt-0.5">
                    {result.structuredIntent.requestedOperations.map((op, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-[var(--text-primary)]">
                          {i + 1}. {op.operation}
                          {op.targetAudience ? ` (${op.targetAudience})` : ""}
                        </span>
                        <Badge
                          variant={
                            op.supported && op.authorized ? "success" : "error"
                          }
                          className="text-[10px] shrink-0"
                        >
                          {op.mappedCapability ?? "Unmapped"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1.5">
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">
                    Extracted Filters, Date Range &amp; Entities
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] text-indigo-300">
                    {JSON.stringify(
                      {
                        dateRange: result.structuredIntent.dateRange,
                        filters: result.structuredIntent.filters,
                        entities: result.structuredIntent.entities,
                        selectedRecordIds: result.structuredIntent.selectedRecordIds,
                        isFullyActionable: result.structuredIntent.isFullyActionable,
                        missingInformation: result.structuredIntent.missingInformation,
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </CardContent>
            </Card>

            {/* Discovered Capabilities from Action Registry */}
            <Card className="lg:col-span-6">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Discovered Registry Capabilities</CardTitle>
                  <CardDescription>
                    Authorized typed actions ready for Phase 4 DAG planning
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  disabled={
                    planningWorkflow || !result.structuredIntent.isFullyActionable
                  }
                  onClick={handlePlanInDagStudio}
                >
                  <Workflow className="h-3.5 w-3.5" />
                  {planningWorkflow ? "Planning..." : "Plan & Open DAG Studio"}
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {result.discoveredActions.length === 0 ? (
                  <p className="rounded border border-dashed border-[var(--border-subtle)] p-4 text-center text-[var(--text-secondary)]">
                    No executable capabilities matched for this objective.
                  </p>
                ) : (
                  result.discoveredActions.map((act) => (
                    <div
                      key={act.actionId}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[var(--accent-primary)]">
                          {act.actionId}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={act.authorized ? "success" : "error"}>
                            {act.authorized ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                RBAC Allowed
                              </>
                            ) : (
                              <>
                                <Lock className="h-3 w-3" />
                                RBAC Denied
                              </>
                            )}
                          </Badge>
                          <Badge variant="secondary">{act.riskLevel}</Badge>
                        </div>
                      </div>
                      <p className="text-[var(--text-secondary)]">{act.description}</p>
                      <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                        <span>Effects: {act.expectedEffects}</span>
                        <span className="font-mono">~{act.estimatedCostMs}ms</span>
                      </div>
                    </div>
                  ))
                )}

                {result.blockedOrUnavailableCapabilities.length > 0 && (
                  <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 space-y-1">
                    <div className="font-semibold text-red-300">
                      Filtered Non-Executable Capabilities
                    </div>
                    {result.blockedOrUnavailableCapabilities.map((item) => (
                      <div key={item.capability} className="text-[11px] text-red-200">
                        <code className="font-mono">{item.capability}</code>: {item.reason}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Persisted Intent History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--accent-secondary)]" />
            Persisted Intent History ({historyIntents.length})
          </CardTitle>
          <CardDescription>
            Tenant-scoped natural-language objectives stored in PostgreSQL
          </CardDescription>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="text-xs text-[var(--text-secondary)]">
              Loading intent history...
            </div>
          ) : historyIntents.length === 0 ? (
            <div className="text-xs text-[var(--text-secondary)]">
              No interpreted intents recorded yet for this organization.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {historyIntents.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        {item.extractedDomain}
                      </Badge>
                      <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="font-medium text-[var(--text-primary)] truncate">
                      {item.rawPrompt}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={item.status} />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px]"
                      onClick={() => setPrompt(item.rawPrompt)}
                    >
                      Reuse
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

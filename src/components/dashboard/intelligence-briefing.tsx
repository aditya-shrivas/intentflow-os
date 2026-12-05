"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  Lock,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { useApiQuery } from "@/hooks/use-api-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CardSkeleton, EmptyState, ErrorState } from "@/components/shared/state-blocks";
import { useAppStore } from "@/store/use-app-store";
import type {
  ProactiveBriefingResult,
  ProactiveRecommendation,
} from "@/lib/services/recommendations.service";

const SEVERITY_VARIANT: Record<
  ProactiveRecommendation["severity"],
  "error" | "warning" | "violet" | "secondary"
> = {
  critical: "error",
  high: "warning",
  medium: "violet",
  info: "secondary",
};

export function IntelligenceBriefing() {
  const router = useRouter();
  const setActiveIntentPrompt = useAppStore((s) => s.setActiveIntentPrompt);
  const { data, loading, error, refetch } =
    useApiQuery<ProactiveBriefingResult>("/api/recommendations");

  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");

  const allRecommendations = data?.recommendations ?? [];
  const visibleRecommendations = allRecommendations.filter(
    (rec) =>
      !dismissedIds.includes(rec.id) &&
      (categoryFilter === "ALL" || rec.category === categoryFilter)
  );

  const handleReviewObjective = (rec: ProactiveRecommendation) => {
    setActiveIntentPrompt(rec.suggestedObjective);
    router.push("/intent");
  };

  return (
    <Card className="border-indigo-500/25">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
            Proactive Intelligence Briefing
            <Badge variant="secondary" className="text-[10px] font-mono">
              Deterministic · Zero AI Refresh
            </Badge>
          </CardTitle>
          <CardDescription>
            Role-scoped operational insights computed directly from PostgreSQL records. Reviewing an objective never mutates business state.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dismissedIds.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDismissedIds([])}
              className="text-xs"
            >
              Restore {dismissedIds.length} dismissed
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={refetch} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {["ALL", "Payments", "Inventory", "Revenue", "Support", "Governance"].map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                  categoryFilter === cat
                    ? "border-[var(--accent-primary)] bg-indigo-500/15 text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {cat}
              </button>
            )
          )}
        </div>

        {error && <ErrorState description={error} onRetry={refetch} />}

        {loading && !data ? (
          <div className="grid gap-3 md:grid-cols-2">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : visibleRecommendations.length === 0 ? (
          <EmptyState
            title="No active recommendations matching filter"
            description="No operational anomalies require review for this role and filter scope."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {visibleRecommendations.map((rec) => {
              const isExpanded = expandedEvidenceId === rec.id;
              return (
                <div
                  key={rec.id}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={SEVERITY_VARIANT[rec.severity]} className="text-[10px] uppercase">
                          {rec.severity}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {rec.category}
                        </Badge>
                        <span className="text-[10px] text-[var(--text-secondary)] font-mono">
                          {rec.dateRange.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDismissedIds((prev) => [...prev, rec.id])}
                        aria-label={`Dismiss ${rec.title}`}
                        className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {rec.title}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {rec.explanation}
                      </p>
                    </div>

                    {/* Key Factual Metrics Pills */}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {Object.entries(rec.supportingMetrics).map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-mono text-[var(--text-primary)]"
                        >
                          {k}: {String(v)}
                        </span>
                      ))}
                    </div>

                    {isExpanded && (
                      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2 text-[11px]">
                        <div>
                          <span className="font-semibold text-[var(--text-secondary)]">
                            Baseline:{" "}
                          </span>
                          <span className="text-[var(--text-primary)]">
                            {rec.baselineComparison}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-[var(--text-secondary)]">
                            Window ({rec.dateRange.timezone}):{" "}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--text-primary)]">
                            {rec.dateRange.fromIso.slice(0, 10)} → {rec.dateRange.toIso.slice(0, 10)}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-[var(--text-secondary)]">
                            Required Permissions:{" "}
                          </span>
                          <span className="font-mono text-[10px] text-indigo-300">
                            {rec.requiredPermissions.join(", ")}
                          </span>
                        </div>
                        {rec.affectedRecords.length > 0 && (
                          <div>
                            <div className="font-semibold text-[var(--text-secondary)] mb-1">
                              Affected Records:
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {rec.affectedRecords.map((ar) => (
                                <Badge key={ar.id} variant="secondary" className="font-mono text-[10px]">
                                  {ar.label}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setExpandedEvidenceId(isExpanded ? null : rec.id)
                        }
                        className="h-7 text-[11px]"
                      >
                        <Eye className="h-3 w-3" />
                        View Evidence
                        {isExpanded ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </Button>
                      <Button size="sm" variant="ghost" asChild className="h-7 text-[11px]">
                        <Link href={rec.relatedRoute}>
                          Open Records
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </Button>
                      {(rec.category === "Payments" || rec.category === "Inventory") && (
                        <Button size="sm" variant="ghost" asChild className="h-7 text-[11px]">
                          <Link
                            href={`/simulator?mode=${
                              rec.category === "Payments" ? "payments" : "procurement"
                            }`}
                          >
                            Preview Impact
                          </Link>
                        </Button>
                      )}
                    </div>

                    {rec.userAuthorized ? (
                      <Button
                        size="sm"
                        onClick={() => handleReviewObjective(rec)}
                        className="h-7 text-[11px]"
                      >
                        <Sparkles className="h-3 w-3" />
                        Review Objective
                      </Button>
                    ) : (
                      <Badge variant="secondary" className="gap-1 text-[10px] text-amber-300">
                        <Lock className="h-2.5 w-2.5" />
                        Read-only for your role
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(data?.insufficientDataNotices ?? []).length > 0 && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 space-y-1 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-amber-300">
              <Info className="h-3.5 w-3.5" />
              Insufficient Historical Data Notices (No Metrics Fabricated)
            </div>
            {(data?.insufficientDataNotices ?? []).map((note, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0 text-amber-400" />
                <span>{note}</span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

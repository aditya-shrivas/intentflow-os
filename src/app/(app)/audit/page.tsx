"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { MetricCard } from "@/components/shared/metric-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/state-blocks";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiQuery } from "@/hooks/use-api-query";
import { formatDateTime } from "@/lib/utils";
import type { EnrichedAuditEventDTO } from "@/lib/services/audit.service";

interface AuditApiResponse {
  events: EnrichedAuditEventDTO[];
  summary: {
    totalEvents: number;
    verifiedCount: number;
    blockedCount: number;
    failedCount: number;
    recoveredCount: number;
    approvalEventsCount: number;
  };
  dataSource: string;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function AuditCenterPage() {
  const [search, setSearch] = useState("");
  const [workflowFilter, setWorkflowFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [outcomeFilter, setOutcomeFilter] = useState("ALL");
  const [recoveryOnly, setRecoveryOnly] = useState(false);
  const [approvalOnly, setApprovalOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const apiUrl = useMemo(() => {
    const sp = new URLSearchParams();
    if (workflowFilter.trim()) sp.set("workflowId", workflowFilter.trim());
    if (roleFilter !== "ALL") sp.set("role", roleFilter);
    if (outcomeFilter !== "ALL") sp.set("outcome", outcomeFilter);
    if (recoveryOnly) sp.set("recoveryOnly", "true");
    if (approvalOnly) sp.set("approvalOnly", "true");
    if (search.trim()) sp.set("search", search.trim());
    return `/api/audit?${sp.toString()}`;
  }, [workflowFilter, roleFilter, outcomeFilter, recoveryOnly, approvalOnly, search]);

  const { data, loading, error, refetch } = useApiQuery<AuditApiResponse>(apiUrl);

  const events = data?.events ?? [];
  const summary = data?.summary ?? {
    totalEvents: 0,
    verifiedCount: 0,
    blockedCount: 0,
    failedCount: 0,
    recoveredCount: 0,
    approvalEventsCount: 0,
  };

  const handleExportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = "id,createdAt,actorName,actorRole,actionKey,workflowCode,targetResource,outcome,details";
    const rows = events.map((e) =>
      [
        esc(e.id),
        esc(e.createdAt),
        esc(e.actorName),
        esc(e.actorRole),
        esc(e.actionKey),
        esc(e.workflowCode ?? e.workflowId ?? ""),
        esc(e.targetResource),
        esc(e.outcome),
        esc(e.details),
      ].join(",")
    );
    downloadFile(
      `intentflow-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      `${header}\n${rows.join("\n")}\n`,
      "text/csv"
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Persistent Audit Center"
        description="Tenant-scoped append-only application audit ledger capturing intents, plans, RBAC checks, redacted parameters, recovery attempts, and verification evidence."
        phaseBadge={
          data?.dataSource === "database"
            ? "Phase 6 · PostgreSQL Audit Ledger"
            : "Phase 6 · Live Audit Store"
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv} disabled={events.length === 0}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadFile(
                  `intentflow-audit-${new Date().toISOString().slice(0, 10)}.json`,
                  JSON.stringify(events, null, 2),
                  "application/json"
                )
              }
              disabled={events.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </Button>
            <Button size="sm" variant="ghost" onClick={refetch}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      {/* Summary KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard
          label="Filtered Events"
          value={String(summary.totalEvents)}
          icon={Activity}
          subtext="Tenant-isolated audit trail"
        />
        <MetricCard
          label="Verified / Success"
          value={String(summary.verifiedCount)}
          icon={ShieldCheck}
          subtext="Passed postcondition checks"
        />
        <MetricCard
          label="Blocked / Denied"
          value={String(summary.blockedCount)}
          icon={ShieldAlert}
          subtext="RBAC or policy guardrails"
        />
        <MetricCard
          label="Self-Healed Recoveries"
          value={String(summary.recoveredCount)}
          icon={Sparkles}
          subtext="Retries, fallbacks & reconciliations"
        />
        <MetricCard
          label="Approval Events"
          value={String(summary.approvalEventsCount)}
          icon={Filter}
          subtext="HITL requests & decisions"
        />
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="pt-4 grid gap-3 md:grid-cols-6">
          <div className="md:col-span-2 relative">
            <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action, actor, resource, or details..."
              className="pl-8 h-8 text-xs"
            />
          </div>
          <Input
            value={workflowFilter}
            onChange={(e) => setWorkflowFilter(e.target.value)}
            placeholder="Workflow ID / Code (e.g. WF-2059)"
            className="h-8 text-xs"
          />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
          >
            <option value="ALL">All Roles</option>
            <option value="VIEWER">Viewer</option>
            <option value="ANALYST">Analyst</option>
            <option value="SUPPORT_EXECUTIVE">Support Executive</option>
            <option value="MANAGER">Manager</option>
            <option value="ADMINISTRATOR">Administrator</option>
          </select>
          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
            className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
          >
            <option value="ALL">All Outcomes</option>
            <option value="VERIFIED">Verified</option>
            <option value="RECOVERED">Recovered</option>
            <option value="PENDING">Pending</option>
            <option value="BLOCKED">Blocked</option>
            <option value="FAILED">Failed</option>
          </select>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={recoveryOnly ? "default" : "outline"}
              onClick={() => setRecoveryOnly((v) => !v)}
              className="h-8 text-[11px] flex-1"
            >
              Recovery
            </Button>
            <Button
              size="sm"
              variant={approvalOnly ? "default" : "outline"}
              onClick={() => setApprovalOnly((v) => !v)}
              className="h-8 text-[11px] flex-1"
            >
              Approvals
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorState description={error} onRetry={refetch} />}

      {loading && !data ? (
        <TableSkeleton rows={6} />
      ) : events.length === 0 ? (
        <EmptyState
          title="No matching audit records"
          description="Adjust workflow, actor, role, outcome, or recovery filters to inspect historical events."
        />
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Audit Timeline ({events.length})</CardTitle>
            <CardDescription className="text-xs">
              Click any row to inspect redacted parameters, metadata, recovery classification, and workflow trace links.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {events.map((ev) => {
              const isOpen = expandedId === ev.id;
              return (
                <div
                  key={ev.id}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)]"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : ev.id)}
                    className="w-full p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-left text-xs cursor-pointer hover:bg-indigo-500/5"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[var(--accent-primary)]">
                            {ev.actionKey}
                          </span>
                          {ev.workflowCode && (
                            <Badge variant="secondary" className="font-mono text-[10px]">
                              {ev.workflowCode}
                            </Badge>
                          )}
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            {ev.actorName} ({ev.actorRole})
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate max-w-2xl">
                          {ev.details}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 pl-6 sm:pl-0">
                      <StatusBadge status={ev.outcome} />
                      <span className="text-[11px] text-[var(--text-secondary)] font-mono">
                        {formatDateTime(ev.createdAt)}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-[var(--border-subtle)] p-3 space-y-2.5 text-xs bg-[var(--bg-surface)]/40">
                      <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
                        <div>
                          <span className="text-[var(--text-secondary)]">Target Resource: </span>
                          <span className="font-mono">{ev.targetResource}</span>
                        </div>
                        <div>
                          <span className="text-[var(--text-secondary)]">Audit ID: </span>
                          <span className="font-mono">{ev.id}</span>
                        </div>
                        {ev.workflowId && (
                          <div>
                            <Link
                              href={`/workflow-studio?workflowId=${encodeURIComponent(ev.workflowId)}`}
                              className="text-indigo-400 hover:underline font-medium"
                            >
                              Inspect Workflow DAG ({ev.workflowCode ?? ev.workflowId.slice(0, 10)}) -&gt;
                            </Link>
                          </div>
                        )}
                      </div>
                      {ev.metadataJson ? (
                        <div>
                          <div className="text-[10px] uppercase text-[var(--text-secondary)] mb-1">
                            Structured Metadata &amp; Redacted Evidence
                          </div>
                          <pre className="max-h-56 overflow-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 font-mono text-[11px] text-slate-300">
                            {JSON.stringify(ev.metadataJson, null, 2)}
                          </pre>
                        </div>
                      ) : (
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          No extended metadata payload recorded for this event.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

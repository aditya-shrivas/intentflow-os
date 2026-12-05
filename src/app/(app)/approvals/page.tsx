"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  GitBranch,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { TableSkeleton, ErrorState } from "@/components/shared/state-blocks";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAppStore } from "@/store/use-app-store";
import { formatDateTime } from "@/lib/utils";
import type { ApprovalRecordDTO } from "@/lib/services/approvals.service";

function formatInr(paise: number | null): string {
  if (paise === null || paise === undefined) return "—";
  return `₹${(paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function ApprovalsPage() {
  const session = useAppStore((s) => s.session);
  const [statusTab, setStatusTab] = useState<string>("PENDING");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const canDecide =
    session?.role === "MANAGER" || session?.role === "ADMINISTRATOR";

  const { data, loading, error, refetch } = useApiQuery<{
    approvals: ApprovalRecordDTO[];
    dataSource: string;
  }>(`/api/approvals?status=${encodeURIComponent(statusTab)}`);

  const filteredApprovals = useMemo(() => {
    const list = data?.approvals ?? [];
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter(
      (a) =>
        a.actionKey.toLowerCase().includes(q) ||
        a.resourceRef.toLowerCase().includes(q) ||
        a.whatIfSummary.toLowerCase().includes(q) ||
        a.requestedByName.toLowerCase().includes(q)
    );
  }, [data, search]);

  const activeItem =
    filteredApprovals.find((a) => a.id === selectedId) ??
    filteredApprovals[0] ??
    null;

  const handleDecision = async (
    id: string,
    decision: "APPROVE" | "REJECT" | "CANCEL",
    resumeWorkflow = false
  ) => {
    setBusyId(id);
    setActionError(null);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/approvals/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          decisionNotes: notesById[id]?.trim() || undefined,
          resumeWorkflow,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(payload.error || `Approval decision failed (${res.status})`);
        return;
      }
      setActionMsg(
        `Decision '${decision}' persisted${
          payload.resumedWorkflow
            ? ` · Workflow ${payload.resumedWorkflow.code} -> ${payload.resumedWorkflow.status}`
            : ""
        }.`
      );
      refetch();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Human-in-the-Loop Approval Center"
        description="Inspect risk tiers, deterministic What-If impact previews, parameter integrity hashes, and authorize sensitive state mutations."
        phaseBadge="Server-Enforced HITL Governance"
        actions={
          <Button size="sm" variant="outline" onClick={refetch}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Queue
          </Button>
        }
      />

      {/* Authorization Banner */}
      <Card>
        <CardContent className="pt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs value={statusTab} onValueChange={setStatusTab}>
            <TabsList>
              <TabsTrigger value="PENDING">Pending</TabsTrigger>
              <TabsTrigger value="APPROVED">Approved</TabsTrigger>
              <TabsTrigger value="REJECTED">Rejected</TabsTrigger>
              <TabsTrigger value="EXPIRED">Expired</TabsTrigger>
              <TabsTrigger value="ALL">All</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search action, PO, requester..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            {!canDecide && (
              <Badge variant="secondary" className="gap-1 text-amber-300">
                <Lock className="h-3 w-3" />
                Read-Only ({session?.roleLabel ?? "Viewer"})
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      {actionError && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {actionError}
        </div>
      )}
      {actionMsg && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          {actionMsg}
        </div>
      )}

      {loading && !data ? (
        <TableSkeleton rows={6} />
      ) : error ? (
        <ErrorState description={error} onRetry={refetch} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left Queue */}
          <div className="lg:col-span-6 space-y-3">
            {filteredApprovals.length === 0 ? (
              <Card>
                <CardContent className="pt-6 text-center text-xs text-[var(--text-secondary)]">
                  No {statusTab.toLowerCase()} approval requests found in organization.
                </CardContent>
              </Card>
            ) : (
              filteredApprovals.map((item) => (
                <Card
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`cursor-pointer transition-colors ${
                    activeItem?.id === item.id
                      ? "border-[var(--accent-primary)] bg-indigo-500/5"
                      : "hover:border-[var(--accent-primary)]/40"
                  }`}
                >
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-[var(--accent-primary)]">
                        {item.actionKey}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary">{item.riskTier}</Badge>
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                    <CardTitle className="text-sm">{item.resourceRef}</CardTitle>
                    <CardDescription className="text-xs">
                      {item.whatIfSummary}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-0 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span>
                      Requester:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {item.requestedByName}
                      </strong>
                    </span>
                    <span className="font-mono">
                      Cost: {formatInr(item.estimatedCostPaise)}
                    </span>
                  </CardContent>
                </Card>
              ))
            )}
          </div>

          {/* Right What-If Inspector & Decision Panel */}
          <div className="lg:col-span-6">
            {activeItem ? (
              <Card className="sticky top-6">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <ShieldAlert className="h-4 w-4 text-amber-400" />
                      What-If Impact Preview
                    </CardTitle>
                    <StatusBadge status={activeItem.status} />
                  </div>
                  <CardDescription className="text-xs">
                    {activeItem.resourceRef} · Created {formatDateTime(activeItem.createdAt)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                    <div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        Action Key &amp; Tier
                      </div>
                      <div className="font-mono font-semibold mt-0.5">
                        {activeItem.actionKey} ({activeItem.riskTier})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        Estimated Financial Value
                      </div>
                      <div className="font-mono font-semibold text-indigo-300 mt-0.5">
                        {formatInr(activeItem.estimatedCostPaise)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        Parameter Integrity Hash
                      </div>
                      <div className="font-mono text-[11px] mt-0.5">
                        {activeItem.parameterHash
                          ? activeItem.parameterHash.slice(0, 16)
                          : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        Expires At
                      </div>
                      <div className="mt-0.5 flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[var(--text-secondary)]" />
                        {activeItem.expiresAt
                          ? formatDateTime(activeItem.expiresAt)
                          : "No expiry"}
                      </div>
                    </div>
                  </div>

                  {activeItem.whatIfPreview && (
                    <div className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                        Deterministic State Diff Preview
                      </div>
                      <div className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 pb-1">
                        <span className="text-[var(--text-secondary)]">State Transition</span>
                        <span className="font-mono">
                          <span className="text-slate-400">
                            {activeItem.whatIfPreview.currentState}
                          </span>{" "}
                          -&gt;{" "}
                          <span className="text-emerald-300">
                            {activeItem.whatIfPreview.expectedStateAfterExecution}
                          </span>
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Expected Outcome: {activeItem.whatIfPreview.expectedOutcome}
                      </div>
                      {activeItem.whatIfPreview.risks.length > 0 && (
                        <ul className="list-disc pl-4 text-[11px] text-amber-300">
                          {activeItem.whatIfPreview.risks.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      )}
                      {activeItem.whatIfPreview.isSimulated && (
                        <p className="text-[11px] text-amber-300 pt-1">
                          Simulated enterprise transaction — no external live payment gateway charge executes.
                        </p>
                      )}
                    </div>
                  )}

                  {activeItem.workflowId && (
                    <div className="flex items-center justify-between rounded border border-[var(--border-subtle)] px-3 py-2">
                      <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                        <GitBranch className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                        Linked Workflow:{" "}
                        <code className="text-[var(--text-primary)]">
                          {activeItem.workflowId.slice(0, 12)}
                        </code>
                      </span>
                      <div className="flex gap-2">
                        <Link
                          href={`/workflow-studio?workflowId=${activeItem.workflowId}`}
                          className="text-indigo-400 hover:underline"
                        >
                          Open DAG
                        </Link>
                        <Link
                          href={`/workspace?workflowId=${activeItem.workflowId}`}
                          className="text-indigo-400 hover:underline"
                        >
                          Open Workspace
                        </Link>
                      </div>
                    </div>
                  )}

                  {activeItem.status === "PENDING" ? (
                    canDecide ? (
                      <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                        <Input
                          value={notesById[activeItem.id] ?? ""}
                          onChange={(e) =>
                            setNotesById((prev) => ({
                              ...prev,
                              [activeItem.id]: e.target.value,
                            }))
                          }
                          placeholder="Add approval or rejection rationale (logged to AuditLog)..."
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={busyId === activeItem.id}
                            onClick={() =>
                              handleDecision(
                                activeItem.id,
                                "APPROVE",
                                Boolean(activeItem.workflowId)
                              )
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {activeItem.workflowId
                              ? "Approve & Resume Workflow"
                              : "Approve"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === activeItem.id}
                            onClick={() =>
                              handleDecision(activeItem.id, "REJECT", false)
                            }
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200 flex items-center gap-2">
                        <Lock className="h-4 w-4 shrink-0" />
                        <span>
                          Your current role ({session?.roleLabel ?? "Viewer"}) cannot
                          approve/reject requests. Server RBAC enforces Manager or
                          Administrator authorization.
                        </span>
                      </div>
                    )
                  ) : (
                    <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 space-y-1">
                      <div>
                        Decided by:{" "}
                        <strong>{activeItem.decidedByName ?? "System"}</strong>
                        {activeItem.decidedAt
                          ? ` (${formatDateTime(activeItem.decidedAt)})`
                          : ""}
                      </div>
                      {activeItem.decisionNotes && (
                        <div className="text-[var(--text-secondary)]">
                          Notes: {activeItem.decisionNotes}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="pt-6 text-center text-xs text-[var(--text-secondary)]">
                  Select an approval request to inspect its What-If impact preview.
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

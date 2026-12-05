"use client";

import Link from "next/link";
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  GitBranch,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";
import type { WorkflowEvidenceBundle } from "@/lib/services/workflow-evidence.service";

export function WorkflowExplainabilityPanel({
  evidence,
}: {
  evidence: WorkflowEvidenceBundle;
}) {
  const exp = evidence.explainability;

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/5 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          <span>
            <strong>Evidence-Based AI Explainability Center:</strong> Grounded solely in persisted inputs, registry metadata, optimization transitions, approvals, and PostgreSQL verifications (no fictional chain-of-thought).
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" asChild className="h-7 text-[11px]">
            <Link href={exp.evidenceLinks.auditTrailHref}>
              Audit Trail <ExternalLink className="h-3 w-3" />
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild className="h-7 text-[11px]">
            <Link href={exp.evidenceLinks.approvalsHref}>
              Approvals <ExternalLink className="h-3 w-3" />
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild className="h-7 text-[11px]">
            <Link href={exp.evidenceLinks.reportsHref}>
              Reports <ExternalLink className="h-3 w-3" />
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild className="h-7 text-[11px]">
            <Link href={exp.evidenceLinks.workspaceHref}>
              Adaptive Workspace <ExternalLink className="h-3 w-3" />
            </Link>
          </Button>
        </div>
      </div>

      {/* 1. Intent Understanding & 3. Optimization */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              1. Intent Understanding (User vs. Model-Inferred)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {exp.intentUnderstanding.available &&
            exp.intentUnderstanding.userProvided ? (
              <>
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                    User-Provided Objective
                  </div>
                  <p className="font-medium">
                    {exp.intentUnderstanding.userProvided.originalObjective}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {exp.intentUnderstanding.userProvided.detectedLanguage && (
                      <Badge variant="violet" className="text-[10px] font-mono">
                        Lang: {exp.intentUnderstanding.userProvided.detectedLanguage}
                      </Badge>
                    )}
                    <Badge variant="secondary" className="text-[10px] font-mono">
                      Selected IDs: {exp.intentUnderstanding.userProvided.selectedRecordIds.length}
                    </Badge>
                  </div>
                </div>
                {exp.intentUnderstanding.modelInferred && (
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      Structured Model Proposal (Validated by Zod)
                    </div>
                    <div>
                      Domain:{" "}
                      <strong>{exp.intentUnderstanding.modelInferred.businessDomain}</strong> · Category:{" "}
                      <strong>{exp.intentUnderstanding.modelInferred.intentCategory}</strong>
                    </div>
                    {exp.intentUnderstanding.modelInferred.normalizedEnglishObjective && (
                      <div className="text-[var(--text-secondary)]">
                        Normalized: {exp.intentUnderstanding.modelInferred.normalizedEnglishObjective}
                      </div>
                    )}
                    {exp.intentUnderstanding.modelInferred.modelReportedConfidenceNote && (
                      <div className="text-[11px] text-amber-300">
                        {exp.intentUnderstanding.modelInferred.modelReportedConfidenceNote}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-[var(--text-secondary)]">
                No linked Intent record was recorded for this standalone planned workflow.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Cpu className="h-4 w-4 text-emerald-400" />
              3. Bounded Optimization Evidence
            </CardTitle>
            <CardDescription className="text-xs">
              {exp.optimization.boundedOptimalityNote}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
                <div className="text-[10px] text-[var(--text-secondary)]">Estimated Optimizer Cost</div>
                <div className="font-mono font-semibold">
                  {exp.optimization.originalCost} → {exp.optimization.optimizedCost} (-{exp.optimization.costSavingsPct}%)
                </div>
              </div>
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
                <div className="text-[10px] text-[var(--text-secondary)]">Measured Runtime (Separate)</div>
                <div className="font-mono font-semibold">
                  {exp.optimization.measuredExecutionMs} ms
                </div>
              </div>
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Algorithm: <code className="text-indigo-300">{exp.optimization.algorithm}</code> · Steps:{" "}
              {exp.optimization.originalStepsCount} → {exp.optimization.optimizedStepsCount} · Parallel Groups:{" "}
              {exp.optimization.parallelGroups.map((g) => `[${g.join(", ")}]`).join(" → ")}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 2. Workflow Planning & 4. Deterministic Business Decisions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-indigo-400" />
              2. Workflow Planning &amp; Action Mapping
            </CardTitle>
            <CardDescription className="text-xs">
              {exp.workflowPlanning.validationSummary}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {exp.workflowPlanning.steps.map((s) => (
              <div
                key={s.stepKey}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-indigo-300">
                    {s.stepKey} → {s.actionKey}
                  </span>
                  <Badge variant={s.isMandatory ? "default" : "secondary"} className="text-[10px]">
                    {s.isMandatory ? "Mandatory" : "Optional"}
                  </Badge>
                </div>
                <div className="text-[var(--text-secondary)]">{s.registryDescription}</div>
                {s.dependsOn.length > 0 && (
                  <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                    Depends on: {s.dependsOn.join(", ")}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">4. Recorded Deterministic Business Decisions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {exp.businessDecisions.length === 0 ? (
              <p className="text-[var(--text-secondary)]">
                No executed business decision outputs recorded yet (plan-only or blocked early).
              </p>
            ) : (
              exp.businessDecisions.map((bd, idx) => (
                <div
                  key={idx}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-1"
                >
                  <div className="font-semibold">{bd.topic}</div>
                  <div className="text-[var(--text-secondary)]">{bd.summary}</div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* 5. Security, 6. Recovery, 7. Independent Verification */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-400" />
              5. Security &amp; Governance
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div>
              Actor Role: <Badge variant="violet">{exp.securityAndGovernance.actorRole}</Badge>
            </div>
            <div className="space-y-1">
              {exp.securityAndGovernance.stepAuthorizations.map((sa) => (
                <div key={sa.stepKey} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono truncate">{sa.actionKey}</span>
                  <Badge variant={sa.authorizedForActor ? "success" : "error"} className="text-[10px]">
                    {sa.authorizedForActor ? "Authorized" : "Denied"}
                  </Badge>
                </div>
              ))}
            </div>
            {exp.securityAndGovernance.approvals.map((ap) => (
              <div key={ap.id} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 text-[11px]">
                <div className="font-mono">
                  {ap.actionKey}: <strong>{ap.status}</strong>
                </div>
                {ap.parameterHash && (
                  <div className="text-[10px] text-[var(--text-secondary)] font-mono">
                    Hash: {ap.parameterHash.slice(0, 14)}...
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-amber-400" />
              6. Recovery Evidence
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {exp.recovery.simulationNotice && (
              <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                {exp.recovery.simulationNotice}
              </div>
            )}
            {exp.recovery.events.length === 0 ? (
              <p className="text-[var(--text-secondary)]">
                No fault recovery or retry events were needed ({exp.recovery.finalOutcome}).
              </p>
            ) : (
              exp.recovery.events.map((rec) => (
                <div key={rec.id} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 space-y-1">
                  <div className="font-mono text-amber-300">
                    {rec.classification} · {rec.strategy}
                  </div>
                  <div className="text-[var(--text-secondary)]">{rec.message}</div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              7. Independent Verification
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {exp.verification.results.length === 0 ? (
              <p className="text-[var(--text-secondary)]">
                No post-execution verifications persisted yet.
              </p>
            ) : (
              exp.verification.results.map((v) => (
                <div
                  key={v.id}
                  className="rounded border border-emerald-500/30 bg-emerald-500/5 p-2 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[11px] flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                      {v.assertionName}
                    </span>
                    <Badge variant={v.status === "PASSED" ? "success" : "error"} className="text-[10px]">
                      {v.status}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{v.message}</div>
                  <div className="text-[10px] text-[var(--text-secondary)] font-mono">
                    {formatDateTime(v.createdAt)}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { CheckCircle2, Clock, ShieldAlert, Sparkles, X } from "lucide-react";
import { useAppStore } from "@/store/use-app-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function ExecutionInspector() {
  const open = useAppStore((s) => s.inspectorOpen);
  const setOpen = useAppStore((s) => s.setInspectorOpen);
  const runTitle = useAppStore((s) => s.inspectorRunTitle);
  const steps = useAppStore((s) => s.inspectorSteps);
  const session = useAppStore((s) => s.session);

  if (!open) return null;

  return (
    <aside className="w-80 shrink-0 border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)] hidden xl:flex flex-col h-screen sticky top-0">
      <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Execution Inspector
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          aria-label="Close inspector"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-[var(--text-secondary)]">
              ACTIVE TRACE
            </span>
            <Badge variant="success">Verified</Badge>
          </div>
          <p className="text-xs font-medium text-[var(--text-primary)]">
            {runTitle}
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Verified Role:{" "}
            <span className="text-[var(--text-primary)]">
              {session?.roleLabel ?? "Unauthenticated"}
            </span>
          </p>
        </div>

        <div className="space-y-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            DAG Execution Steps
          </span>
          <div className="space-y-2">
            {steps.map((step, idx) => (
              <div
                key={step.id}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                    {step.status === "completed" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    ) : step.status === "blocked" ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-red-500 shrink-0" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    )}
                    <span>
                      {idx + 1}. {step.label}
                    </span>
                  </span>
                  {step.durationMs && (
                    <span className="text-[10px] font-mono text-[var(--text-secondary)]">
                      {step.durationMs}ms
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-mono text-[var(--accent-primary)]">
                  {step.actionId}
                </div>
                {step.note && (
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    {step.note}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--border-subtle)] p-3 flex gap-2">
        <Button size="sm" variant="outline" className="w-full" asChild>
          <Link href="/workflow-studio">Open DAG Studio</Link>
        </Button>
      </div>
    </aside>
  );
}

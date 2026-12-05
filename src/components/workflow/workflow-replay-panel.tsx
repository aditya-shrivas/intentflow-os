"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FastForward,
  History,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import type {
  ReplayTimelineEvent,
  StepPresentationState,
  WorkflowEvidenceBundle,
} from "@/lib/services/workflow-evidence.service";

interface WorkflowReplayPanelProps {
  evidence: WorkflowEvidenceBundle;
  onActiveEventChange: (event: ReplayTimelineEvent | null) => void;
}

const SPEED_MS: Record<"0.5x" | "1x" | "2x", number> = {
  "0.5x": 1600,
  "1x": 900,
  "2x": 450,
};

export function WorkflowReplayPanel({
  evidence,
  onActiveEventChange,
}: WorkflowReplayPanelProps) {
  const events = evidence.replayEvents;
  const [cursor, setCursor] = useState(events.length > 0 ? events.length - 1 : 0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<"0.5x" | "1x" | "2x">("1x");

  const activeEvent = events[cursor] ?? null;

  useEffect(() => {
    onActiveEventChange(activeEvent);
  }, [activeEvent, onActiveEventChange]);

  useEffect(() => {
    if (!playing || events.length <= 1) return;
    const timer = setInterval(() => {
      setCursor((prev) => {
        if (prev >= events.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, SPEED_MS[speed]);
    return () => clearInterval(timer);
  }, [playing, speed, events.length]);

  const failureIdx = useMemo(
    () =>
      events.findIndex(
        (e) => e.kind === "failure" || e.kind === "retry" || e.kind === "fallback"
      ),
    [events]
  );
  const approvalIdx = useMemo(
    () =>
      events.findIndex(
        (e) => e.kind === "approval_request" || e.kind === "approval_decision"
      ),
    [events]
  );
  const verificationIdx = useMemo(
    () => events.findIndex((e) => e.kind === "verification"),
    [events]
  );
  const completionIdx = events.length > 0 ? events.length - 1 : -1;

  const jumpTo = (idx: number) => {
    if (idx < 0 || idx >= events.length) return;
    setPlaying(false);
    setCursor(idx);
  };

  if (events.length === 0) {
    return (
      <Card>
        <CardContent className="py-6 text-xs text-[var(--text-secondary)]">
          No historical events persisted for this workflow.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-violet-500/35">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-violet-400" />
              Historical Execution Replay · {evidence.workflowCode}
            </CardTitle>
            <CardDescription className="text-xs">
              Strictly read-only playback from persisted database records. Original measured runtime: {evidence.progress.executionDurationMs}ms (playback timing is compressed for inspection).
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge variant="violet" className="text-[10px] font-mono">
              Read-Only Playback
            </Badge>
            <Badge variant="secondary" className="text-[10px] font-mono">
              Event {cursor + 1} / {events.length}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        {evidence.replayCompleteness.limitationsNote && (
          <div className="flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span>{evidence.replayCompleteness.limitationsNote}</span>
          </div>
        )}

        {evidence.explainability.recovery.simulationNotice && (
          <div className="rounded border border-amber-500/35 bg-amber-500/10 p-2.5 text-amber-200">
            {evidence.explainability.recovery.simulationNotice}
          </div>
        )}

        {/* Playback Transport Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPlaying(false);
                setCursor(0);
              }}
              aria-label="Restart replay"
              className="h-7 text-[11px]"
            >
              <RotateCcw className="h-3 w-3" />
              Restart
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={cursor <= 0}
              onClick={() => jumpTo(cursor - 1)}
              aria-label="Previous event"
              className="h-7 text-[11px]"
            >
              <SkipBack className="h-3 w-3" />
              Prev
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (cursor >= events.length - 1 && !playing) {
                  setCursor(0);
                }
                setPlaying((p) => !p);
              }}
              aria-label={playing ? "Pause replay" : "Play replay"}
              className="h-7 text-[11px]"
            >
              {playing ? (
                <>
                  <Pause className="h-3 w-3" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" /> Play
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={cursor >= events.length - 1}
              onClick={() => jumpTo(cursor + 1)}
              aria-label="Next event"
              className="h-7 text-[11px]"
            >
              Next
              <SkipForward className="h-3 w-3" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-[var(--text-secondary)] mr-1 flex items-center gap-1">
              <FastForward className="h-3 w-3" /> Speed:
            </span>
            {(["0.5x", "1x", "2x"] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                  speed === sp
                    ? "border-[var(--accent-primary)] bg-indigo-500/20 text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {sp}
              </button>
            ))}
          </div>
        </div>

        {/* Scrubber & Smart Milestone Jumps */}
        <div className="space-y-2">
          <input
            type="range"
            aria-label="Replay timeline scrubber"
            min={0}
            max={Math.max(0, events.length - 1)}
            value={cursor}
            onChange={(e) => {
              setPlaying(false);
              setCursor(Number(e.target.value));
            }}
            className="w-full accent-violet-500"
          />
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={failureIdx < 0}
              onClick={() => jumpTo(failureIdx)}
              className="h-7 text-[11px]"
            >
              Jump to Failure / Recovery
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={approvalIdx < 0}
              onClick={() => jumpTo(approvalIdx)}
              className="h-7 text-[11px]"
            >
              Jump to Approval
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={verificationIdx < 0}
              onClick={() => jumpTo(verificationIdx)}
              className="h-7 text-[11px]"
            >
              Jump to Verification
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={completionIdx < 0}
              onClick={() => jumpTo(completionIdx)}
              className="h-7 text-[11px]"
            >
              Jump to Completion
            </Button>
          </div>
        </div>

        {/* Current Event Focus Card */}
        {activeEvent && (
          <div className="rounded-md border border-indigo-500/35 bg-indigo-500/5 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-indigo-400" />
                <span className="font-mono font-semibold text-indigo-300">
                  #{activeEvent.sequence} · {activeEvent.kind.toUpperCase()} ·{" "}
                  {activeEvent.operation}
                </span>
              </div>
              <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                {formatDateTime(activeEvent.timestamp)}
                {activeEvent.durationMs !== null
                  ? ` · ${activeEvent.durationMs}ms`
                  : ""}
              </span>
            </div>
            <p className="text-[var(--text-primary)]">{activeEvent.explanation}</p>
            {activeEvent.sanitizedEvidence && (
              <pre className="overflow-x-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 font-mono text-[11px] text-emerald-300">
                {JSON.stringify(activeEvent.sanitizedEvidence, null, 2)}
              </pre>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {Object.entries(activeEvent.stepStatesSnapshot).map(([stepK, st]) => (
                <Badge
                  key={stepK}
                  variant={
                    st === "VERIFIED" || st === "COMPLETED"
                      ? "success"
                      : st === "FAILED"
                      ? "error"
                      : st === "AWAITING_APPROVAL" || st === "RECOVERING" || st === "RETRYING"
                      ? "warning"
                      : "secondary"
                  }
                  className="font-mono text-[10px]"
                >
                  {stepK}: {st as StepPresentationState}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* Chronological Persisted Event List */}
        <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-subtle)]/60 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)]">
          {events.map((ev, idx) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => jumpTo(idx)}
              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                idx === cursor
                  ? "bg-indigo-500/15"
                  : "hover:bg-[var(--bg-surface)]"
              }`}
            >
              <div className="min-w-0 truncate">
                <span className="font-mono text-[10px] text-indigo-400 mr-2">
                  #{ev.sequence} [{ev.kind}]
                </span>
                <span className="text-[11px] text-[var(--text-primary)]">
                  {ev.explanation}
                </span>
              </div>
              <Badge variant="secondary" className="shrink-0 font-mono text-[10px]">
                {ev.status}
              </Badge>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

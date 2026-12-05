import Link from "next/link";
import { Command, ShieldCheck, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function HelpPage() {
  return (
    <div className="space-y-5 max-w-4xl">
      <PageHeader
        title="Help & Documentation"
        description="Keyboard shortcuts, SNH-WD-05 architecture overview, and supported demonstration workflows."
        phaseBadge="IntentFlow OS Guide"
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Command className="h-4 w-4 text-[var(--accent-primary)]" />
              Keyboard & Navigation Shortcuts
            </CardTitle>
            <CardDescription>Fast access across the workspace</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2">
              <span>Open Global Command Palette</span>
              <kbd className="font-mono text-[11px]">Ctrl + K</kbd>
            </div>
            <div className="flex justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2">
              <span>Submit Top-Bar Objective</span>
              <kbd className="font-mono text-[11px]">Enter</kbd>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Trust & Safety Architecture
            </CardTitle>
            <CardDescription>Deterministic backend guarantees</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
            <p>
              IntentFlow OS separates LLM intent parsing from deterministic execution.
              Manual UI controls and AI workflows operate on identical typed services.
            </p>
            <Button size="sm" variant="outline" asChild>
              <Link href="/intent">
                <Sparkles className="h-3.5 w-3.5" />
                Try Intent Command Center
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

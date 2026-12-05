"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SIDEBAR_NAV_GROUPS } from "@/lib/navigation";
import { SUGGESTED_INTENT_COMMANDS } from "@/lib/fixtures/enterprise-data";
import { useAppStore } from "@/store/use-app-store";

export function CommandPalette() {
  const router = useRouter();
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setActiveIntentPrompt = useAppStore((s) => s.setActiveIntentPrompt);
  const [query, setQuery] = useState("");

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

  const allRoutes = useMemo(
    () =>
      SIDEBAR_NAV_GROUPS.flatMap((group) =>
        group.items.map((item) => ({ ...item, group: group.label }))
      ),
    []
  );

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allRoutes.slice(0, 8);
    return allRoutes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.group.toLowerCase().includes(q) ||
        r.href.toLowerCase().includes(q)
    );
  }, [allRoutes, query]);

  const launchIntent = (prompt: string) => {
    setActiveIntentPrompt(prompt);
    setOpen(false);
    setQuery("");
    router.push("/intent");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="p-0 max-w-xl overflow-hidden">
        <DialogTitle className="sr-only">Command Palette</DialogTitle>
        <div className="flex items-center border-b border-[var(--border-subtle)] px-3.5 py-2.5">
          <Search className="mr-2.5 h-4 w-4 text-[var(--text-secondary)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim().length > 3) {
                launchIntent(query.trim());
              }
            }}
            placeholder="Run an objective or jump to a module..."
            autoFocus
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-secondary)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2 space-y-3">
          {query.trim().length > 3 && (
            <button
              type="button"
              onClick={() => launchIntent(query.trim())}
              className="flex w-full items-center justify-between rounded-md border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-left text-xs hover:bg-indigo-500/15 cursor-pointer"
            >
              <span className="flex items-center gap-2 text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                Execute intent: &ldquo;{query.trim()}&rdquo;
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            </button>
          )}

          <div>
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Suggested Operational Intents
            </div>
            <div className="space-y-0.5">
              {SUGGESTED_INTENT_COMMANDS.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => launchIntent(cmd.prompt)}
                  className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-surface)] cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate text-[var(--text-primary)]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-secondary)]" />
                    <span className="truncate">{cmd.prompt}</span>
                  </span>
                  <span className="shrink-0 rounded bg-[var(--bg-main)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                    {cmd.tag}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Navigation
            </div>
            <div className="space-y-0.5">
              {filteredRoutes.map((route) => {
                const Icon = route.icon;
                return (
                  <button
                    key={route.href}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setQuery("");
                      router.push(route.href);
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-[var(--bg-surface)] cursor-pointer"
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
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

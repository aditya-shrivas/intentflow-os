"use client";

import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useAppStore } from "@/store/use-app-store";

export default function SettingsPage() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const session = useAppStore((s) => s.session);

  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader
        title="Workspace Settings"
        description="Configure appearance, inspect your verified organization context, and review server-enforced guardrails."
        phaseBadge="Workspace Preferences"
      />

      <Card>
        <CardHeader>
          <CardTitle>Appearance &amp; Verified Session</CardTitle>
          <CardDescription>Customize workspace theme and view active tenant boundary</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <label htmlFor="theme-switch" className="font-medium cursor-pointer">
                Dark Mode Default
              </label>
              <div className="text-[var(--text-secondary)]">
                Switch between refined dark (#090D16) and complementary light theme
              </div>
            </div>
            <Switch
              id="theme-switch"
              checked={theme === "dark"}
              onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
            />
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
            <div>
              <div className="font-medium">Verified Organization &amp; Role</div>
              <div className="text-[var(--text-secondary)]">
                Enforced server-side via Supabase Auth / signed HTTP-only session
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{session?.organizationName ?? "—"}</Badge>
              <Badge variant="violet">{session?.roleLabel ?? "—"}</Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Server-Enforced Execution &amp; Verification Guardrails</CardTitle>
          <CardDescription>
            Core safety policies are enforced server-side and cannot be bypassed from browser state
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-medium">Independent State Verification</div>
              <div className="text-[var(--text-secondary)]">
                Re-queries PostgreSQL independently after execution steps before marking workflows complete
              </div>
            </div>
            <Badge variant="success">Enforced Server-Side</Badge>
          </div>
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
            <div>
              <div className="font-medium">Authorized Self-Healing Fallback</div>
              <div className="text-[var(--text-secondary)]">
                Bounded read retries &amp; direct ledger fallbacks configured in{" "}
                <Link href="/performance" className="text-indigo-300 hover:underline">
                  Performance Lab
                </Link>{" "}
                and{" "}
                <Link href="/integrations" className="text-indigo-300 hover:underline">
                  Integration Studio
                </Link>
              </div>
            </div>
            <Badge variant="secondary">Policy Active</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

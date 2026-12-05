"use client";

import { useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Lock,
  Plug,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardSkeleton, ErrorState } from "@/components/shared/state-blocks";
import { Switch } from "@/components/ui/switch";
import { useApiQuery } from "@/hooks/use-api-query";
import type { TrustedPresetHandler } from "@/lib/services/integrations.service";

interface ActionStudioItem {
  actionId: string;
  domain: string;
  description: string;
  requiredPermissions: string[];
  riskLevel: string;
  riskTier: string;
  approvalRequired: boolean;
  preconditions: string[];
  expectedEffects: string;
  estimatedCostMs: number;
  retryBehavior: string;
  implemented: boolean;
  executable: boolean;
  unavailableReason: string | null;
  authorizedForCurrentUser: boolean;
  isBuiltIn: boolean;
  isMandatoryGuardrail: boolean;
  enabled: boolean;
  verificationMethod: string;
}

export default function IntegrationStudioPage() {
  const { data, loading, error, refetch, setData } = useApiQuery<{
    actions: ActionStudioItem[];
    presets: TrustedPresetHandler[];
    canManage: boolean;
  }>("/api/integrations");

  const [selectedAction, setSelectedAction] = useState<ActionStudioItem | null>(null);
  const [testOutput, setTestOutput] = useState<{
    actionId: string;
    verification: { verified: boolean; message: string };
    output: unknown;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Validated Preset Registration State
  const [presetKey, setPresetKey] = useState("inventory_low_margin_watch");
  const [customTitle, setCustomTitle] = useState("Critical SKU Watch (5d)");
  const [horizonDays, setHorizonDays] = useState("5");

  const actions = data?.actions ?? [];
  const presets = data?.presets ?? [];
  const canManage = Boolean(data?.canManage);

  const handleToggle = async (action: ActionStudioItem, nextEnabled: boolean) => {
    setBusyKey(action.actionId);
    setActionError(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "toggle",
          actionId: action.actionId,
          enabled: nextEnabled,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(payload.error || "Unable to update capability.");
        return;
      }
      setData(payload);
      setStatusMessage(
        `${nextEnabled ? "Enabled" : "Disabled"} capability '${action.actionId}' (audited).`
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestReadOnly = async (actionId: string) => {
    setBusyKey(`test:${actionId}`);
    setActionError(null);
    setTestOutput(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "test_readonly",
          actionId,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(payload.error || "Handler test failed.");
        return;
      }
      setTestOutput(payload);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRegisterPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey("register");
    setActionError(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "register_trusted",
          presetKey,
          title: customTitle,
          horizonDays: Number(horizonDays) || 7,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(payload.error || "Failed to register preset capability.");
        return;
      }
      setData(payload);
      setStatusMessage(`Registered vetted trusted handler '${presetKey}' (audited).`);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Integration Studio & Trusted Action Registry"
        description="Inspect typed schemas, verification methods, idempotency contracts, test read-only handlers, and register vetted internal capability presets."
        phaseBadge={
          data
            ? `${actions.filter((a) => a.enabled).length} Enabled / ${actions.length} Registered`
            : "Loading Registry..."
        }
        actions={
          <Button size="sm" variant="outline" onClick={refetch}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      {statusMessage && (
        <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          {statusMessage}
        </div>
      )}
      {actionError && (
        <div className="rounded border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {actionError}
        </div>
      )}
      {error && <ErrorState description={error} onRetry={refetch} />}

      {/* Register Approved Trusted Capability Preset (Admin Only — zero arbitrary code/URLs) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Plus className="h-4 w-4 text-[var(--accent-primary)]" />
            Register Approved Trusted Read-Only Handler
          </CardTitle>
          <CardDescription className="text-xs">
            Only pre-validated internal read-only service presets may be registered. Arbitrary code, SQL, shell commands, and external URLs are rejected.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canManage ? (
            <form onSubmit={handleRegisterPreset} className="grid gap-3 sm:grid-cols-4 text-xs">
              <select
                value={presetKey}
                onChange={(e) => setPresetKey(e.target.value)}
                className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs"
              >
                {presets.map((p) => (
                  <option key={p.presetKey} value={p.presetKey}>
                    {p.actionKey}
                  </option>
                ))}
              </select>
              <Input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Capability title"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                value={horizonDays}
                onChange={(e) => setHorizonDays(e.target.value)}
                min={1}
                max={90}
                placeholder="Window (days)"
                className="h-8 text-xs"
              />
              <Button type="submit" size="sm" disabled={busyKey === "register"}>
                {busyKey === "register" ? "Registering..." : "Register Trusted Preset"}
              </Button>
            </form>
          ) : (
            <Badge variant="secondary" className="gap-1 text-amber-300">
              <Lock className="h-3 w-3" />
              Read-only view — Administrator role required to modify or register capabilities
            </Badge>
          )}
        </CardContent>
      </Card>

      {testOutput && (
        <Card className="border-indigo-500/40 bg-indigo-500/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>Live Read-Only Handler Test: {testOutput.actionId}</span>
              <Badge variant={testOutput.verification.verified ? "success" : "error"}>
                {testOutput.verification.verified ? "Verified" : "Failed"}
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              {testOutput.verification.message}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="max-h-48 overflow-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 font-mono text-[11px] text-emerald-300">
              {JSON.stringify(testOutput.output, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}

      {selectedAction && (
        <Card className="border-[var(--accent-primary)]">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="font-mono text-sm">
                {selectedAction.actionId} ({selectedAction.domain})
              </CardTitle>
              <CardDescription className="text-xs">
                {selectedAction.description}
              </CardDescription>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSelectedAction(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="space-y-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
              <div>
                <strong>Risk Tier:</strong> {selectedAction.riskTier} ({selectedAction.riskLevel})
              </div>
              <div>
                <strong>Idempotency / Retry:</strong> {selectedAction.retryBehavior}
              </div>
              <div>
                <strong>Verification Method:</strong> {selectedAction.verificationMethod}
              </div>
              <div>
                <strong>Permissions:</strong> {selectedAction.requiredPermissions.join(", ")}
              </div>
            </div>
            <div className="space-y-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
              <div>
                <strong>Preconditions:</strong>
              </div>
              <ul className="list-disc pl-4 text-[var(--text-secondary)]">
                {selectedAction.preconditions.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ul>
              <div>
                <strong>Expected Effects:</strong> {selectedAction.expectedEffects}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {loading && !data ? (
        <div className="grid gap-3 md:grid-cols-2">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {actions.map((action) => (
            <Card key={action.actionId} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Plug className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                  <button
                    type="button"
                    onClick={() => setSelectedAction(action)}
                    className="font-mono text-xs font-semibold text-[var(--accent-primary)] truncate hover:underline cursor-pointer"
                  >
                    {action.actionId}
                  </button>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="secondary">{action.riskTier}</Badge>
                  {action.executable ? (
                    <Badge variant={action.authorizedForCurrentUser ? "success" : "error"}>
                      {action.authorizedForCurrentUser ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" />
                          Authorized
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          Denied
                        </>
                      )}
                    </Badge>
                  ) : (
                    <Badge variant="error">
                      <ShieldAlert className="h-3 w-3" />
                      Blocked
                    </Badge>
                  )}
                </div>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">{action.description}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] border-t border-[var(--border-subtle)]/60">
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <span>{action.retryBehavior}</span>
                  {action.isMandatoryGuardrail && (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <ShieldCheck className="h-3 w-3" />
                      Security Locked
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {action.riskLevel === "READ" && action.executable && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyKey === `test:${action.actionId}`}
                      onClick={() => handleTestReadOnly(action.actionId)}
                      className="h-7 text-[11px]"
                    >
                      <FlaskConical className="h-3 w-3" />
                      {busyKey === `test:${action.actionId}` ? "Testing..." : "Test Read"}
                    </Button>
                  )}
                  {canManage && !action.isMandatoryGuardrail && action.executable && (
                    <Switch
                      checked={action.enabled}
                      disabled={busyKey === action.actionId}
                      onCheckedChange={(checked) => handleToggle(action, checked)}
                    />
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

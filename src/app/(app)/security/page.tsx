"use client";

import { Check, Lock, ShieldCheck, X } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const ROLE_MATRIX = [
  {
    capability: "Read Orders, Inventory & Reports",
    viewer: true,
    analyst: true,
    support: true,
    manager: true,
    admin: true,
  },
  {
    capability: "Investigate Payments & Generate Reports",
    viewer: false,
    analyst: true,
    support: false,
    manager: true,
    admin: true,
  },
  {
    capability: "Assign Support Tickets",
    viewer: false,
    analyst: false,
    support: true,
    manager: true,
    admin: true,
  },
  {
    capability: "Draft & Approve Purchase Orders",
    viewer: false,
    analyst: false,
    support: false,
    manager: true,
    admin: true,
  },
  {
    capability: "Register Action Capabilities & Security Policies",
    viewer: false,
    analyst: false,
    support: false,
    manager: false,
    admin: true,
  },
  {
    capability: "Delete Payment Ledger Records (Immutable Policy)",
    viewer: false,
    analyst: false,
    support: false,
    manager: false,
    admin: false,
  },
];

function MatrixCell({ allowed }: { allowed: boolean }) {
  return allowed ? (
    <Check className="mx-auto h-4 w-4 text-emerald-500" />
  ) : (
    <X className="mx-auto h-4 w-4 text-red-500/60" />
  );
}

export default function SecurityCenterPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        title="Security Center & RBAC Matrix"
        description="Server-side authorization boundaries, organization tenant isolation, and immutable financial protections."
        phaseBadge="Server-Enforced RBAC"
      />

      <div className="grid gap-3 md:grid-cols-3">
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Lock className="h-4 w-4 text-[var(--accent-primary)]" />
            Zero Frontend Permission Trust
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Every workflow action validates session identity, org membership, and role server-side across every protected route and action.
          </p>
        </Card>
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            No Arbitrary Code Execution
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            AI planners output structured action IDs only—never arbitrary SQL, eval, or shell commands.
          </p>
        </Card>
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Badge variant="error">Immutable</Badge>
            Simulated Financial Ledger
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Payment transactions are simulated and protected against deletion across all roles.
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>5-Role Enterprise Authorization Matrix</CardTitle>
          <CardDescription>Server-enforced capabilities per organization tenant</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <th className="py-2.5 text-left font-medium">Capability</th>
                <th className="py-2.5 text-center font-medium">Viewer</th>
                <th className="py-2.5 text-center font-medium">Analyst</th>
                <th className="py-2.5 text-center font-medium">Support Exec</th>
                <th className="py-2.5 text-center font-medium">Manager</th>
                <th className="py-2.5 text-center font-medium">Administrator</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {ROLE_MATRIX.map((row) => (
                <tr key={row.capability}>
                  <td className="py-3 font-medium text-[var(--text-primary)]">
                    {row.capability}
                  </td>
                  <td className="py-3"><MatrixCell allowed={row.viewer} /></td>
                  <td className="py-3"><MatrixCell allowed={row.analyst} /></td>
                  <td className="py-3"><MatrixCell allowed={row.support} /></td>
                  <td className="py-3"><MatrixCell allowed={row.manager} /></td>
                  <td className="py-3"><MatrixCell allowed={row.admin} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

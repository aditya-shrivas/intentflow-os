"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApiQuery } from "@/hooks/use-api-query";
import {
  AlertTriangle,
  CreditCard,
  FileBarChart2,
  FlaskConical,
  Lock,
  ShieldAlert,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { MetricCard } from "@/components/shared/metric-card";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/state-blocks";
import { PaymentFailureChart } from "@/components/shared/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime, formatPaise } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import type { PaymentDTO, PaymentFailureAnalysis } from "@/lib/services/payments.service";

export default function PaymentsPage() {
  const router = useRouter();
  const [statusTab, setStatusTab] = useState<string>("all");
  const setActiveFilters = useAppStore((s) => s.setActiveFilters);
  const [policyNotice, setPolicyNotice] = useState<string | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);

  const handleStatusTabChange = (nextTab: string) => {
    setStatusTab(nextTab);
    setActiveFilters(
      nextTab === "all"
        ? { windowDays: 7 }
        : { status: nextTab.toUpperCase(), windowDays: 7 }
    );
  };

  const { data, loading, error, refetch } = useApiQuery<{
    payments: PaymentDTO[];
    analysis: PaymentFailureAnalysis;
    dataSource: string;
  }>(`/api/payments?status=${encodeURIComponent(statusTab)}&windowDays=7`);

  const payments = data?.payments ?? [];
  const analysis = data?.analysis ?? null;
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const handleAttemptDelete = async (payment: PaymentDTO) => {
    const res = await fetch(`/api/payments/${payment.id}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    setPolicyNotice(
      data.error ||
        `Blocked deletion of ${payment.transactionRef} (HTTP ${res.status}). Audit log recorded.`
    );
  };

  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    setPolicyNotice(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ windowDays: 7 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPolicyNotice(data.error || "Permission denied for generating report.");
        return;
      }
      router.push("/reports");
    } finally {
      setGeneratingReport(false);
    }
  };

  const columns: ColumnDef<PaymentDTO>[] = [
    {
      key: "transactionRef",
      header: "Transaction",
      sortable: true,
      sortValue: (r) => r.transactionRef,
      render: (r) => (
        <div>
          <div className="font-mono font-medium">{r.transactionRef}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">{r.orderNumber}</div>
        </div>
      ),
    },
    {
      key: "customerName",
      header: "Customer",
      render: (r) => r.customerName,
    },
    {
      key: "gateway",
      header: "Gateway (Sim)",
      render: (r) => (
        <div>
          <div className="text-[11px] font-mono">{r.gateway.replace("_", " ")}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">{r.methodLabel}</div>
        </div>
      ),
    },
    {
      key: "amountPaise",
      header: "Amount (INR)",
      align: "right",
      sortable: true,
      sortValue: (r) => r.amountPaise,
      render: (r) => <span className="font-medium">{formatPaise(r.amountPaise)}</span>,
    },
    {
      key: "failureReason",
      header: "Failure Cause",
      render: (r) =>
        r.failureReason ? (
          <span className="text-red-400 font-medium">{r.failureReason}</span>
        ) : (
          <span className="text-[var(--text-secondary)]">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "attemptedAt",
      header: "Timestamp",
      render: (r) => (
        <span className="text-[var(--text-secondary)]">{formatDateTime(r.attemptedAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "Governance",
      align: "right",
      render: (r) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-[11px] text-red-400 hover:text-red-300"
          onClick={(e) => {
            e.stopPropagation();
            handleAttemptDelete(r);
          }}
        >
          <Lock className="h-3 w-3" />
          Delete
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment Investigation"
        description="Server-backed simulated Indian gateway ledger (Razorpay, Cashfree, PayU, UPI), 7-day failure analysis, and immutable deletion guards."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/simulator?mode=payments">
                <FlaskConical className="h-3.5 w-3.5" />
                Simulate Impact
              </Link>
            </Button>
            <Button
              size="sm"
              onClick={handleGenerateReport}
              disabled={generatingReport}
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              {generatingReport ? "Generating..." : "Generate 7d Audit Report"}
            </Button>
          </div>
        }
      />

      {policyNotice && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
            <span>{policyNotice}</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => setPolicyNotice(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {error && <ErrorState description={error} onRetry={refetch} />}

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Failed Transactions (7d)"
          value={`${analysis?.failedCount ?? 0} records`}
          delta="Real API aggregation"
          trend="down"
          tone="error"
          icon={AlertTriangle}
          subtext="Simulated gateway declines"
        />
        <MetricCard
          label="Failed Volume (7d)"
          value={formatPaise(analysis?.failedVolumePaise ?? 0)}
          tone="warning"
          icon={CreditCard}
          subtext="Exact minor-unit (paise) calculation"
        />
        <Card className="p-4 flex flex-col justify-between">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Top Decline Cause (7d)
          </div>
          <div className="mt-1 text-sm font-semibold">
            {analysis?.causes[0]?.cause ?? "None"} ({analysis?.causes[0]?.count ?? 0})
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            Deletion attempts trigger HTTP 403 + AuditLog
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Failure Breakdown by Root Cause (Last 7 Days)</CardTitle>
          <CardDescription>
            Aggregated dynamically from tenant-scoped payment records
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PaymentFailureChart data={analysis?.causes ?? []} />
        </CardContent>
      </Card>

      <DataTable
        data={payments}
        loading={loading}
        columns={columns}
        searchPlaceholder="Search transaction ref, customer, or failure cause..."
        searchFilter={(r, q) =>
          r.transactionRef.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          (r.failureReason?.toLowerCase().includes(q) ?? false)
        }
        filterSlot={
          <Tabs value={statusTab} onValueChange={handleStatusTabChange}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="FAILED">Failed</TabsTrigger>
              <TabsTrigger value="SUCCEEDED">Succeeded</TabsTrigger>
              <TabsTrigger value="REFUNDED">Refunded</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
    </div>
  );
}

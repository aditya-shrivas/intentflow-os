"use client";

import { useState } from "react";
import Link from "next/link";
import { useApiQuery } from "@/hooks/use-api-query";
import { Check, CheckSquare, FileText, ShieldAlert, X } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/state-blocks";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateTime, formatPaise } from "@/lib/utils";
import type { PurchaseOrderDTO } from "@/lib/services/purchase-orders.service";

export default function PurchaseOrdersPage() {
  const [statusTab, setStatusTab] = useState("all");
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedPo, setSelectedPo] = useState<PurchaseOrderDTO | null>(null);

  const {
    data,
    loading,
    error,
    refetch,
  } = useApiQuery<{ purchaseOrders: PurchaseOrderDTO[]; dataSource: string }>(
    `/api/purchase-orders?status=${encodeURIComponent(statusTab)}`
  );
  const orders = data?.purchaseOrders ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const handleDecision = async (poId: string, decision: "APPROVE" | "REJECT") => {
    setActionError(null);
    const res = await fetch(`/api/purchase-orders/${poId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setActionError(data.error || "Forbidden: Manager or Administrator role required.");
      return;
    }
    setSelectedPo(null);
    refetch();
  };

  const columns: ColumnDef<PurchaseOrderDTO>[] = [
    {
      key: "poNumber",
      header: "PO #",
      sortable: true,
      sortValue: (r) => r.poNumber,
      render: (r) => <span className="font-mono font-medium">{r.poNumber}</span>,
    },
    {
      key: "supplierName",
      header: "Supplier & Items",
      render: (r) => (
        <div>
          <div className="font-medium">{r.supplierName}</div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate max-w-xs">
            {r.itemsSummary}
          </div>
        </div>
      ),
    },
    {
      key: "totalPaise",
      header: "Total Spend (INR)",
      align: "right",
      sortable: true,
      sortValue: (r) => r.totalPaise,
      render: (r) => <span className="font-medium">{formatPaise(r.totalPaise)}</span>,
    },
    {
      key: "requiresManagerApproval",
      header: "Approval Gate",
      render: (r) =>
        r.requiresManagerApproval ? (
          <Badge variant="warning">Manager Required</Badge>
        ) : (
          <Badge variant="secondary">Standard</Badge>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "createdAt",
      header: "Created",
      render: (r) => (
        <span className="text-[var(--text-secondary)]">{formatDateTime(r.createdAt)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase Order Management"
        description="Server-enforced Manager approval gate for sensitive supplier PO submissions in INR."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
        actions={
          <Button size="sm" variant="outline" asChild>
            <Link href="/inventory">
              <CheckSquare className="h-3.5 w-3.5" />
              Draft from Stockout Forecast
            </Link>
          </Button>
        }
      />

      {actionError && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {error && <ErrorState description={error} onRetry={refetch} />}

      <DataTable
        data={orders}
        loading={loading}
        columns={columns}
        searchPlaceholder="Search PO number, supplier, or items..."
        searchFilter={(r, q) =>
          r.poNumber.toLowerCase().includes(q) ||
          r.supplierName.toLowerCase().includes(q) ||
          r.itemsSummary.toLowerCase().includes(q)
        }
        onRowClick={(r) => {
          setActionError(null);
          setSelectedPo(r);
        }}
        filterSlot={
          <Tabs value={statusTab} onValueChange={setStatusTab}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="PENDING_APPROVAL">Pending Approval</TabsTrigger>
              <TabsTrigger value="SUBMITTED">Submitted</TabsTrigger>
              <TabsTrigger value="REJECTED">Rejected</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />

      <Dialog open={!!selectedPo} onOpenChange={(o) => !o && setSelectedPo(null)}>
        <DialogContent>
          {selectedPo && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
                  {selectedPo.poNumber} · {selectedPo.supplierName}
                </DialogTitle>
                <DialogDescription>{selectedPo.notes}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                  <div className="text-[var(--text-secondary)]">Line Items</div>
                  <p className="mt-1 font-medium text-[var(--text-primary)]">
                    {selectedPo.itemsSummary}
                  </p>
                </div>
                <div className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                  <span>Committed Spend (INR)</span>
                  <span className="text-sm font-semibold">
                    {formatPaise(selectedPo.totalPaise)}
                  </span>
                </div>
                {selectedPo.status === "PENDING_APPROVAL" && (
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDecision(selectedPo.id, "REJECT")}
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleDecision(selectedPo.id, "APPROVE")}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve &amp; Submit
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

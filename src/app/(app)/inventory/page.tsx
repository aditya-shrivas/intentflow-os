"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApiQuery } from "@/hooks/use-api-query";
import { AlertTriangle, Boxes, FilePlus2, FlaskConical, GitCompare } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { MetricCard } from "@/components/shared/metric-card";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/state-blocks";
import { StockForecastChart } from "@/components/shared/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCompactPaise, formatPaise } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import type { InventoryItemDTO } from "@/lib/services/inventory.service";

export default function InventoryPage() {
  const router = useRouter();
  const [riskTab, setRiskTab] = useState<string>("all");
  const [poFeedback, setPoFeedback] = useState<string | null>(null);

  const selectedIds = useAppStore((s) => s.selectedInventoryIds);
  const toggleSelection = useAppStore((s) => s.toggleInventorySelection);
  const setActiveIntentPrompt = useAppStore((s) => s.setActiveIntentPrompt);

  const {
    data,
    loading,
    error,
    refetch: loadInventory,
  } = useApiQuery<{
    items: InventoryItemDTO[];
    totalValuationPaise: number;
    stockoutRiskCount: number;
    forecastSeries: Array<Record<string, string | number>>;
    dataSource: string;
  }>("/api/inventory");

  const items = data?.items ?? [];
  const totalValuationPaise = data?.totalValuationPaise ?? 0;
  const stockoutRiskCount = data?.stockoutRiskCount ?? 0;
  const forecastSeries = data?.forecastSeries ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const handlePrepareStockoutPO = async () => {
    const critical = items.filter(
      (i) => i.daysUntilStockout <= 7 && i.preferredSupplierId
    );
    if (critical.length === 0) return;

    const firstSupplierId = critical[0].preferredSupplierId!;
    const batchItems = critical
      .filter((i) => i.preferredSupplierId === firstSupplierId)
      .slice(0, 4)
      .map((i) => ({ productId: i.productId, quantity: Math.max(20, i.reorderPoint) }));

    const res = await fetch("/api/purchase-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId: firstSupplierId,
        items: batchItems,
        notes: "Created from 7-day stockout forecast view",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPoFeedback(data.error || "Permission denied to draft Purchase Orders.");
      return;
    }
    router.push("/purchase-orders");
  };

  const filtered =
    riskTab === "all"
      ? items
      : riskTab === "stockout7d"
      ? items.filter((i) => i.daysUntilStockout <= 7)
      : items.filter((i) => i.status === riskTab);

  const columns: ColumnDef<InventoryItemDTO>[] = [
    {
      key: "sku",
      header: "SKU / Product",
      sortable: true,
      sortValue: (r) => r.sku,
      render: (r) => (
        <div>
          <div className="font-medium">{r.name}</div>
          <div className="text-[11px] font-mono text-[var(--text-secondary)]">
            {r.sku} · {r.warehouse}
          </div>
        </div>
      ),
    },
    {
      key: "stockOnHand",
      header: "On Hand",
      align: "right",
      sortable: true,
      sortValue: (r) => r.stockOnHand,
      render: (r) => <span className="font-medium">{r.stockOnHand}</span>,
    },
    {
      key: "dailyRunRate",
      header: "Daily Burn",
      align: "right",
      render: (r) => `${r.dailyRunRate}/day`,
    },
    {
      key: "daysUntilStockout",
      header: "Runway",
      align: "right",
      sortable: true,
      sortValue: (r) => r.daysUntilStockout,
      render: (r) => (
        <span
          className={
            r.daysUntilStockout <= 7
              ? "font-semibold text-red-400"
              : "text-[var(--text-primary)]"
          }
        >
          {r.daysUntilStockout} days
        </span>
      ),
    },
    {
      key: "unitCostPaise",
      header: "Unit Cost (INR)",
      align: "right",
      render: (r) => formatPaise(r.unitCostPaise),
    },
    {
      key: "preferredSupplierName",
      header: "Preferred Supplier",
      render: (r) => (
        <span className="text-[var(--text-secondary)]">{r.preferredSupplierName}</span>
      ),
    },
    {
      key: "status",
      header: "Health",
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory Management & Stock Forecasting"
        description="Server-backed Indian warehouse SKUs, 7-day stockout runway calculation, and one-click PO drafting."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
        actions={
          <>
            <Button size="sm" variant="outline" asChild>
              <Link href="/simulator?mode=procurement">
                <FlaskConical className="h-3.5 w-3.5" />
                What-If Simulator
              </Link>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={selectedIds.length < 2}
              onClick={() => {
                setActiveIntentPrompt(
                  `Compare the ${selectedIds.length} products selected in inventory (${selectedIds.join(", ")}) on margin, stock runway, and supplier cost.`
                );
                router.push("/workspace");
              }}
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare Selected ({selectedIds.length})
            </Button>
            <Button size="sm" onClick={handlePrepareStockoutPO}>
              <FilePlus2 className="h-3.5 w-3.5" />
              Draft 7-Day Stockout PO
            </Button>
          </>
        }
      />

      {poFeedback && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {poFeedback}
        </div>
      )}

      {error && <ErrorState description={error} onRetry={loadInventory} />}

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Total Inventory Valuation"
          value={formatCompactPaise(totalValuationPaise)}
          icon={Boxes}
          subtext={`Across ${items.length} active SKUs`}
        />
        <MetricCard
          label="7-Day Stockout Risk"
          value={`${stockoutRiskCount} SKUs`}
          tone="error"
          delta="Action needed"
          trend="down"
          icon={AlertTriangle}
          subtext="Eligible for supplier replenishment PO"
        />
        <Card className="p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Context Selection (Workflow G)
            </span>
            <Badge variant="violet">{selectedIds.length} selected</Badge>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Checked SKUs sync across modules for contextual comparison.
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>6-Day Stock Depletion Projection (Highest-Risk SKUs)</CardTitle>
          <CardDescription>
            Projected remaining units computed from real inventory stock and trailing burn rate
          </CardDescription>
        </CardHeader>
        <CardContent>
          <StockForecastChart data={forecastSeries} />
        </CardContent>
      </Card>

      <DataTable
        data={filtered}
        loading={loading}
        columns={columns}
        selectable
        selectedIds={selectedIds}
        onToggleSelect={toggleSelection}
        searchPlaceholder="Filter by SKU, product name, or supplier..."
        searchFilter={(r, q) =>
          r.sku.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          r.preferredSupplierName.toLowerCase().includes(q)
        }
        filterSlot={
          <Tabs value={riskTab} onValueChange={setRiskTab}>
            <TabsList>
              <TabsTrigger value="all">All SKUs</TabsTrigger>
              <TabsTrigger value="stockout7d">Stockout ≤ 7d</TabsTrigger>
              <TabsTrigger value="Critical">Critical</TabsTrigger>
              <TabsTrigger value="Healthy">Healthy</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
    </div>
  );
}

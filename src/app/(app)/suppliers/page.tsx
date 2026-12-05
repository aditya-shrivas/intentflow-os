"use client";

import { Truck } from "lucide-react";
import { useApiQuery } from "@/hooks/use-api-query";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import type { SupplierDTO } from "@/lib/services/suppliers.service";

export default function SuppliersPage() {
  const {
    data,
    loading,
    error,
    refetch: loadSuppliers,
  } = useApiQuery<{ suppliers: SupplierDTO[]; dataSource: string }>("/api/suppliers");
  const suppliers = data?.suppliers ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const columns: ColumnDef<SupplierDTO>[] = [
    {
      key: "name",
      header: "Supplier",
      sortable: true,
      sortValue: (r) => r.name,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            <Truck className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          </div>
          <div>
            <div className="font-medium">{r.name}</div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {r.code} · {r.city} · {r.category}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "leadTimeDays",
      header: "Lead Time",
      align: "right",
      sortable: true,
      sortValue: (r) => r.leadTimeDays,
      render: (r) => `${r.leadTimeDays} days`,
    },
    {
      key: "reliabilityPct",
      header: "Reliability",
      align: "right",
      sortable: true,
      sortValue: (r) => r.reliabilityPct,
      render: (r) => (
        <span className="font-medium text-emerald-500">{r.reliabilityPct}%</span>
      ),
    },
    {
      key: "avgDiscountPct",
      header: "Contract Discount",
      align: "right",
      render: (r) => `${r.avgDiscountPct}%`,
    },
    {
      key: "comparisonScore",
      header: "Score",
      align: "right",
      sortable: true,
      sortValue: (r) => r.comparisonScore,
      render: (r) => (
        <span className="font-mono font-semibold text-[var(--accent-primary)]">
          {r.comparisonScore}
        </span>
      ),
    },
    {
      key: "paymentTerms",
      header: "Terms",
      render: (r) => r.paymentTerms,
    },
    {
      key: "preferred",
      header: "Tier",
      render: (r) =>
        r.preferred ? (
          <Badge variant="success">Preferred</Badge>
        ) : (
          <Badge variant="secondary">Standard</Badge>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Supplier Comparison"
        description="Evaluate Indian vendor lead times, reliability scores, contract discounts, and weighted comparison scores."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
      />

      {error && <ErrorState description={error} onRetry={loadSuppliers} />}

      <DataTable
        data={suppliers}
        loading={loading}
        columns={columns}
        searchPlaceholder="Search supplier, city, or category..."
        searchFilter={(r, q) =>
          r.name.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.city.toLowerCase().includes(q)
        }
      />
    </div>
  );
}

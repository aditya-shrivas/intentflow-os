"use client";

import { useApiQuery } from "@/hooks/use-api-query";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import { formatPaise } from "@/lib/utils";

interface CustomerDTO {
  id: string;
  code: string;
  name: string;
  email: string;
  city: string;
  state: string;
  tier: string;
  health: string;
  lifetimeValuePaise: number;
  ordersCount: number;
  openTickets: number;
}

export default function CustomersPage() {
  const {
    data,
    loading,
    error,
    refetch: loadCustomers,
  } = useApiQuery<{ customers: CustomerDTO[]; dataSource: string }>(
    "/api/customers"
  );
  const customers = data?.customers ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const columns: ColumnDef<CustomerDTO>[] = [
    {
      key: "name",
      header: "Customer",
      sortable: true,
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <div className="font-medium">{r.name}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {r.city}, {r.state} · {r.email}
          </div>
        </div>
      ),
    },
    {
      key: "tier",
      header: "Segment",
      render: (r) => <Badge variant="secondary">{r.tier.replace(/_/g, " ")}</Badge>,
    },
    {
      key: "lifetimeValuePaise",
      header: "Lifetime Value (INR)",
      align: "right",
      sortable: true,
      sortValue: (r) => r.lifetimeValuePaise,
      render: (r) => (
        <span className="font-medium">{formatPaise(r.lifetimeValuePaise)}</span>
      ),
    },
    {
      key: "ordersCount",
      header: "Orders",
      align: "right",
      render: (r) => r.ordersCount,
    },
    {
      key: "openTickets",
      header: "Open Tickets",
      align: "right",
      render: (r) => r.openTickets,
    },
    {
      key: "health",
      header: "Account Health",
      render: (r) => <StatusBadge status={r.health} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customer Management"
        description="Inspect Indian B2B and retail accounts, lifetime value in INR, and support risk."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
      />

      {error && <ErrorState description={error} onRetry={loadCustomers} />}

      <DataTable
        data={customers}
        loading={loading}
        columns={columns}
        searchPlaceholder="Search customers by name, city, or email..."
        searchFilter={(r, q) =>
          r.name.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.city.toLowerCase().includes(q)
        }
      />
    </div>
  );
}

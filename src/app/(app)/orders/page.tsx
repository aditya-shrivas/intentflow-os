"use client";

import { useState } from "react";
import { useApiQuery } from "@/hooks/use-api-query";
import { ShoppingCart } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/state-blocks";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateTime, formatPaise } from "@/lib/utils";

interface OrderDTO {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerCity: string;
  totalPaise: number;
  itemsCount: number;
  status: string;
  paymentStatus: string;
  channel: string;
  placedAt: string;
}

export default function OrdersPage() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedOrder, setSelectedOrder] = useState<OrderDTO | null>(null);

  const { data, loading, error, refetch } = useApiQuery<{
    orders: OrderDTO[];
    dataSource: string;
  }>(`/api/orders?status=${encodeURIComponent(statusFilter)}`);
  const orders = data?.orders ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const columns: ColumnDef<OrderDTO>[] = [
    {
      key: "orderNumber",
      header: "Order #",
      sortable: true,
      sortValue: (r) => r.orderNumber,
      render: (r) => <span className="font-mono font-medium">{r.orderNumber}</span>,
    },
    {
      key: "customerName",
      header: "Customer",
      sortable: true,
      sortValue: (r) => r.customerName,
      render: (r) => (
        <div>
          <div className="font-medium">{r.customerName}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {r.customerCity} · {r.customerEmail}
          </div>
        </div>
      ),
    },
    {
      key: "channel",
      header: "Channel",
      render: (r) => (
        <span className="text-[var(--text-secondary)]">
          {r.channel.replace(/_/g, " ")}
        </span>
      ),
    },
    {
      key: "itemsCount",
      header: "Items",
      align: "right",
      sortable: true,
      sortValue: (r) => r.itemsCount,
      render: (r) => r.itemsCount,
    },
    {
      key: "totalPaise",
      header: "Total (INR)",
      align: "right",
      sortable: true,
      sortValue: (r) => r.totalPaise,
      render: (r) => <span className="font-medium">{formatPaise(r.totalPaise)}</span>,
    },
    {
      key: "paymentStatus",
      header: "Payment",
      render: (r) => <StatusBadge status={r.paymentStatus} />,
    },
    {
      key: "status",
      header: "Fulfillment",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "placedAt",
      header: "Placed",
      sortable: true,
      sortValue: (r) => r.placedAt,
      render: (r) => (
        <span className="text-[var(--text-secondary)]">{formatDateTime(r.placedAt)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Orders Management"
        description="Track tenant-isolated Indian customer orders across Web Storefront, B2B Portal, and API Checkout."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
      />

      {error && <ErrorState description={error} onRetry={refetch} />}

      <DataTable
        data={orders}
        loading={loading}
        columns={columns}
        searchPlaceholder="Search by order # or customer..."
        searchFilter={(r, q) =>
          r.orderNumber.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.customerCity.toLowerCase().includes(q)
        }
        onRowClick={(r) => setSelectedOrder(r)}
        filterSlot={
          <Tabs value={statusFilter} onValueChange={setStatusFilter}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="FULFILLED">Fulfilled</TabsTrigger>
              <TabsTrigger value="PROCESSING">Processing</TabsTrigger>
              <TabsTrigger value="PENDING_PAYMENT">Pending Payment</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />

      <Dialog open={!!selectedOrder} onOpenChange={(o) => !o && setSelectedOrder(null)}>
        <DialogContent>
          {selectedOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-[var(--accent-primary)]" />
                  Order {selectedOrder.orderNumber}
                </DialogTitle>
                <DialogDescription>
                  {selectedOrder.customerName} · {selectedOrder.customerCity}
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                  <div className="text-[var(--text-secondary)]">Order Total (incl. GST)</div>
                  <div className="mt-1 text-base font-semibold">
                    {formatPaise(selectedOrder.totalPaise)}
                  </div>
                </div>
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                  <div className="text-[var(--text-secondary)]">Statuses</div>
                  <div className="mt-1 flex gap-1.5 flex-wrap">
                    <StatusBadge status={selectedOrder.status} />
                    <StatusBadge status={selectedOrder.paymentStatus} />
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

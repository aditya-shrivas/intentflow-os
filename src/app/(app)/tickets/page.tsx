"use client";

import { useState } from "react";
import { useApiQuery } from "@/hooks/use-api-query";
import { ShieldAlert, UserCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, type ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/state-blocks";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime } from "@/lib/utils";

interface TicketDTO {
  id: string;
  ticketNumber: string;
  subject: string;
  customerName: string;
  priority: string;
  status: string;
  assignee: string | null;
  slaRemainingHours: number;
  createdAt: string;
}

export default function TicketsPage() {
  const [filterTab, setFilterTab] = useState("all");
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, loading, error, refetch } = useApiQuery<{
    tickets: TicketDTO[];
    dataSource: string;
  }>(`/api/tickets?filter=${encodeURIComponent(filterTab)}`);
  const tickets = data?.tickets ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const handleAssignToMe = async (ticketId: string) => {
    setActionError(null);
    const res = await fetch("/api/tickets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticketId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setActionError(
        data.error || "Forbidden: Support Executive, Manager, or Administrator role required."
      );
      return;
    }
    refetch();
  };

  const columns: ColumnDef<TicketDTO>[] = [
    {
      key: "ticketNumber",
      header: "Ticket",
      render: (r) => (
        <div>
          <div className="font-mono font-medium">{r.ticketNumber}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {formatDateTime(r.createdAt)}
          </div>
        </div>
      ),
    },
    {
      key: "subject",
      header: "Subject & Customer",
      render: (r) => (
        <div>
          <div className="font-medium">{r.subject}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">{r.customerName}</div>
        </div>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (r) => <StatusBadge status={r.priority} />,
    },
    {
      key: "slaRemainingHours",
      header: "SLA Remaining",
      align: "right",
      render: (r) => (
        <span className={r.slaRemainingHours <= 4 ? "text-red-400 font-medium" : ""}>
          {r.slaRemainingHours}h
        </span>
      ),
    },
    {
      key: "assignee",
      header: "Assignee",
      render: (r) =>
        r.assignee ? (
          <span>{r.assignee}</span>
        ) : (
          <span className="text-amber-400">Unassigned</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      render: (r) =>
        !r.assignee ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px]"
            onClick={() => handleAssignToMe(r.id)}
          >
            <UserCheck className="h-3 w-3" />
            Assign Me
          </Button>
        ) : (
          <span className="text-[11px] text-[var(--text-secondary)]">Assigned</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Support Ticket Management"
        description="Server-backed SLA queue with Support Executive / Manager / Administrator RBAC enforcement on ticket assignment."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
      />

      {actionError && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {error && <ErrorState description={error} onRetry={refetch} />}

      <DataTable
        data={tickets}
        loading={loading}
        columns={columns}
        searchPlaceholder="Search ticket #, subject, or customer..."
        searchFilter={(r, q) =>
          r.ticketNumber.toLowerCase().includes(q) ||
          r.subject.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q)
        }
        filterSlot={
          <Tabs value={filterTab} onValueChange={setFilterTab}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="unassigned">Unassigned</TabsTrigger>
              <TabsTrigger value="OPEN">Open</TabsTrigger>
              <TabsTrigger value="RESOLVED">Resolved</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
    </div>
  );
}

"use client";

import Link from "next/link";
import { useApiQuery } from "@/hooks/use-api-query";
import { Bell, CheckCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardSkeleton, ErrorState } from "@/components/shared/state-blocks";
import { formatDateTime } from "@/lib/utils";

interface NotificationDTO {
  id: string;
  title: string;
  description: string;
  severity: string;
  href: string;
  read: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const {
    data,
    loading,
    error,
    refetch: loadNotifications,
    setData,
  } = useApiQuery<{ notifications: NotificationDTO[]; dataSource: string }>(
    "/api/notifications"
  );
  const items = data?.notifications ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const markAllRead = async () => {
    const res = await fetch("/api/notifications", { method: "PATCH" });
    if (res.ok) {
      const updated = await res.json();
      setData(updated);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications Center"
        description="Operational alerts for PO approvals, stockout warnings, policy blocks, and verified reports."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
        actions={
          <Button size="sm" variant="outline" onClick={markAllRead}>
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </Button>
        }
      />

      {error && <ErrorState description={error} onRetry={loadNotifications} />}

      {loading ? (
        <div className="space-y-2.5">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <Card
              key={n.id}
              className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Bell className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span className="text-xs font-semibold">{n.title}</span>
                  {!n.read && <Badge variant="default">New</Badge>}
                  <Badge
                    variant={
                      n.severity === "ERROR"
                        ? "error"
                        : n.severity === "WARNING"
                        ? "warning"
                        : n.severity === "SUCCESS"
                        ? "success"
                        : "secondary"
                    }
                  >
                    {n.severity.toLowerCase()}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{n.description}</p>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {formatDateTime(n.createdAt)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const res = await fetch("/api/notifications", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        notificationId: n.id,
                        read: !n.read,
                      }),
                    });
                    if (res.ok) {
                      setData(await res.json());
                    }
                  }}
                >
                  {n.read ? "Mark Unread" : "Mark Read"}
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link href={n.href}>Open Module</Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

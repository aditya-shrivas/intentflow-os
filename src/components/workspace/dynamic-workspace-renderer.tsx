"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart as ReBarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart as ReLineChart,
  Pie,
  PieChart as RePieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Filter,
  GitBranch,
  Layers,
  Minus,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Truck,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime } from "@/lib/utils";
import type {
  DynamicWorkspaceSpec,
  WorkspaceWidgetDescriptor,
} from "@/lib/workspace/component-registry";

export interface DynamicWorkspaceHandlers {
  onFilterChange: (key: string, value: string | number | null) => void;
  onSelectRecord: (recordId: string) => void;
  onDecideApproval: (
    approvalId: string,
    decision: "APPROVE" | "REJECT",
    notes?: string
  ) => Promise<void>;
  onAssignTicket: (ticketId: string, assigneeUserId?: string) => Promise<void>;
  onResumeWorkflow?: (workflowId: string) => Promise<void>;
  onCancelWorkflow?: (workflowId: string) => Promise<void>;
  onRefresh: () => void;
  busyActionId?: string | null;
}

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatCellValue(val: unknown, format: string): string {
  if (val === null || val === undefined || val === "") return "—";
  if (format === "currency_paise" && typeof val === "number") {
    return formatPaise(val);
  }
  if (format === "date" && typeof val === "string") {
    return formatDateTime(val);
  }
  if (format === "number" && typeof val === "number") {
    return val.toLocaleString("en-IN");
  }
  return String(val);
}

function WidgetBox({
  widget,
  handlers,
  selectedRecordId,
}: {
  widget: WorkspaceWidgetDescriptor;
  handlers: DynamicWorkspaceHandlers;
  selectedRecordId: string | null;
}) {
  const router = useRouter();
  const [approvalNotes, setApprovalNotes] = useState("");
  const p = widget.props;

  const spanClass =
    widget.colSpan === 4
      ? "md:col-span-4"
      : widget.colSpan === 3
      ? "md:col-span-3"
      : widget.colSpan === 2
      ? "md:col-span-2"
      : "";

  switch (widget.componentType) {
    case "MetricCard": {
      const tone = String(p.tone ?? "default");
      const trend = String(p.trend ?? "flat");
      const toneClass =
        tone === "rose"
          ? "border-rose-500/30"
          : tone === "emerald"
          ? "border-emerald-500/30"
          : tone === "amber"
          ? "border-amber-500/30"
          : tone === "indigo"
          ? "border-indigo-500/30"
          : "";
      return (
        <Card className={`${spanClass} ${toneClass}`}>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{String(p.title)}</CardDescription>
            <CardTitle className="text-xl font-semibold tracking-tight">
              {String(p.value)}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
            <span className="truncate">{p.subtitle ? String(p.subtitle) : "Live"}</span>
            {p.delta ? (
              <span className="inline-flex items-center gap-0.5 font-medium text-[var(--text-primary)] shrink-0">
                {trend === "up" ? (
                  <ArrowUpRight className="h-3 w-3 text-emerald-400" />
                ) : trend === "down" ? (
                  <ArrowDownRight className="h-3 w-3 text-rose-400" />
                ) : (
                  <Minus className="h-3 w-3 text-slate-400" />
                )}
                {String(p.delta)}
              </span>
            ) : null}
          </CardContent>
        </Card>
      );
    }

    case "FilterPanel": {
      const filters =
        (p.filters as Array<{
          key: string;
          label: string;
          type: "select" | "number" | "text";
          value: string | number | null;
          options?: Array<{ label: string; value: string }>;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Filter className="h-4 w-4 text-[var(--accent-primary)]" />
              {String(p.title)}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {filters.map((f) => (
              <div key={f.key} className="space-y-1">
                <label className="text-[11px] text-[var(--text-secondary)]">
                  {f.label}
                </label>
                {f.type === "select" && f.options ? (
                  <select
                    value={f.value === null ? "" : String(f.value)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const asNum =
                        f.key === "windowDays" || f.key === "maxDaysUntilStockout"
                          ? Number(raw)
                          : raw;
                      handlers.onFilterChange(f.key, asNum);
                    }}
                    className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    {f.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    type={f.type === "number" ? "number" : "text"}
                    defaultValue={f.value === null ? "" : String(f.value)}
                    onBlur={(e) =>
                      handlers.onFilterChange(
                        f.key,
                        f.type === "number"
                          ? Number(e.target.value) || 0
                          : e.target.value
                      )
                    }
                    className="h-8 text-xs"
                  />
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      );
    }

    case "ActionPanel": {
      const actions =
        (p.actions as Array<{
          id: string;
          label: string;
          description: string;
          kind: string;
          route?: string;
          reportId?: string;
          format?: "csv" | "json";
          ticketId?: string;
          assigneeUserId?: string;
          disabled?: boolean;
          disabledReason?: string;
          tone?: string;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
              {String(p.title)}
            </CardTitle>
            {p.subtitle ? (
              <CardDescription className="text-xs">{String(p.subtitle)}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {actions.map((act) => (
                <Button
                  key={act.id}
                  size="sm"
                  variant={act.tone === "primary" ? "default" : "outline"}
                  disabled={act.disabled || handlers.busyActionId === act.id}
                  title={act.disabledReason ?? act.description}
                  onClick={async () => {
                    if (act.kind === "navigate" && act.route) {
                      router.push(act.route);
                    } else if (act.kind === "assign_ticket" && act.ticketId) {
                      await handlers.onAssignTicket(act.ticketId, act.assigneeUserId);
                    } else if (act.kind === "refresh") {
                      handlers.onRefresh();
                    } else if (act.kind === "export_report" && act.reportId) {
                      const res = await fetch("/api/reports");
                      const data = await res.json().catch(() => ({}));
                      const found = (data.reports ?? []).find(
                        (r: { id: string }) => r.id === act.reportId
                      );
                      if (found) {
                        if (act.format === "csv") {
                          const csv = `reportNumber,title,category,verified,summary\n"${found.reportNumber}","${found.title}","${found.category}",${found.verified},"${String(found.summary ?? "").replace(/"/g, '""')}"`;
                          downloadBlob(`${found.reportNumber}.csv`, csv, "text/csv");
                        } else {
                          downloadBlob(
                            `${found.reportNumber}.json`,
                            JSON.stringify(found, null, 2),
                            "application/json"
                          );
                        }
                      }
                    }
                  }}
                >
                  {act.kind === "export_report" ? (
                    <Download className="h-3.5 w-3.5" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5" />
                  )}
                  {act.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      );
    }

    case "BarChart": {
      const data = (p.data as Array<Record<string, unknown>>) ?? [];
      const bars =
        (p.bars as Array<{ dataKey: string; label: string; color: string }>) ?? [];
      const xKey = String(p.xKey ?? "name");
      const valFmt = String(p.valueFormat ?? "number");
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{String(p.title)}</CardTitle>
            {p.subtitle ? (
              <CardDescription className="text-xs">{String(p.subtitle)}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="h-56">
            {data.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
                No chart records in selected range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ReBarChart data={data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#263244" />
                  <XAxis dataKey={xKey} tick={{ fill: "#94A3B8", fontSize: 11 }} />
                  <YAxis
                    tick={{ fill: "#94A3B8", fontSize: 11 }}
                    tickFormatter={(v) =>
                      valFmt === "currency_paise"
                        ? `₹${Math.round(Number(v) / 100)}`
                        : String(v)
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111827",
                      borderColor: "#263244",
                      fontSize: "12px",
                    }}
                    formatter={(val) =>
                      valFmt === "currency_paise"
                        ? formatPaise(Number(val))
                        : String(val)
                    }
                  />
                  {bars.map((b) => (
                    <Bar
                      key={b.dataKey}
                      dataKey={b.dataKey}
                      name={b.label}
                      fill={b.color || "#6366F1"}
                      radius={[4, 4, 0, 0]}
                    />
                  ))}
                </ReBarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      );
    }

    case "LineChart": {
      const data = (p.data as Array<Record<string, unknown>>) ?? [];
      const lines =
        (p.lines as Array<{ dataKey: string; label: string; color: string }>) ?? [];
      const xKey = String(p.xKey ?? "date");
      const valFmt = String(p.valueFormat ?? "number");
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{String(p.title)}</CardTitle>
            {p.subtitle ? (
              <CardDescription className="text-xs">{String(p.subtitle)}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ReLineChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263244" />
                <XAxis dataKey={xKey} tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <YAxis
                  tick={{ fill: "#94A3B8", fontSize: 11 }}
                  tickFormatter={(v) =>
                    valFmt === "currency_paise"
                      ? `₹${Math.round(Number(v) / 100)}`
                      : String(v)
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#111827",
                    borderColor: "#263244",
                    fontSize: "12px",
                  }}
                  formatter={(val) =>
                    valFmt === "currency_paise"
                      ? formatPaise(Number(val))
                      : String(val)
                  }
                />
                {lines.map((ln) => (
                  <Line
                    key={ln.dataKey}
                    type="monotone"
                    dataKey={ln.dataKey}
                    name={ln.label}
                    stroke={ln.color || "#8B5CF6"}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                ))}
              </ReLineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      );
    }

    case "PieChart": {
      const data =
        (p.data as Array<{ name: string; value: number; color?: string }>) ?? [];
      const fallbackColors = ["#6366F1", "#8B5CF6", "#F59E0B", "#10B981", "#EC4899"];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{String(p.title)}</CardTitle>
            {p.subtitle ? (
              <CardDescription className="text-xs">{String(p.subtitle)}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="h-56">
            {data.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
                No distribution data available.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <RePieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={42}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {data.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={entry.color ?? fallbackColors[idx % fallbackColors.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111827",
                      borderColor: "#263244",
                      fontSize: "12px",
                    }}
                  />
                </RePieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      );
    }

    case "DataTable": {
      const columns =
        (p.columns as Array<{
          key: string;
          label: string;
          align: "left" | "right" | "center";
          format: string;
        }>) ?? [];
      const rows = (p.rows as Array<Record<string, unknown>>) ?? [];
      const maxRows = Number(p.maxRows ?? 15);
      const rowIdKey = String(p.rowIdKey ?? "id");
      const selectable = Boolean(p.selectable);
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{String(p.title)}</CardTitle>
            {p.description ? (
              <CardDescription className="text-xs">
                {String(p.description)}
              </CardDescription>
            ) : null}
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <div className="rounded border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
                {String(p.emptyMessage ?? "No matching records.")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {columns.map((c) => (
                        <th
                          key={c.key}
                          className={`py-2 px-2 font-medium ${
                            c.align === "right"
                              ? "text-right"
                              : c.align === "center"
                              ? "text-center"
                              : "text-left"
                          }`}
                        >
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, maxRows).map((r, idx) => {
                      const rid = String(r[rowIdKey] ?? idx);
                      const isSel = selectedRecordId === rid;
                      return (
                        <tr
                          key={rid}
                          onClick={() => selectable && handlers.onSelectRecord(rid)}
                          className={`border-b border-[var(--border-subtle)]/60 ${
                            selectable ? "cursor-pointer hover:bg-indigo-500/10" : ""
                          } ${isSel ? "bg-indigo-500/15" : ""}`}
                        >
                          {columns.map((c) => (
                            <td
                              key={c.key}
                              className={`py-2 px-2 ${
                                c.align === "right"
                                  ? "text-right font-mono"
                                  : c.align === "center"
                                  ? "text-center"
                                  : "text-left"
                              }`}
                            >
                              {c.format === "badge" ? (
                                <StatusBadge status={String(r[c.key] ?? "UNKNOWN")} />
                              ) : (
                                formatCellValue(r[c.key], c.format)
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      );
    }

    case "TransactionInspector": {
      const txs =
        (p.transactions as Array<{
          id: string;
          transactionRef: string;
          orderNumber: string;
          customerName: string;
          gateway: string;
          methodLabel: string;
          amountPaise: number;
          status: string;
          failureCode: string | null;
          failureReason: string | null;
          attemptedAt: string;
        }>) ?? [];
      const activeId =
        selectedRecordId && txs.some((t) => t.id === selectedRecordId)
          ? selectedRecordId
          : (p.selectedTransactionId as string | null) ?? txs[0]?.id ?? null;
      const tx = txs.find((t) => t.id === activeId) ?? txs[0] ?? null;
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{String(p.title)}</CardTitle>
            {p.subtitle ? (
              <CardDescription className="text-xs">{String(p.subtitle)}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="text-xs space-y-2.5">
            {!tx ? (
              <p className="text-[var(--text-secondary)]">No transaction selected.</p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-[var(--accent-primary)]">
                    {tx.transactionRef}
                  </span>
                  <StatusBadge status={tx.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">Customer</div>
                    <div className="font-medium truncate">{tx.customerName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">Amount</div>
                    <div className="font-mono font-semibold">{formatPaise(tx.amountPaise)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">Gateway</div>
                    <div>{tx.gateway} ({tx.methodLabel})</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">Order Ref</div>
                    <div className="font-mono">{tx.orderNumber}</div>
                  </div>
                </div>
                <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2.5">
                  <div className="text-[10px] uppercase text-rose-300 font-semibold">
                    {tx.failureCode ?? "NO_ERROR"}
                  </div>
                  <div className="text-rose-200 mt-0.5">
                    {tx.failureReason ?? "Successful settlement."}
                  </div>
                </div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  Attempted {formatDateTime(tx.attemptedAt)}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      );
    }

    case "InventoryForecast": {
      const items =
        (p.items as Array<{
          productId: string;
          sku: string;
          name: string;
          stockOnHand: number;
          dailyRunRate: number;
          daysUntilStockout: number;
          recommendedReorderQty: number;
          estimatedReorderCostPaise: number;
          preferredSupplierName: string;
          status: string;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Package className="h-4 w-4 text-amber-400" />
              {String(p.title)}
            </CardTitle>
            {p.subtitle ? (
              <CardDescription className="text-xs">{String(p.subtitle)}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2 px-2 text-left">SKU / Product</th>
                  <th className="py-2 px-2 text-right">Stock</th>
                  <th className="py-2 px-2 text-right">Velocity/d</th>
                  <th className="py-2 px-2 text-right">Days Left</th>
                  <th className="py-2 px-2 text-right">Reorder Qty</th>
                  <th className="py-2 px-2 text-right">Est. PO Cost</th>
                  <th className="py-2 px-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {items.slice(0, 12).map((item) => (
                  <tr key={item.productId} className="border-b border-[var(--border-subtle)]/60">
                    <td className="py-2 px-2">
                      <div className="font-mono text-[11px] text-[var(--accent-primary)]">
                        {item.sku}
                      </div>
                      <div className="text-[11px] truncate max-w-[190px]">{item.name}</div>
                    </td>
                    <td className="py-2 px-2 text-right font-mono">{item.stockOnHand}</td>
                    <td className="py-2 px-2 text-right font-mono">{item.dailyRunRate.toFixed(1)}</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-amber-300">
                      {item.daysUntilStockout}d
                    </td>
                    <td className="py-2 px-2 text-right font-mono">{item.recommendedReorderQty}</td>
                    <td className="py-2 px-2 text-right font-mono">
                      {formatPaise(item.estimatedReorderCostPaise)}
                    </td>
                    <td className="py-2 px-2">
                      <StatusBadge status={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      );
    }

    case "SupplierComparison": {
      const suppliers =
        (p.suppliers as Array<{
          id: string;
          code: string;
          name: string;
          city: string;
          leadTimeDays: number;
          reliabilityPct: number;
          avgDiscountPct: number;
          preferred: boolean;
          comparisonScore: number;
        }>) ?? [];
      const recId = p.recommendedSupplierId as string | null | undefined;
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Truck className="h-4 w-4 text-emerald-400" />
              {String(p.title)}
            </CardTitle>
            {p.subtitle ? (
              <CardDescription className="text-xs">{String(p.subtitle)}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {suppliers.map((sup) => (
              <div
                key={sup.id}
                className={`flex items-center justify-between rounded border p-2.5 ${
                  recId === sup.id
                    ? "border-emerald-500/50 bg-emerald-500/10"
                    : "border-[var(--border-subtle)] bg-[var(--bg-main)]"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 font-medium">
                    <span>{sup.name}</span>
                    {recId === sup.id && <Badge variant="default">Selected</Badge>}
                    {sup.preferred && <Badge variant="secondary">Preferred</Badge>}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {sup.city} • Lead {sup.leadTimeDays}d • Reliability {sup.reliabilityPct}% • Discount {sup.avgDiscountPct}%
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-semibold text-indigo-300">
                    {sup.comparisonScore}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Score</div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      );
    }

    case "ReportPreview": {
      const report = p.report as {
        id: string;
        reportNumber: string;
        title: string;
        category: string;
        summary: string;
        verified: boolean;
        createdAt: string;
      } | null;
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span>{String(p.title)}</span>
              {report && (
                <Badge variant={report.verified ? "default" : "secondary"}>
                  {report.verified ? "Verified" : "Unverified"}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {!report ? (
              <p className="text-[var(--text-secondary)]">
                No persisted report linked yet. Run the workflow to generate an audited report.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[var(--accent-primary)]">
                    {report.reportNumber}
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {formatDateTime(report.createdAt)}
                  </span>
                </div>
                <div className="font-semibold text-[var(--text-primary)]">{report.title}</div>
                <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 leading-relaxed text-[var(--text-secondary)]">
                  {report.summary}
                </p>
                {p.exportable !== false && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        downloadBlob(
                          `${report.reportNumber}.csv`,
                          `reportNumber,title,category,verified,summary\n"${report.reportNumber}","${report.title}","${report.category}",${report.verified},"${report.summary.replace(/"/g, '""')}"`,
                          "text/csv"
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        downloadBlob(
                          `${report.reportNumber}.json`,
                          JSON.stringify(report, null, 2),
                          "application/json"
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export JSON
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      );
    }

    case "ApprovalPanel": {
      const canDecide = Boolean(p.canDecide);
      const po = p.purchaseOrderSummary as {
        id: string;
        poNumber: string;
        supplierName: string;
        itemsSummary: string;
        totalPaise: number;
        status: string;
        simulatedNotice: string;
      } | null;
      const approvals =
        (p.approvals as Array<{
          id: string;
          actionKey: string;
          resourceRef: string;
          riskTier: string;
          status: string;
          whatIfSummary: string;
          estimatedCostPaise: number | null;
          requestedByName: string;
          decidedByName: string | null;
          parameterHash: string | null;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              {String(p.title)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {po && (
              <div className="rounded border border-indigo-500/30 bg-indigo-500/10 p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-indigo-300">
                    {po.poNumber} · {po.supplierName}
                  </span>
                  <StatusBadge status={po.status} />
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Items: {po.itemsSummary}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono font-semibold">
                    Total: {formatPaise(po.totalPaise)}
                  </span>
                  <span className="text-[10px] text-amber-300">{po.simulatedNotice}</span>
                </div>
              </div>
            )}

            {approvals.length === 0 ? (
              <p className="text-[var(--text-secondary)]">No queued approval records.</p>
            ) : (
              approvals.map((apr) => (
                <div
                  key={apr.id}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold">{apr.actionKey}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary">{apr.riskTier}</Badge>
                      <StatusBadge status={apr.status} />
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {apr.whatIfSummary}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)]">
                    <span>Requested by {apr.requestedByName}</span>
                    {apr.parameterHash && (
                      <span className="font-mono">
                        Hash {apr.parameterHash.slice(0, 10)}
                      </span>
                    )}
                  </div>
                  {apr.status === "PENDING" && canDecide && (
                    <div className="space-y-2 pt-1 border-t border-[var(--border-subtle)]/60">
                      <Input
                        value={approvalNotes}
                        onChange={(e) => setApprovalNotes(e.target.value)}
                        placeholder="Decision note (optional)..."
                        className="h-7 text-xs"
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          disabled={handlers.busyActionId === apr.id}
                          onClick={() =>
                            handlers.onDecideApproval(
                              apr.id,
                              "APPROVE",
                              approvalNotes || undefined
                            )
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve &amp; Resume
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={handlers.busyActionId === apr.id}
                          onClick={() =>
                            handlers.onDecideApproval(
                              apr.id,
                              "REJECT",
                              approvalNotes || undefined
                            )
                          }
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  )}
                  {apr.status === "PENDING" && !canDecide && (
                    <div className="text-[11px] text-amber-300">
                      Awaiting Manager or Administrator authorization.
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      );
    }

    case "WorkflowGraph": {
      const steps =
        (p.steps as Array<{
          stepKey: string;
          label: string;
          actionKey: string;
          status: string;
          riskLevel: string;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[var(--accent-primary)]" />
                {String(p.title)} ({String(p.code)})
              </span>
              <StatusBadge status={String(p.status)} />
            </CardTitle>
            <CardDescription className="text-xs">
              Optimized {String(p.originalStepCount)} -&gt; {String(p.optimizedStepCount)} steps
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {steps.map((s) => (
              <div
                key={s.stepKey}
                className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-1.5"
              >
                <div>
                  <div className="font-medium">{s.label}</div>
                  <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                    {s.actionKey}
                  </div>
                </div>
                <StatusBadge status={s.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      );
    }

    case "AuditTimeline": {
      const events =
        (p.events as Array<{
          id: string;
          timestamp: string;
          level: string;
          actor: string;
          action: string;
          detail: string;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Clock className="h-4 w-4 text-[var(--accent-primary)]" />
              {String(p.title)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {events.length === 0 ? (
              <p className="text-[var(--text-secondary)]">No timeline entries yet.</p>
            ) : (
              events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2"
                >
                  <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                    <span className="font-mono text-indigo-300">{ev.action}</span>
                    <span>{formatDateTime(ev.timestamp)}</span>
                  </div>
                  <div className="mt-0.5 text-[var(--text-primary)]">{ev.detail}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    Actor: {ev.actor}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      );
    }

    case "NotificationPanel": {
      const notifications =
        (p.notifications as Array<{
          id: string;
          title: string;
          message: string;
          department?: string | null;
          severity: string;
          isRead: boolean;
          createdAt: string;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Bell className="h-4 w-4 text-amber-400" />
              {String(p.title)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {notifications.length === 0 ? (
              <p className="text-[var(--text-secondary)]">No tenant notifications.</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{n.title}</span>
                    <Badge variant="secondary">{n.department ?? n.severity}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{n.message}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      );
    }

    case "VerificationPanel": {
      const checks =
        (p.checks as Array<{
          stepKey: string;
          assertionName: string;
          status: string;
          message: string;
        }>) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                {String(p.title)}
              </span>
              <Badge variant={p.overallVerified ? "default" : "secondary"}>
                {p.overallVerified ? "ALL VERIFIED" : "PARTIAL / PENDING"}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {checks.length === 0 ? (
              <p className="text-[var(--text-secondary)]">No verification records yet.</p>
            ) : (
              checks.map((c, idx) => (
                <div
                  key={`${c.stepKey}_${idx}`}
                  className="flex items-start justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2"
                >
                  <div>
                    <div className="font-mono text-[11px]">{c.assertionName}</div>
                    <div className="text-[var(--text-secondary)]">{c.message}</div>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      );
    }

    case "OptimizationSummary": {
      const removed =
        (p.removedSteps as Array<{
          stepKey: string;
          actionId: string;
          reason: string;
        }>) ?? [];
      const groups = (p.parallelGroups as string[][]) ?? [];
      return (
        <Card className={spanClass}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Layers className="h-4 w-4 text-[var(--accent-primary)]" />
              {String(p.title)}
            </CardTitle>
            <CardDescription className="text-xs font-mono">
              {String(p.algorithm)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
              <div>
                <div className="text-[10px] text-[var(--text-secondary)]">Steps</div>
                <div className="font-semibold">
                  {String(p.originalSteps)} -&gt; {String(p.optimizedSteps)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-secondary)]">Cost Units</div>
                <div className="font-semibold text-emerald-400">
                  {String(p.originalCost)} -&gt; {String(p.optimizedCost)}
                </div>
              </div>
            </div>
            {removed.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] uppercase text-[var(--text-secondary)]">
                  Pruned Redundant Steps
                </div>
                {removed.map((r) => (
                  <div key={r.stepKey} className="text-[11px] text-[var(--text-secondary)]">
                    • <code className="text-[var(--text-primary)]">{r.actionId}</code>:{" "}
                    {r.reason}
                  </div>
                ))}
              </div>
            )}
            <div className="text-[10px] text-[var(--text-secondary)]">
              Parallel stages: {groups.map((g) => `[${g.join(", ")}]`).join(" -> ")}
            </div>
          </CardContent>
        </Card>
      );
    }

    default:
      return (
        <Card className="border-red-500/40 bg-red-500/5">
          <CardContent className="pt-4 text-xs text-red-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Blocked unregistered component.
          </CardContent>
        </Card>
      );
  }
}

export function DynamicWorkspaceRenderer({
  spec,
  handlers,
  selectedRecordId,
}: {
  spec: DynamicWorkspaceSpec;
  handlers: DynamicWorkspaceHandlers;
  selectedRecordId: string | null;
}) {
  return (
    <div className="space-y-6">
      {/* Workspace Status Banner */}
      <Card
        className={
          spec.summaryBanner.status === "awaiting_approval"
            ? "border-amber-500/40 bg-amber-500/10"
            : spec.summaryBanner.status === "verified"
            ? "border-emerald-500/40 bg-emerald-500/10"
            : "border-indigo-500/30 bg-indigo-500/10"
        }
      >
        <CardContent className="pt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="default">{spec.summaryBanner.label}</Badge>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                {spec.workspaceType} · {spec.timezone}
              </span>
            </div>
            <p className="text-[var(--text-primary)]">{spec.summaryBanner.message}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {spec.recoveryStatus?.canResume && handlers.onResumeWorkflow && (
              <Button
                size="sm"
                onClick={() => handlers.onResumeWorkflow!(spec.recoveryStatus!.workflowId)}
                disabled={handlers.busyActionId === "resume_wf"}
              >
                Resume Workflow
              </Button>
            )}
            {spec.recoveryStatus?.canCancel && handlers.onCancelWorkflow && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => handlers.onCancelWorkflow!(spec.recoveryStatus!.workflowId)}
                disabled={handlers.busyActionId === "cancel_wf"}
              >
                Cancel Workflow
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={handlers.onRefresh}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh State
            </Button>
          </div>
        </CardContent>
        {spec.recoveryStatus &&
          (spec.recoveryStatus.recoveryHistory.length > 0 ||
            spec.recoveryStatus.checkpointReusedSteps.length > 0 ||
            spec.recoveryStatus.requiredIntervention) && (
            <div className="border-t border-[var(--border-subtle)]/60 px-6 py-2.5 text-[11px] space-y-1">
              <div className="flex flex-wrap gap-3 text-[var(--text-secondary)]">
                <span>
                  Completed: <strong>{spec.recoveryStatus.completedCount}</strong>
                </span>
                <span>
                  Pending/Unfinished: <strong>{spec.recoveryStatus.pendingCount}</strong>
                </span>
                {spec.recoveryStatus.checkpointReusedSteps.length > 0 && (
                  <span className="text-indigo-300">
                    Checkpoints Reused: {spec.recoveryStatus.checkpointReusedSteps.join(", ")}
                  </span>
                )}
              </div>
              {spec.recoveryStatus.requiredIntervention && (
                <div className="text-amber-300 font-medium">
                  Intervention: {spec.recoveryStatus.requiredIntervention}
                </div>
              )}
              {spec.recoveryStatus.recoveryHistory.map((r) => (
                <div key={r.id} className="font-mono text-emerald-300">
                  [{r.classification}] {r.strategy}
                  {r.fallbackAction ? ` -> ${r.fallbackAction}` : ""}: {r.message}
                </div>
              ))}
            </div>
          )}
      </Card>

      {/* Validated Declarative Sections */}
      {spec.sections.map((section) => {
        const gridCols =
          section.columns === 4
            ? "md:grid-cols-4"
            : section.columns === 3
            ? "md:grid-cols-3"
            : section.columns === 2
            ? "md:grid-cols-2"
            : "md:grid-cols-1";

        return (
          <section key={section.id} className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {section.title}
            </h2>
            <div className={`grid gap-4 grid-cols-1 ${gridCols}`}>
              {section.widgets.map((w) => (
                <WidgetBox
                  key={w.id}
                  widget={w}
                  handlers={handlers}
                  selectedRecordId={selectedRecordId}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

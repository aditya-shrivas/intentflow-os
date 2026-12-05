"use client";

import { useState } from "react";
import { useApiQuery } from "@/hooks/use-api-query";
import { CheckCircle2, Download, FileBarChart2, Plus, ShieldCheck } from "lucide-react";
import { buildReportCsv, buildReportPdfBytes } from "@/lib/reports/export-utils";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardSkeleton, ErrorState } from "@/components/shared/state-blocks";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateTime } from "@/lib/utils";

interface ReportItem {
  id: string;
  reportNumber: string;
  title: string;
  category: string;
  summary: string;
  generatedBy: string;
  workflowId: string | null;
  verified: boolean;
  createdAt: string;
}

export default function ReportsPage() {
  const [selectedReport, setSelectedReport] = useState<ReportItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    data,
    loading,
    error,
    refetch: loadReports,
  } = useApiQuery<{ reports: ReportItem[]; dataSource: string }>("/api/reports");
  const reports = data?.reports ?? [];
  const dataSource = data?.dataSource ?? "local-seeded-fallback";

  const handleGeneratePaymentAudit = async () => {
    setCreating(true);
    setActionError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ windowDays: 7 }),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(resData.error || "Permission denied for generating report.");
        return;
      }
      loadReports();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Verified Operational Reports"
        description="Persistent INR analytical reports generated from tenant-scoped database queries."
        phaseBadge={dataSource === "database" ? "PostgreSQL · Live" : "Seeded API Store"}
        actions={
          <Button size="sm" onClick={handleGeneratePaymentAudit} disabled={creating}>
            <Plus className="h-3.5 w-3.5" />
            {creating ? "Generating..." : "New 7d Payment Report"}
          </Button>
        }
      />

      {(error || actionError) && (
        <ErrorState
          description={actionError || error || "Failed to load reports"}
          onRetry={loadReports}
        />
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {reports.map((report) => (
            <Card key={report.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="default" className="font-mono text-[10px]">
                    {report.reportNumber}
                  </Badge>
                  {report.verified && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  )}
                </div>
                <CardTitle className="pt-2">{report.title}</CardTitle>
                <CardDescription>
                  {report.category.replace(/_/g, " ")} · {formatDateTime(report.createdAt)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {report.summary}
                </p>
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  <span className="text-[11px] text-[var(--text-secondary)] truncate max-w-[160px]">
                    {report.generatedBy}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedReport(report)}
                  >
                    Inspect Report
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!selectedReport} onOpenChange={(o) => !o && setSelectedReport(null)}>
        <DialogContent>
          {selectedReport && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <FileBarChart2 className="h-4 w-4 text-[var(--accent-primary)]" />
                  {selectedReport.reportNumber}: {selectedReport.title}
                </DialogTitle>
                <DialogDescription>
                  Generated by {selectedReport.generatedBy}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 leading-relaxed">
                  {selectedReport.summary}
                </div>
                <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-300">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>
                    Persisted report summary backed by tenant-isolated payment records.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const csv = buildReportCsv(selectedReport);
                      const blob = new Blob([csv], { type: "text/csv" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${selectedReport.reportNumber}.csv`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const pdfBytes = buildReportPdfBytes(selectedReport);
                      const ab = pdfBytes.buffer.slice(
                        pdfBytes.byteOffset,
                        pdfBytes.byteOffset + pdfBytes.byteLength
                      ) as ArrayBuffer;
                      const blob = new Blob([ab], { type: "application/pdf" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${selectedReport.reportNumber}.pdf`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export PDF
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

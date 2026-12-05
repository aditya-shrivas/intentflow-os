import { z } from "zod";
import { hasPermission, type AuthContext, type Permission } from "@/lib/auth/rbac";

export const TRUSTED_COMPONENT_TYPES = [
  "MetricCard",
  "DataTable",
  "BarChart",
  "LineChart",
  "PieChart",
  "TransactionInspector",
  "InventoryForecast",
  "SupplierComparison",
  "ReportPreview",
  "ApprovalPanel",
  "WorkflowGraph",
  "AuditTimeline",
  "ActionPanel",
  "NotificationPanel",
  "FilterPanel",
  "VerificationPanel",
  "OptimizationSummary",
] as const;

export type TrustedComponentType = (typeof TRUSTED_COMPONENT_TYPES)[number];

export function hasUnsafeTextOrUrl(val: unknown): boolean {
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    if (
      trimmed.startsWith("javascript:") ||
      trimmed.startsWith("data:text/html") ||
      /<script\b/i.test(val) ||
      /\bon(click|load|error|mouseover)\s*=/i.test(val)
    ) {
      return true;
    }
    // Reject external HTTP/HTTPS URLs inside dynamic widget props/routes
    if (
      (trimmed.startsWith("http://") || trimmed.startsWith("https://")) &&
      !trimmed.startsWith("https://localhost")
    ) {
      return true;
    }
    return false;
  }
  if (Array.isArray(val)) {
    return val.some((item) => hasUnsafeTextOrUrl(item));
  }
  if (val && typeof val === "object") {
    return Object.values(val).some((v) => hasUnsafeTextOrUrl(v));
  }
  return false;
}

const BaseDataBindingSchema = z.object({
  dataSourceKey: z.string().min(1).max(80),
});

export const MetricCardPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(80),
  value: z.string().min(1).max(60),
  subtitle: z.string().max(140).optional(),
  delta: z.string().max(40).optional(),
  trend: z.enum(["up", "down", "flat"]).default("flat"),
  tone: z
    .enum(["default", "indigo", "emerald", "amber", "rose"])
    .default("default"),
});

export const DataTablePropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  description: z.string().max(200).optional(),
  rowIdKey: z.string().default("id"),
  selectable: z.boolean().default(false),
  maxRows: z.number().int().min(1).max(100).default(25),
  emptyMessage: z.string().default("No records match the active filter."),
  columns: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        align: z.enum(["left", "right", "center"]).default("left"),
        format: z
          .enum(["text", "currency_paise", "date", "badge", "number"])
          .default("text"),
      })
    )
    .min(1),
  rows: z.array(z.record(z.string(), z.unknown())),
});

export const BarChartPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).optional(),
  xKey: z.string().min(1),
  valueFormat: z.enum(["currency_paise", "number", "percent"]).default("number"),
  bars: z
    .array(
      z.object({
        dataKey: z.string().min(1),
        label: z.string().min(1),
        color: z.string().default("#6366F1"),
      })
    )
    .min(1),
  data: z.array(z.record(z.string(), z.unknown())),
});

export const LineChartPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).optional(),
  xKey: z.string().min(1),
  valueFormat: z.enum(["currency_paise", "number", "percent"]).default("number"),
  lines: z
    .array(
      z.object({
        dataKey: z.string().min(1),
        label: z.string().min(1),
        color: z.string().default("#8B5CF6"),
      })
    )
    .min(1),
  data: z.array(z.record(z.string(), z.unknown())),
});

export const PieChartPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).optional(),
  valueFormat: z.enum(["currency_paise", "number", "percent"]).default("number"),
  data: z.array(
    z.object({
      name: z.string().min(1),
      value: z.number().nonnegative(),
      color: z.string().optional(),
    })
  ),
});

export const TransactionInspectorPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).optional(),
  selectedTransactionId: z.string().nullable().optional(),
  transactions: z.array(
    z.object({
      id: z.string(),
      transactionRef: z.string(),
      orderNumber: z.string(),
      customerName: z.string(),
      gateway: z.string(),
      methodLabel: z.string(),
      amountPaise: z.number(),
      status: z.string(),
      failureCode: z.string().nullable(),
      failureReason: z.string().nullable(),
      attemptedAt: z.string(),
    })
  ),
});

export const InventoryForecastPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).optional(),
  horizonDays: z.number().int().min(1).max(90),
  items: z.array(
    z.object({
      productId: z.string(),
      sku: z.string(),
      name: z.string(),
      category: z.string(),
      stockOnHand: z.number(),
      reorderPoint: z.number(),
      dailyRunRate: z.number(),
      daysUntilStockout: z.number(),
      recommendedReorderQty: z.number().int().nonnegative(),
      estimatedReorderCostPaise: z.number().int().nonnegative(),
      preferredSupplierId: z.string().nullable(),
      preferredSupplierName: z.string(),
      status: z.string(),
    })
  ),
});

export const SupplierComparisonPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).optional(),
  recommendedSupplierId: z.string().nullable().optional(),
  suppliers: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      category: z.string(),
      city: z.string(),
      leadTimeDays: z.number(),
      reliabilityPct: z.number(),
      avgDiscountPct: z.number(),
      paymentTerms: z.string(),
      preferred: z.boolean(),
      comparisonScore: z.number(),
    })
  ),
});

export const ReportPreviewPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  exportable: z.boolean().default(true),
  report: z
    .object({
      id: z.string(),
      reportNumber: z.string(),
      title: z.string(),
      category: z.string(),
      summary: z.string(),
      verified: z.boolean(),
      createdAt: z.string(),
      payloadJson: z.record(z.string(), z.unknown()).nullable().optional(),
    })
    .nullable(),
});

export const ApprovalPanelPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  canDecide: z.boolean(),
  purchaseOrderSummary: z
    .object({
      id: z.string(),
      poNumber: z.string(),
      supplierName: z.string(),
      itemsSummary: z.string(),
      totalPaise: z.number(),
      status: z.string(),
      simulatedNotice: z.string(),
    })
    .nullable()
    .optional(),
  approvals: z.array(
    z.object({
      id: z.string(),
      workflowId: z.string().nullable(),
      actionKey: z.string(),
      resourceRef: z.string(),
      riskTier: z.string(),
      status: z.string(),
      whatIfSummary: z.string(),
      estimatedCostPaise: z.number().nullable(),
      requestedByName: z.string(),
      decidedByName: z.string().nullable(),
      parameterHash: z.string().nullable(),
      expiresAt: z.string().nullable(),
    })
  ),
});

export const WorkflowGraphPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  workflowId: z.string(),
  code: z.string(),
  status: z.string(),
  originalStepCount: z.number().int().nonnegative(),
  optimizedStepCount: z.number().int().nonnegative(),
  steps: z.array(
    z.object({
      stepKey: z.string(),
      label: z.string(),
      actionKey: z.string(),
      status: z.string(),
      riskLevel: z.string(),
      dependsOn: z.array(z.string()),
    })
  ),
});

export const AuditTimelinePropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  events: z.array(
    z.object({
      id: z.string(),
      timestamp: z.string(),
      level: z.enum(["info", "success", "warning", "error"]).default("info"),
      actor: z.string(),
      action: z.string(),
      detail: z.string(),
    })
  ),
});

export const ActionPanelPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).optional(),
  actions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      description: z.string(),
      kind: z.enum([
        "navigate",
        "export_report",
        "assign_ticket",
        "open_intent",
        "refresh",
      ]),
      route: z.string().optional(),
      reportId: z.string().optional(),
      format: z.enum(["csv", "json"]).optional(),
      ticketId: z.string().optional(),
      assigneeUserId: z.string().optional(),
      disabled: z.boolean().default(false),
      disabledReason: z.string().optional(),
      tone: z.enum(["primary", "secondary", "warning"]).default("secondary"),
    })
  ),
});

export const NotificationPanelPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  notifications: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      message: z.string(),
      department: z.string().nullable().optional(),
      severity: z.string(),
      isRead: z.boolean(),
      href: z.string().nullable(),
      createdAt: z.string(),
    })
  ),
});

export const FilterPanelPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  filters: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      type: z.enum(["select", "number", "text"]),
      value: z.union([z.string(), z.number(), z.null()]),
      options: z
        .array(z.object({ label: z.string(), value: z.string() }))
        .optional(),
    })
  ),
});

export const VerificationPanelPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  overallVerified: z.boolean(),
  checks: z.array(
    z.object({
      stepKey: z.string(),
      assertionName: z.string(),
      status: z.string(),
      message: z.string(),
      createdAt: z.string(),
    })
  ),
});

export const OptimizationSummaryPropsSchema = BaseDataBindingSchema.extend({
  title: z.string().min(1).max(100),
  algorithm: z.string(),
  originalSteps: z.number().int().nonnegative(),
  optimizedSteps: z.number().int().nonnegative(),
  originalCost: z.number().nonnegative(),
  optimizedCost: z.number().nonnegative(),
  removedSteps: z.array(
    z.object({
      stepKey: z.string(),
      actionId: z.string(),
      reason: z.string(),
    })
  ),
  parallelGroups: z.array(z.array(z.string())),
});

export interface ComponentDefinition {
  componentType: TrustedComponentType;
  description: string;
  propsSchema: z.ZodTypeAny;
  supportedBindings: string[];
  requiredPermissions: Permission[];
  allowedInteractions: string[];
}

export const TRUSTED_COMPONENT_REGISTRY: Record<
  TrustedComponentType,
  ComponentDefinition
> = {
  MetricCard: {
    componentType: "MetricCard",
    description: "Server-computed KPI card with INR/count formatting and delta badge.",
    propsSchema: MetricCardPropsSchema,
    supportedBindings: [
      "payments.metrics",
      "inventory.metrics",
      "analytics.metrics",
      "support.metrics",
    ],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
  DataTable: {
    componentType: "DataTable",
    description: "Structured, sortable server-backed enterprise data grid.",
    propsSchema: DataTablePropsSchema,
    supportedBindings: [
      "payments.table",
      "analytics.productsTable",
      "analytics.ordersTable",
      "support.ticketsTable",
      "inventory.table",
    ],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: ["selectRow"],
  },
  BarChart: {
    componentType: "BarChart",
    description: "Categorized metric bar chart using Recharts.",
    propsSchema: BarChartPropsSchema,
    supportedBindings: [
      "payments.causesChart",
      "inventory.stockBarChart",
      "analytics.worstProductsChart",
      "support.priorityChart",
    ],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
  LineChart: {
    componentType: "LineChart",
    description: "Time-series trend chart using Asia/Kolkata windowing.",
    propsSchema: LineChartPropsSchema,
    supportedBindings: ["analytics.revenueTrend", "payments.trend"],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
  PieChart: {
    componentType: "PieChart",
    description: "Distribution breakdown chart (gateway failures, ticket categories).",
    propsSchema: PieChartPropsSchema,
    supportedBindings: [
      "payments.gatewayPieChart",
      "support.categoryPieChart",
    ],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
  TransactionInspector: {
    componentType: "TransactionInspector",
    description: "Detailed inspector for failed/flagged payment transactions.",
    propsSchema: TransactionInspectorPropsSchema,
    supportedBindings: ["payments.inspector"],
    requiredPermissions: ["payments:read"],
    allowedInteractions: ["selectTransaction"],
  },
  InventoryForecast: {
    componentType: "InventoryForecast",
    description: "Stockout countdown, run-rate, reorder quantity & cost estimator.",
    propsSchema: InventoryForecastPropsSchema,
    supportedBindings: ["inventory.forecast"],
    requiredPermissions: ["inventory:read"],
    allowedInteractions: ["selectProduct"],
  },
  SupplierComparison: {
    componentType: "SupplierComparison",
    description: "Weighted supplier scoring comparison by reliability, lead time & discount.",
    propsSchema: SupplierComparisonPropsSchema,
    supportedBindings: ["suppliers.comparison"],
    requiredPermissions: ["suppliers:read"],
    allowedInteractions: ["selectSupplier"],
  },
  ReportPreview: {
    componentType: "ReportPreview",
    description: "Verified operational report preview with CSV/JSON export binding.",
    propsSchema: ReportPreviewPropsSchema,
    supportedBindings: ["reports.preview"],
    requiredPermissions: ["reports:read"],
    allowedInteractions: ["exportReport"],
  },
  ApprovalPanel: {
    componentType: "ApprovalPanel",
    description: "Human-in-the-loop approval review card with What-If summary & PO state.",
    propsSchema: ApprovalPanelPropsSchema,
    supportedBindings: ["approvals.queue"],
    requiredPermissions: ["purchase_orders:read"],
    allowedInteractions: ["approve", "reject", "openApprovals"],
  },
  WorkflowGraph: {
    componentType: "WorkflowGraph",
    description: "Compact execution DAG & step status visualization.",
    propsSchema: WorkflowGraphPropsSchema,
    supportedBindings: ["workflow.graph"],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
  AuditTimeline: {
    componentType: "AuditTimeline",
    description: "Immutable execution events and audit ledger timeline.",
    propsSchema: AuditTimelinePropsSchema,
    supportedBindings: ["audit.timeline"],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
  ActionPanel: {
    componentType: "ActionPanel",
    description: "Safe interactive workspace actions bound to RBAC-authorized operations.",
    propsSchema: ActionPanelPropsSchema,
    supportedBindings: [
      "payments.actions",
      "inventory.actions",
      "analytics.actions",
      "support.actions",
    ],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: ["navigate", "exportReport", "assignTicket", "refresh"],
  },
  NotificationPanel: {
    componentType: "NotificationPanel",
    description: "In-app tenant department notifications feed.",
    propsSchema: NotificationPanelPropsSchema,
    supportedBindings: ["notifications.feed"],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: ["navigate"],
  },
  FilterPanel: {
    componentType: "FilterPanel",
    description: "Interactive runtime filters controlling server-backed workspace queries.",
    propsSchema: FilterPanelPropsSchema,
    supportedBindings: [
      "payments.filters",
      "inventory.filters",
      "analytics.filters",
      "support.filters",
    ],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: ["applyFilter"],
  },
  VerificationPanel: {
    componentType: "VerificationPanel",
    description: "Independent post-execution verification assertions & live check results.",
    propsSchema: VerificationPanelPropsSchema,
    supportedBindings: ["workflow.verifications"],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
  OptimizationSummary: {
    componentType: "OptimizationSummary",
    description: "Dijkstra optimization proof comparing original vs optimized workflow steps.",
    propsSchema: OptimizationSummaryPropsSchema,
    supportedBindings: ["workflow.optimization"],
    requiredPermissions: ["dashboard:read"],
    allowedInteractions: [],
  },
};

export interface WorkspaceWidgetDescriptor {
  id: string;
  componentType: TrustedComponentType;
  colSpan?: 1 | 2 | 3 | 4;
  props: Record<string, unknown>;
}

export interface DynamicWorkspaceSpec {
  workspaceId: string;
  workspaceType:
    | "PAYMENT_INVESTIGATION"
    | "INVENTORY_INTELLIGENCE"
    | "REVENUE_INTELLIGENCE"
    | "SUPPORT_OPERATIONS";
  title: string;
  subtitle: string;
  generatedAt: string;
  timezone: "Asia/Kolkata";
  workflowId: string | null;
  intentId: string | null;
  dataSource: "database" | "local-seeded-fallback";
  activeFilters: Record<string, string | number | boolean | null>;
  summaryBanner: {
    label: string;
    status: string;
    message: string;
  };
  recoveryStatus?: {
    workflowId: string;
    workflowCode: string;
    workflowStatus: string;
    completedCount: number;
    pendingCount: number;
    checkpointReusedSteps: string[];
    recoveryHistory: Array<{
      id: string;
      stepKey: string;
      actionKey: string;
      classification: string;
      strategy: string;
      fallbackAction?: string;
      recovered: boolean;
      simulatedFault: boolean;
      message: string;
    }>;
    canResume: boolean;
    canCancel: boolean;
    requiredIntervention: string | null;
  } | null;
  sections: Array<{
    id: string;
    title: string;
    columns: 1 | 2 | 3 | 4;
    widgets: WorkspaceWidgetDescriptor[];
  }>;
}

export interface WorkspaceValidationResult {
  valid: boolean;
  spec: DynamicWorkspaceSpec | null;
  issues: string[];
  rejectedWidgetIds: string[];
}

const RawWorkspaceSchema = z.object({
  workspaceId: z.string().min(1),
  workspaceType: z.enum([
    "PAYMENT_INVESTIGATION",
    "INVENTORY_INTELLIGENCE",
    "REVENUE_INTELLIGENCE",
    "SUPPORT_OPERATIONS",
  ]),
  title: z.string().min(1).max(160),
  subtitle: z.string().max(300),
  generatedAt: z.string(),
  timezone: z.literal("Asia/Kolkata"),
  workflowId: z.string().nullable(),
  intentId: z.string().nullable(),
  dataSource: z.enum(["database", "local-seeded-fallback"]),
  activeFilters: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.null()])
  ),
  summaryBanner: z.object({
    label: z.string(),
    status: z.string(),
    message: z.string(),
  }),
  recoveryStatus: z
    .object({
      workflowId: z.string(),
      workflowCode: z.string(),
      workflowStatus: z.string(),
      completedCount: z.number().int().nonnegative(),
      pendingCount: z.number().int().nonnegative(),
      checkpointReusedSteps: z.array(z.string()),
      recoveryHistory: z.array(
        z.object({
          id: z.string(),
          stepKey: z.string(),
          actionKey: z.string(),
          classification: z.string(),
          strategy: z.string(),
          fallbackAction: z.string().optional(),
          recovered: z.boolean(),
          simulatedFault: z.boolean(),
          message: z.string(),
        })
      ),
      canResume: z.boolean(),
      canCancel: z.boolean(),
      requiredIntervention: z.string().nullable(),
    })
    .nullable()
    .optional(),
  sections: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      columns: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      widgets: z.array(
        z.object({
          id: z.string().min(1),
          componentType: z.string().min(1),
          colSpan: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
          props: z.record(z.string(), z.unknown()),
        })
      ),
    })
  ),
});

/**
 * Validates a declarative workspace specification strictly against the
 * Trusted Dynamic Component Registry, RBAC permissions, binding allowlists,
 * and safe-text/URL policies. Rejects unknown components or invalid bindings.
 */
export function validateDynamicWorkspace(
  authCtx: AuthContext,
  rawInput: unknown
): WorkspaceValidationResult {
  const issues: string[] = [];
  const rejectedWidgetIds: string[] = [];

  const parsedEnvelope = RawWorkspaceSchema.safeParse(rawInput);
  if (!parsedEnvelope.success) {
    return {
      valid: false,
      spec: null,
      issues: parsedEnvelope.error.issues.map(
        (i) => `${i.path.join(".")}: ${i.message}`
      ),
      rejectedWidgetIds: [],
    };
  }

  const envelope = parsedEnvelope.data;
  const validatedSections: DynamicWorkspaceSpec["sections"] = [];

  for (const section of envelope.sections) {
    const validWidgets: WorkspaceWidgetDescriptor[] = [];

    for (const widget of section.widgets) {
      const def =
        TRUSTED_COMPONENT_REGISTRY[
          widget.componentType as TrustedComponentType
        ];
      if (!def) {
        issues.push(
          `Rejected unknown component '${widget.componentType}' in widget '${widget.id}'.`
        );
        rejectedWidgetIds.push(widget.id);
        continue;
      }

      const missingPerms = def.requiredPermissions.filter(
        (p) => !hasPermission(authCtx.role, p)
      );
      if (missingPerms.length > 0) {
        issues.push(
          `Unauthorized widget '${widget.id}' (${widget.componentType}): role '${authCtx.roleLabel}' lacks [${missingPerms.join(", ")}].`
        );
        rejectedWidgetIds.push(widget.id);
        continue;
      }

      if (hasUnsafeTextOrUrl(widget.props)) {
        issues.push(
          `Blocked unsafe HTML/script/external URL payload in widget '${widget.id}'.`
        );
        rejectedWidgetIds.push(widget.id);
        continue;
      }

      const parsedProps = def.propsSchema.safeParse(widget.props);
      if (!parsedProps.success) {
        issues.push(
          `Invalid props for '${widget.componentType}' (${widget.id}): ${parsedProps.error.issues
            .map((e) => `${e.path.join(".")}: ${e.message}`)
            .join(", ")}`
        );
        rejectedWidgetIds.push(widget.id);
        continue;
      }

      const bindingKey = String(
        (parsedProps.data as { dataSourceKey: string }).dataSourceKey
      );
      if (!def.supportedBindings.includes(bindingKey)) {
        issues.push(
          `Invalid data binding '${bindingKey}' for component '${widget.componentType}' in widget '${widget.id}'.`
        );
        rejectedWidgetIds.push(widget.id);
        continue;
      }

      validWidgets.push({
        id: widget.id,
        componentType: def.componentType,
        colSpan: widget.colSpan,
        props: parsedProps.data as Record<string, unknown>,
      });
    }

    if (validWidgets.length > 0) {
      validatedSections.push({
        id: section.id,
        title: section.title,
        columns: section.columns,
        widgets: validWidgets,
      });
    }
  }

  return {
    valid: issues.length === 0,
    spec: {
      ...envelope,
      sections: validatedSections,
    },
    issues,
    rejectedWidgetIds,
  };
}

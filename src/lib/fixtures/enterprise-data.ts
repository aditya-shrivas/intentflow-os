/**
 * TEMPORARY PHASE 1 FIXTURES
 * --------------------------
 * Typed operational datasets used purely for Phase 1 frontend validation.
 * Phase 2 will replace these with Supabase PostgreSQL + Prisma ORM queries
 * and Next.js API route handlers sharing deterministic domain services.
 */

export interface OrganizationFixture {
  id: string;
  name: string;
  slug: string;
  region: string;
  plan: string;
}

export const ORGANIZATIONS: OrganizationFixture[] = [
  {
    id: "org_acme_retail",
    name: "Northstar Commerce Group",
    slug: "northstar-commerce",
    region: "us-east-1",
    plan: "Enterprise",
  },
  {
    id: "org_apex_supply",
    name: "Apex Supply Logistics",
    slug: "apex-supply",
    region: "eu-west-1",
    plan: "Enterprise",
  },
];

export interface RevenuePoint {
  date: string;
  revenue: number;
  previousMonth: number;
  orders: number;
}

export const REVENUE_TREND_DATA: RevenuePoint[] = [
  { date: "Nov 19", revenue: 42800, previousMonth: 38200, orders: 214 },
  { date: "Nov 21", revenue: 46100, previousMonth: 39900, orders: 238 },
  { date: "Nov 23", revenue: 44300, previousMonth: 41000, orders: 221 },
  { date: "Nov 25", revenue: 51900, previousMonth: 43400, orders: 267 },
  { date: "Nov 27", revenue: 48600, previousMonth: 45100, orders: 249 },
  { date: "Nov 29", revenue: 55400, previousMonth: 46800, orders: 289 },
  { date: "Dec 01", revenue: 58200, previousMonth: 49200, orders: 304 },
  { date: "Dec 03", revenue: 61450, previousMonth: 50100, orders: 318 },
];

export const ORDER_DISTRIBUTION_DATA = [
  { status: "Fulfilled", count: 1428, fill: "#22C55E" },
  { status: "Processing", count: 312, fill: "#6366F1" },
  { status: "Pending Payment", count: 64, fill: "#F59E0B" },
  { status: "Cancelled / Refunded", count: 48, fill: "#EF4444" },
];

export const PAYMENT_FAILURE_CAUSE_DATA = [
  { cause: "Insufficient Funds", count: 19, amount: 8420 },
  { cause: "3DS Challenge Timeout", count: 14, amount: 6890 },
  { cause: "Gateway Rate Limit", count: 9, amount: 4310 },
  { cause: "Expired Card", count: 7, amount: 2650 },
  { cause: "Issuer Risk Decline", count: 5, amount: 3180 },
];

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  totalAmount: number;
  itemsCount: number;
  status: "Fulfilled" | "Processing" | "Pending Payment" | "Cancelled";
  paymentStatus: "Succeeded" | "Failed" | "Refunded" | "Pending";
  channel: "Web Storefront" | "B2B Portal" | "API Checkout";
  createdAt: string;
}

export const ORDERS_FIXTURE: OrderRecord[] = [
  {
    id: "ord_1",
    orderNumber: "ORD-88421",
    customerName: "Meridian Logistics LLC",
    customerEmail: "ap@meridianlogistics.io",
    totalAmount: 4280.0,
    itemsCount: 14,
    status: "Pending Payment",
    paymentStatus: "Failed",
    channel: "B2B Portal",
    createdAt: "2026-12-03T14:20:00Z",
  },
  {
    id: "ord_2",
    orderNumber: "ORD-88420",
    customerName: "Cinder & Co Apparel",
    customerEmail: "ops@cinderco.com",
    totalAmount: 1840.5,
    itemsCount: 8,
    status: "Fulfilled",
    paymentStatus: "Succeeded",
    channel: "Web Storefront",
    createdAt: "2026-12-03T12:10:00Z",
  },
  {
    id: "ord_3",
    orderNumber: "ORD-88419",
    customerName: "Helios Labs Inc.",
    customerEmail: "purchasing@helioslabs.dev",
    totalAmount: 9620.0,
    itemsCount: 26,
    status: "Processing",
    paymentStatus: "Succeeded",
    channel: "API Checkout",
    createdAt: "2026-12-03T09:45:00Z",
  },
  {
    id: "ord_4",
    orderNumber: "ORD-88418",
    customerName: "Vanguard Retail Partners",
    customerEmail: "finance@vanguardretail.com",
    totalAmount: 3190.0,
    itemsCount: 11,
    status: "Pending Payment",
    paymentStatus: "Failed",
    channel: "B2B Portal",
    createdAt: "2026-12-02T19:15:00Z",
  },
  {
    id: "ord_5",
    orderNumber: "ORD-88417",
    customerName: "Kestrel Hardware",
    customerEmail: "buyers@kestrelhw.com",
    totalAmount: 2450.0,
    itemsCount: 6,
    status: "Fulfilled",
    paymentStatus: "Succeeded",
    channel: "Web Storefront",
    createdAt: "2026-12-02T16:40:00Z",
  },
  {
    id: "ord_6",
    orderNumber: "ORD-88416",
    customerName: "Bluepeak Hospitality",
    customerEmail: "billing@bluepeakhosp.com",
    totalAmount: 1295.0,
    itemsCount: 4,
    status: "Cancelled",
    paymentStatus: "Refunded",
    channel: "Web Storefront",
    createdAt: "2026-12-01T11:30:00Z",
  },
  {
    id: "ord_7",
    orderNumber: "ORD-88415",
    customerName: "Strata Fulfillment",
    customerEmail: "orders@stratafulfill.io",
    totalAmount: 5890.0,
    itemsCount: 19,
    status: "Fulfilled",
    paymentStatus: "Succeeded",
    channel: "B2B Portal",
    createdAt: "2026-11-30T15:05:00Z",
  },
];

export interface PaymentRecord {
  id: string;
  transactionRef: string;
  orderNumber: string;
  customerName: string;
  amount: number;
  method: string;
  gateway: "Stripe Sim" | "Adyen Sim" | "ACH Sim";
  status: "Succeeded" | "Failed" | "Pending" | "Refunded";
  failureReason?: string;
  failureCode?: string;
  createdAt: string;
}

export const PAYMENTS_FIXTURE: PaymentRecord[] = [
  {
    id: "pay_1",
    transactionRef: "TXN-99214",
    orderNumber: "ORD-88421",
    customerName: "Meridian Logistics LLC",
    amount: 4280.0,
    method: "Corporate Visa •••• 4821",
    gateway: "Stripe Sim",
    status: "Failed",
    failureReason: "3DS Challenge Timeout",
    failureCode: "3ds_timeout",
    createdAt: "2026-12-03T14:20:00Z",
  },
  {
    id: "pay_2",
    transactionRef: "TXN-99213",
    orderNumber: "ORD-88420",
    customerName: "Cinder & Co Apparel",
    amount: 1840.5,
    method: "Mastercard •••• 9012",
    gateway: "Stripe Sim",
    status: "Succeeded",
    createdAt: "2026-12-03T12:10:00Z",
  },
  {
    id: "pay_3",
    transactionRef: "TXN-99212",
    orderNumber: "ORD-88418",
    customerName: "Vanguard Retail Partners",
    amount: 3190.0,
    method: "Amex Corporate •••• 1004",
    gateway: "Adyen Sim",
    status: "Failed",
    failureReason: "Insufficient Funds",
    failureCode: "insufficient_funds",
    createdAt: "2026-12-02T19:15:00Z",
  },
  {
    id: "pay_4",
    transactionRef: "TXN-99211",
    orderNumber: "ORD-88412",
    customerName: "Solstice Outdoor Gear",
    amount: 1620.0,
    method: "Visa •••• 3319",
    gateway: "Stripe Sim",
    status: "Failed",
    failureReason: "Gateway Rate Limit",
    failureCode: "rate_limit_exceeded",
    createdAt: "2026-12-01T22:08:00Z",
  },
  {
    id: "pay_5",
    transactionRef: "TXN-99210",
    orderNumber: "ORD-88409",
    customerName: "Quarry Stone Supply",
    amount: 2140.0,
    method: "Visa •••• 7740",
    gateway: "Adyen Sim",
    status: "Failed",
    failureReason: "Expired Card",
    failureCode: "expired_card",
    createdAt: "2026-11-30T10:12:00Z",
  },
  {
    id: "pay_6",
    transactionRef: "TXN-99209",
    orderNumber: "ORD-88405",
    customerName: "Harborline Electronics",
    amount: 3180.0,
    method: "Mastercard •••• 5521",
    gateway: "Stripe Sim",
    status: "Failed",
    failureReason: "Issuer Risk Decline",
    failureCode: "do_not_honor",
    createdAt: "2026-11-28T16:42:00Z",
  },
  {
    id: "pay_7",
    transactionRef: "TXN-99208",
    orderNumber: "ORD-88419",
    customerName: "Helios Labs Inc.",
    amount: 9620.0,
    method: "ACH Direct •••• 6190",
    gateway: "ACH Sim",
    status: "Succeeded",
    createdAt: "2026-12-03T09:45:00Z",
  },
];

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  stockOnHand: number;
  reorderPoint: number;
  dailyRunRate: number;
  daysUntilStockout: number;
  unitCost: number;
  unitPrice: number;
  monthlyRevenue: number;
  previousMonthRevenue: number;
  preferredSupplierId: string;
  preferredSupplierName: string;
  warehouse: string;
  status: "Healthy" | "Low Stock" | "Critical";
}

export const INVENTORY_FIXTURE: InventoryItem[] = [
  {
    id: "INV-1001",
    sku: "SKU-4401",
    name: "Industrial Thermal Label Printer X4",
    category: "Warehouse Hardware",
    stockOnHand: 14,
    reorderPoint: 30,
    dailyRunRate: 3.5,
    daysUntilStockout: 4,
    unitCost: 142.0,
    unitPrice: 249.0,
    monthlyRevenue: 24800,
    previousMonthRevenue: 21500,
    preferredSupplierId: "SUP-01",
    preferredSupplierName: "Apex Industrial Supply",
    warehouse: "US-East-A",
    status: "Critical",
  },
  {
    id: "INV-1002",
    sku: "SKU-4402",
    name: "RFID Pallet Scanner Pro",
    category: "Warehouse Hardware",
    stockOnHand: 9,
    reorderPoint: 25,
    dailyRunRate: 3.0,
    daysUntilStockout: 3,
    unitCost: 210.0,
    unitPrice: 379.0,
    monthlyRevenue: 31200,
    previousMonthRevenue: 28900,
    preferredSupplierId: "SUP-01",
    preferredSupplierName: "Apex Industrial Supply",
    warehouse: "US-East-A",
    status: "Critical",
  },
  {
    id: "INV-1003",
    sku: "SKU-4403",
    name: "Heavy-Duty Corrugated Mailer (500-Pack)",
    category: "Packaging",
    stockOnHand: 22,
    reorderPoint: 45,
    dailyRunRate: 4.4,
    daysUntilStockout: 5,
    unitCost: 48.0,
    unitPrice: 89.0,
    monthlyRevenue: 11200,
    previousMonthRevenue: 14900,
    preferredSupplierId: "SUP-02",
    preferredSupplierName: "EcoPack Global",
    warehouse: "US-Central-B",
    status: "Critical",
  },
  {
    id: "INV-1004",
    sku: "SKU-4404",
    name: "Cold-Chain Insulated Liner Roll",
    category: "Packaging",
    stockOnHand: 36,
    reorderPoint: 40,
    dailyRunRate: 6.0,
    daysUntilStockout: 6,
    unitCost: 64.0,
    unitPrice: 118.0,
    monthlyRevenue: 16400,
    previousMonthRevenue: 18200,
    preferredSupplierId: "SUP-02",
    preferredSupplierName: "EcoPack Global",
    warehouse: "US-West-C",
    status: "Low Stock",
  },
  {
    id: "INV-1005",
    sku: "SKU-4405",
    name: "Smart Warehouse Scale 150kg",
    category: "Measurement",
    stockOnHand: 48,
    reorderPoint: 20,
    dailyRunRate: 1.8,
    daysUntilStockout: 26,
    unitCost: 165.0,
    unitPrice: 295.0,
    monthlyRevenue: 14100,
    previousMonthRevenue: 19400,
    preferredSupplierId: "SUP-03",
    preferredSupplierName: "Precision Metrology Co",
    warehouse: "US-East-A",
    status: "Healthy",
  },
  {
    id: "INV-1006",
    sku: "SKU-4406",
    name: "Tamper-Evident Security Tape (Case)",
    category: "Packaging",
    stockOnHand: 110,
    reorderPoint: 35,
    dailyRunRate: 2.2,
    daysUntilStockout: 50,
    unitCost: 24.0,
    unitPrice: 46.0,
    monthlyRevenue: 4920,
    previousMonthRevenue: 8740,
    preferredSupplierId: "SUP-04",
    preferredSupplierName: "SecureSeal Distributors",
    warehouse: "US-Central-B",
    status: "Healthy",
  },
  {
    id: "INV-1007",
    sku: "SKU-4407",
    name: "Modular Conveyor Roller Kit",
    category: "Automation",
    stockOnHand: 19,
    reorderPoint: 15,
    dailyRunRate: 0.7,
    daysUntilStockout: 27,
    unitCost: 340.0,
    unitPrice: 590.0,
    monthlyRevenue: 7080,
    previousMonthRevenue: 12980,
    preferredSupplierId: "SUP-01",
    preferredSupplierName: "Apex Industrial Supply",
    warehouse: "US-West-C",
    status: "Healthy",
  },
];

export const STOCK_FORECAST_SERIES = [
  { day: "Today", thermalPrinter: 14, rfidScanner: 9, mailerPack: 22 },
  { day: "+2d", thermalPrinter: 7, rfidScanner: 3, mailerPack: 13 },
  { day: "+4d", thermalPrinter: 0, rfidScanner: 0, mailerPack: 4 },
  { day: "+6d", thermalPrinter: 0, rfidScanner: 0, mailerPack: 0 },
];

export interface SupplierRecord {
  id: string;
  name: string;
  category: string;
  leadTimeDays: number;
  reliabilityScore: number;
  avgUnitDiscountPct: number;
  activeContracts: number;
  paymentTerms: string;
  preferred: boolean;
}

export const SUPPLIERS_FIXTURE: SupplierRecord[] = [
  {
    id: "SUP-01",
    name: "Apex Industrial Supply",
    category: "Warehouse Hardware & Automation",
    leadTimeDays: 3,
    reliabilityScore: 98.4,
    avgUnitDiscountPct: 8.5,
    activeContracts: 14,
    paymentTerms: "Net 30",
    preferred: true,
  },
  {
    id: "SUP-02",
    name: "EcoPack Global",
    category: "Packaging & Cold Chain",
    leadTimeDays: 4,
    reliabilityScore: 95.8,
    avgUnitDiscountPct: 6.0,
    activeContracts: 9,
    paymentTerms: "Net 45",
    preferred: true,
  },
  {
    id: "SUP-03",
    name: "Precision Metrology Co",
    category: "Measurement & Sensors",
    leadTimeDays: 6,
    reliabilityScore: 93.2,
    avgUnitDiscountPct: 4.5,
    activeContracts: 5,
    paymentTerms: "Net 30",
    preferred: false,
  },
  {
    id: "SUP-04",
    name: "SecureSeal Distributors",
    category: "Packaging & Security",
    leadTimeDays: 5,
    reliabilityScore: 91.0,
    avgUnitDiscountPct: 5.0,
    activeContracts: 4,
    paymentTerms: "Net 15",
    preferred: false,
  },
];

export interface PurchaseOrderRecord {
  id: string;
  poNumber: string;
  supplierName: string;
  itemsSummary: string;
  totalCost: number;
  status: "Draft" | "Pending Approval" | "Approved" | "Submitted" | "Received";
  requiresManagerApproval: boolean;
  createdBy: string;
  createdAt: string;
}

export const PURCHASE_ORDERS_FIXTURE: PurchaseOrderRecord[] = [
  {
    id: "po_1",
    poNumber: "PO-2026-411",
    supplierName: "Apex Industrial Supply",
    itemsSummary: "Thermal Label Printer X4 (50) + RFID Scanner Pro (40)",
    totalCost: 15500.0,
    status: "Pending Approval",
    requiresManagerApproval: true,
    createdBy: "IntentFlow Planner",
    createdAt: "2026-12-03T13:10:00Z",
  },
  {
    id: "po_2",
    poNumber: "PO-2026-410",
    supplierName: "EcoPack Global",
    itemsSummary: "Heavy-Duty Mailer 500-Pack (120) + Cold-Chain Liner (80)",
    totalCost: 10880.0,
    status: "Pending Approval",
    requiresManagerApproval: true,
    createdBy: "IntentFlow Planner",
    createdAt: "2026-12-03T11:45:00Z",
  },
  {
    id: "po_3",
    poNumber: "PO-2026-409",
    supplierName: "Precision Metrology Co",
    itemsSummary: "Smart Warehouse Scale 150kg (20)",
    totalCost: 3300.0,
    status: "Submitted",
    requiresManagerApproval: false,
    createdBy: "Maya Lin (Manager)",
    createdAt: "2026-12-01T09:20:00Z",
  },
  {
    id: "po_4",
    poNumber: "PO-2026-408",
    supplierName: "SecureSeal Distributors",
    itemsSummary: "Tamper-Evident Security Tape (150 cases)",
    totalCost: 3600.0,
    status: "Received",
    requiresManagerApproval: false,
    createdBy: "Maya Lin (Manager)",
    createdAt: "2026-11-27T14:00:00Z",
  },
];

export interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  tier: "Enterprise" | "Mid-Market" | "Growth";
  lifetimeValue: number;
  ordersCount: number;
  openTickets: number;
  health: "Healthy" | "At Risk";
}

export const CUSTOMERS_FIXTURE: CustomerRecord[] = [
  {
    id: "cust_1",
    name: "Meridian Logistics LLC",
    email: "ap@meridianlogistics.io",
    tier: "Enterprise",
    lifetimeValue: 148200,
    ordersCount: 42,
    openTickets: 2,
    health: "At Risk",
  },
  {
    id: "cust_2",
    name: "Helios Labs Inc.",
    email: "purchasing@helioslabs.dev",
    tier: "Enterprise",
    lifetimeValue: 214500,
    ordersCount: 58,
    openTickets: 0,
    health: "Healthy",
  },
  {
    id: "cust_3",
    name: "Vanguard Retail Partners",
    email: "finance@vanguardretail.com",
    tier: "Mid-Market",
    lifetimeValue: 64900,
    ordersCount: 23,
    openTickets: 1,
    health: "At Risk",
  },
  {
    id: "cust_4",
    name: "Cinder & Co Apparel",
    email: "ops@cinderco.com",
    tier: "Growth",
    lifetimeValue: 28400,
    ordersCount: 16,
    openTickets: 0,
    health: "Healthy",
  },
];

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  subject: string;
  customerName: string;
  priority: "Critical" | "High" | "Medium" | "Low";
  status: "Open" | "In Progress" | "Resolved";
  assignee: string | null;
  slaRemainingHours: number;
  createdAt: string;
}

export const TICKETS_FIXTURE: SupportTicketRecord[] = [
  {
    id: "tkt_1",
    ticketNumber: "TKT-3091",
    subject: "3DS payment verification stuck on B2B order ORD-88421",
    customerName: "Meridian Logistics LLC",
    priority: "Critical",
    status: "Open",
    assignee: null,
    slaRemainingHours: 2,
    createdAt: "2026-12-03T14:28:00Z",
  },
  {
    id: "tkt_2",
    ticketNumber: "TKT-3090",
    subject: "Delayed ASN webhook for pallet shipment #784",
    customerName: "Helios Labs Inc.",
    priority: "High",
    status: "Open",
    assignee: null,
    slaRemainingHours: 5,
    createdAt: "2026-12-03T11:15:00Z",
  },
  {
    id: "tkt_3",
    ticketNumber: "TKT-3089",
    subject: "Invoice tax exemption certificate update needed",
    customerName: "Vanguard Retail Partners",
    priority: "High",
    status: "In Progress",
    assignee: "Devon Brooks",
    slaRemainingHours: 8,
    createdAt: "2026-12-02T17:40:00Z",
  },
  {
    id: "tkt_4",
    ticketNumber: "TKT-3088",
    subject: "Request bulk CSV export of Q4 order shipments",
    customerName: "Cinder & Co Apparel",
    priority: "Medium",
    status: "Resolved",
    assignee: "Elena Vance",
    slaRemainingHours: 24,
    createdAt: "2026-12-01T10:12:00Z",
  },
];

export interface ReportRecord {
  id: string;
  reportNumber: string;
  title: string;
  category: "Payment Audit" | "Inventory Forecast" | "Revenue Comparison" | "Operations";
  generatedBy: string;
  workflowId: string;
  summary: string;
  verified: boolean;
  createdAt: string;
}

export const REPORTS_FIXTURE: ReportRecord[] = [
  {
    id: "rpt_1",
    reportNumber: "RPT-2041",
    title: "7-Day Failed Payment Root-Cause Analysis",
    category: "Payment Audit",
    generatedBy: "IntentFlow Workflow WF-9042",
    workflowId: "WF-9042",
    summary:
      "Analyzed 54 failed payment attempts ($25,450 total). Top causes: Insufficient Funds (35%), 3DS Challenge Timeout (26%), Gateway Rate Limit (17%).",
    verified: true,
    createdAt: "2026-12-03T14:40:00Z",
  },
  {
    id: "rpt_2",
    reportNumber: "RPT-2040",
    title: "7-Day Stockout Risk & Replenishment Plan",
    category: "Inventory Forecast",
    generatedBy: "IntentFlow Workflow WF-9039",
    workflowId: "WF-9039",
    summary:
      "Identified 4 SKUs under 7-day runway (SKU-4401, SKU-4402, SKU-4403, SKU-4404). Drafted 2 supplier purchase orders pending Manager approval.",
    verified: true,
    createdAt: "2026-12-03T11:50:00Z",
  },
  {
    id: "rpt_3",
    reportNumber: "RPT-2039",
    title: "MoM Revenue Variance & Bottom-5 SKU Performance",
    category: "Revenue Comparison",
    generatedBy: "IntentFlow Workflow WF-9035",
    workflowId: "WF-9035",
    summary:
      "Current month revenue up +14.8% MoM ($409,250 vs $356,500). Highlighted 5 underperforming SKUs with >20% MoM contraction.",
    verified: true,
    createdAt: "2026-12-02T16:15:00Z",
  },
];

export interface WorkflowRunRecord {
  id: string;
  intent: string;
  status: "Completed" | "Awaiting Approval" | "Interrupted" | "Recovered" | "Blocked";
  stepsCount: number;
  optimizedFrom: number;
  durationMs: number;
  verified: boolean;
  actor: string;
  createdAt: string;
}

export const WORKFLOW_RUNS_FIXTURE: WorkflowRunRecord[] = [
  {
    id: "WF-9042",
    intent: "Investigate failed payments from the last seven days and generate a report",
    status: "Completed",
    stepsCount: 4,
    optimizedFrom: 6,
    durationMs: 385,
    verified: true,
    actor: "Maya Lin (Manager)",
    createdAt: "2026-12-03T14:40:00Z",
  },
  {
    id: "WF-9041",
    intent: "Prepare purchase orders for SKUs running out within 7 days",
    status: "Awaiting Approval",
    stepsCount: 5,
    optimizedFrom: 8,
    durationMs: 412,
    verified: true,
    actor: "Maya Lin (Manager)",
    createdAt: "2026-12-03T13:10:00Z",
  },
  {
    id: "WF-9040",
    intent: "Delete duplicate failed payment records from Stripe Sim",
    status: "Blocked",
    stepsCount: 2,
    optimizedFrom: 2,
    durationMs: 48,
    verified: true,
    actor: "Alex Rivera (Analyst)",
    createdAt: "2026-12-03T12:22:00Z",
  },
  {
    id: "WF-9038",
    intent: "Compare this month revenue with last month using fallback analytics",
    status: "Recovered",
    stepsCount: 4,
    optimizedFrom: 5,
    durationMs: 620,
    verified: true,
    actor: "Maya Lin (Manager)",
    createdAt: "2026-12-02T16:15:00Z",
  },
  {
    id: "WF-9034",
    intent: "Triage unresolved high-priority support tickets and assign owners",
    status: "Interrupted",
    stepsCount: 3,
    optimizedFrom: 4,
    durationMs: 210,
    verified: false,
    actor: "Devon Brooks (Support Executive)",
    createdAt: "2026-12-02T10:05:00Z",
  },
];

export interface ApprovalRequestRecord {
  id: string;
  workflowId: string;
  actionName: string;
  resourceRef: string;
  requestedBy: string;
  requiredRole: "Manager" | "Administrator";
  riskLevel: "High" | "Medium";
  whatIfSummary: string;
  status: "Pending" | "Approved" | "Rejected";
  createdAt: string;
}

export const APPROVALS_FIXTURE: ApprovalRequestRecord[] = [
  {
    id: "APR-501",
    workflowId: "WF-9041",
    actionName: "purchaseOrders.submitForVendor",
    resourceRef: "PO-2026-411 ($15,500.00)",
    requestedBy: "IntentFlow Planner (for Maya Lin)",
    requiredRole: "Manager",
    riskLevel: "High",
    whatIfSummary:
      "Creates binding PO with Apex Industrial Supply for 50x Thermal Printer X4 and 40x RFID Scanner Pro. Updates committed spend +$15,500.",
    status: "Pending",
    createdAt: "2026-12-03T13:10:00Z",
  },
  {
    id: "APR-502",
    workflowId: "WF-9041",
    actionName: "purchaseOrders.submitForVendor",
    resourceRef: "PO-2026-410 ($10,880.00)",
    requestedBy: "IntentFlow Planner (for Maya Lin)",
    requiredRole: "Manager",
    riskLevel: "High",
    whatIfSummary:
      "Creates binding PO with EcoPack Global for 120x Mailer Pack and 80x Cold-Chain Liner. Updates committed spend +$10,880.",
    status: "Pending",
    createdAt: "2026-12-03T11:45:00Z",
  },
  {
    id: "APR-503",
    workflowId: "WF-9037",
    actionName: "registry.registerCapability",
    resourceRef: "shipping.estimateFreightRate",
    requestedBy: "Samir Patel (Administrator)",
    requiredRole: "Administrator",
    riskLevel: "Medium",
    whatIfSummary:
      "Registers typed read-only action schema shipping.estimateFreightRate into the Universal Action Registry for org_acme_retail.",
    status: "Pending",
    createdAt: "2026-12-03T09:15:00Z",
  },
];

export interface AuditLogRecord {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  actionId: string;
  workflowId: string;
  targetResource: string;
  outcome: "Verified" | "Blocked" | "Recovered" | "Pending";
  details: string;
}

export const AUDIT_LOGS_FIXTURE: AuditLogRecord[] = [
  {
    id: "AUD-8801",
    timestamp: "2026-12-03T14:40:02Z",
    actor: "Maya Lin",
    role: "Manager",
    actionId: "reports.createPaymentAudit",
    workflowId: "WF-9042",
    targetResource: "RPT-2041",
    outcome: "Verified",
    details: "Independent check verified 54 failed payment rows matched report summary.",
  },
  {
    id: "AUD-8800",
    timestamp: "2026-12-03T13:10:11Z",
    actor: "Maya Lin",
    role: "Manager",
    actionId: "purchaseOrders.createDraft",
    workflowId: "WF-9041",
    targetResource: "PO-2026-411",
    outcome: "Pending",
    details: "PO draft persisted; submission paused at Manager approval gate APR-501.",
  },
  {
    id: "AUD-8799",
    timestamp: "2026-12-03T12:22:04Z",
    actor: "Alex Rivera",
    role: "Analyst",
    actionId: "payments.deleteRecord",
    workflowId: "WF-9040",
    targetResource: "TXN-99212",
    outcome: "Blocked",
    details: "RBAC policy denied destructive payment deletion. Immutable financial record protected.",
  },
  {
    id: "AUD-8798",
    timestamp: "2026-12-02T16:15:28Z",
    actor: "Maya Lin",
    role: "Manager",
    actionId: "analytics.compareMonthlyRevenue",
    workflowId: "WF-9038",
    targetResource: "RPT-2039",
    outcome: "Recovered",
    details: "Primary warehouse query timed out; recovered via authorized SQL ledger fallback.",
  },
];

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  severity: "info" | "warning" | "error" | "success";
  read: boolean;
  createdAt: string;
  href: string;
}

export const NOTIFICATIONS_FIXTURE: NotificationItem[] = [
  {
    id: "not_1",
    title: "2 Purchase Orders awaiting Manager approval",
    description: "PO-2026-411 ($15,500) and PO-2026-410 ($10,880) require approval before vendor dispatch.",
    severity: "warning",
    read: false,
    createdAt: "2026-12-03T13:10:00Z",
    href: "/approvals",
  },
  {
    id: "not_2",
    title: "Critical Stockout Alert: 3 SKUs under 5-day runway",
    description: "SKU-4402 (3d), SKU-4401 (4d), and SKU-4403 (5d) are below safety thresholds.",
    severity: "error",
    read: false,
    createdAt: "2026-12-03T11:45:00Z",
    href: "/inventory",
  },
  {
    id: "not_3",
    title: "Unauthorized payment deletion blocked",
    description: "Policy engine blocked payments.deleteRecord attempt by Analyst role in WF-9040.",
    severity: "info",
    read: false,
    createdAt: "2026-12-03T12:22:00Z",
    href: "/audit",
  },
  {
    id: "not_4",
    title: "Report RPT-2041 verified and published",
    description: "7-Day Failed Payment Root-Cause Analysis passed independent state verification.",
    severity: "success",
    read: true,
    createdAt: "2026-12-03T14:40:00Z",
    href: "/reports",
  },
];

export const SUGGESTED_INTENT_COMMANDS = [
  {
    id: "cmd-a",
    tag: "Payments",
    prompt: "Investigate failed payments from the last seven days, identify common causes and generate a report.",
  },
  {
    id: "cmd-b",
    tag: "Inventory & PO",
    prompt: "Identify products expected to run out of stock within seven days and prepare purchase orders using suitable suppliers.",
  },
  {
    id: "cmd-c",
    tag: "Revenue",
    prompt: "Compare this month's revenue with last month's and identify five worst-performing products.",
  },
  {
    id: "cmd-d",
    tag: "Support",
    prompt: "Find unresolved high-priority support tickets and assign them to available specialists.",
  },
];

export const ACTION_REGISTRY_FIXTURE = [
  {
    id: "payments.queryFailed",
    domain: "Payments",
    risk: "Read",
    roles: ["Analyst", "Manager", "Administrator"],
    description: "Retrieve failed payment transactions over a bounded time window.",
  },
  {
    id: "payments.deleteRecord",
    domain: "Payments",
    risk: "Blocked",
    roles: [],
    description: "Immutable financial audit policy permanently blocks deleting payment records.",
  },
  {
    id: "inventory.forecastStockouts",
    domain: "Inventory",
    risk: "Read",
    roles: ["Viewer", "Analyst", "Manager", "Administrator"],
    description: "Calculate days-until-stockout from on-hand stock and trailing daily run rate.",
  },
  {
    id: "purchaseOrders.createDraft",
    domain: "Procurement",
    risk: "Write",
    roles: ["Manager", "Administrator"],
    description: "Create a draft purchase order linked to a vetted supplier.",
  },
  {
    id: "purchaseOrders.submitForVendor",
    domain: "Procurement",
    risk: "Approval Required",
    roles: ["Manager", "Administrator"],
    description: "Submit approved purchase order to supplier; triggers human-in-the-loop gate.",
  },
  {
    id: "tickets.assignOwner",
    domain: "Support",
    risk: "Write",
    roles: ["Support Executive", "Manager", "Administrator"],
    description: "Assign an open support ticket to an active support specialist.",
  },
  {
    id: "reports.createPaymentAudit",
    domain: "Intelligence",
    risk: "Write",
    roles: ["Analyst", "Manager", "Administrator"],
    description: "Persist an auditable analytical report backed by verified records.",
  },
];

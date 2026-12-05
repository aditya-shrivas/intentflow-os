import {
  ActionRiskLevel,
  AuditOutcome,
  CustomerHealth,
  CustomerTier,
  IntegrationStatus,
  NotificationSeverity,
  OrderChannel,
  OrderStatus,
  PaymentGateway,
  PaymentStatus,
  PurchaseOrderStatus,
  ReportCategory,
  Role,
  TicketPriority,
  TicketStatus,
} from "@prisma/client";

/**
 * Deterministic PRNG (Mulberry32) so seed data is 100% reproducible
 * for a given SEED_REFERENCE_DATE.
 */
function createRng(seed = 20261203) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getSeedReferenceDate(): Date {
  const raw = process.env.SEED_REFERENCE_DATE;
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date("2026-12-03T12:00:00.000Z");
}

const INDIAN_CITIES = [
  { city: "Bengaluru", state: "Karnataka" },
  { city: "Mumbai", state: "Maharashtra" },
  { city: "New Delhi", state: "Delhi" },
  { city: "Hyderabad", state: "Telangana" },
  { city: "Chennai", state: "Tamil Nadu" },
  { city: "Pune", state: "Maharashtra" },
  { city: "Ahmedabad", state: "Gujarat" },
  { city: "Jaipur", state: "Rajasthan" },
  { city: "Kochi", state: "Kerala" },
  { city: "Kolkata", state: "West Bengal" },
];

const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Reyansh", "Sai", "Krishna",
  "Ananya", "Diya", "Isha", "Kavya", "Meera", "Neha", "Priya", "Riya",
  "Rohan", "Siddharth", "Vikram", "Nikhil", "Pooja", "Shruti", "Tanvi", "Karan",
];

const LAST_NAMES = [
  "Sharma", "Verma", "Patel", "Reddy", "Nair", "Iyer", "Kulkarni", "Joshi",
  "Gupta", "Mehta", "Agarwal", "Rao", "Deshmukh", "Bhat", "Choudhary", "Kapoor",
];

const COMPANY_PREFIXES = [
  "Bharat", "Deccan", "Indus", "Sahyadri", "Vindhya", "Narmada", "Cauvery",
  "Surya", "Pragati", "Navratna", "Kaveri", "Maratha", "Swadeshi", "Zenith",
  "Shakti", "Lakshmi", "Trident", "Ganges", "Malabar", "Konkan",
];

const COMPANY_SUFFIXES = [
  "Enterprises", "Logistics Pvt. Ltd.", "Retail Systems", "Industries",
  "Traders", "Supply Chain", "Distributors", "Manufacturing Co.",
];

const PRODUCT_CATEGORIES = [
  { category: "Warehouse Hardware", hsn: "8443", minCost: 350000, maxCost: 2200000 },
  { category: "Packaging & Corrugated", hsn: "4819", minCost: 45000, maxCost: 450000 },
  { category: "Cold-Chain & Thermal", hsn: "3923", minCost: 85000, maxCost: 680000 },
  { category: "RFID & Barcode Sensors", hsn: "8517", minCost: 240000, maxCost: 1450000 },
  { category: "Material Handling", hsn: "8428", minCost: 480000, maxCost: 3200000 },
];

const PRODUCT_NOUNS = [
  "Thermal Label Printer", "RFID Pallet Scanner", "Corrugated Shipping Box",
  "Cold-Chain Insulated Liner", "Heavy-Duty Pallet Wrap", "Industrial Barcode Terminal",
  "Digital Platform Scale", "Tamper-Evident Security Tape", "Modular Conveyor Roller",
  "Automated Strapping Coil", "ESD Protective Bin", "Smart Warehouse Beacon",
  "Air-Pillow Cushion Roll", "Stainless Weighing Indicator", "Battery Hand Pallet Jack",
  "Thermal Receipt Roll", "Kraft Bubble Mailer", "Pallet Corner Protector",
  "Shrink Film Bundle", "Dock Leveler Bumper",
];

const FAILURE_CAUSES = [
  { code: "upi_pin_timeout", reason: "UPI PIN Timeout" },
  { code: "insufficient_funds", reason: "Insufficient Funds" },
  { code: "3ds_challenge_failed", reason: "3DS Challenge Failed" },
  { code: "gateway_rate_limit", reason: "Bank Gateway Rate Limit" },
  { code: "expired_card", reason: "Expired Card" },
  { code: "vpa_invalid", reason: "VPA Invalid" },
];

export interface SyntheticDataset {
  referenceDate: Date;
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    gstin: string;
    city: string;
    state: string;
    currency: string;
    plan: string;
  }>;
  users: Array<{
    id: string;
    email: string;
    fullName: string;
    department: string;
    memberships: Array<{ organizationId: string; role: Role; isDefault: boolean }>;
  }>;
  suppliers: Array<{
    id: string;
    organizationId: string;
    code: string;
    name: string;
    category: string;
    city: string;
    gstin: string;
    leadTimeDays: number;
    reliabilityPct: number;
    avgDiscountPct: number;
    paymentTerms: string;
    preferred: boolean;
  }>;
  products: Array<{
    id: string;
    organizationId: string;
    sku: string;
    name: string;
    category: string;
    hsnCode: string;
    unitCostPaise: number;
    unitPricePaise: number;
    stockOnHand: number;
    reorderPoint: number;
    safetyStock: number;
    dailyRunRateTenths: number;
    warehouse: string;
    preferredSupplierId: string;
  }>;
  customers: Array<{
    id: string;
    organizationId: string;
    code: string;
    name: string;
    email: string;
    phone: string;
    city: string;
    state: string;
    gstin: string;
    tier: CustomerTier;
    health: CustomerHealth;
    lifetimeValuePaise: number;
    ordersCount: number;
  }>;
  orders: Array<{
    id: string;
    organizationId: string;
    customerId: string;
    orderNumber: string;
    status: OrderStatus;
    channel: OrderChannel;
    subtotalPaise: number;
    gstPaise: number;
    totalPaise: number;
    itemsCount: number;
    placedAt: Date;
    items: Array<{
      productId: string;
      quantity: number;
      unitPricePaise: number;
      lineTotalPaise: number;
    }>;
  }>;
  payments: Array<{
    id: string;
    organizationId: string;
    orderId: string;
    transactionRef: string;
    gateway: PaymentGateway;
    methodLabel: string;
    amountPaise: number;
    status: PaymentStatus;
    failureCode: string | null;
    failureReason: string | null;
    attemptedAt: Date;
  }>;
  tickets: Array<{
    id: string;
    organizationId: string;
    customerId: string;
    ticketNumber: string;
    subject: string;
    description: string;
    priority: TicketPriority;
    status: TicketStatus;
    assigneeUserId: string | null;
    slaRemainingHours: number;
    createdAt: Date;
  }>;
  purchaseOrders: Array<{
    id: string;
    organizationId: string;
    supplierId: string;
    poNumber: string;
    status: PurchaseOrderStatus;
    totalPaise: number;
    requiresManagerApproval: boolean;
    notes: string;
    createdByUserId: string;
    createdAt: Date;
    items: Array<{
      productId: string;
      quantity: number;
      unitCostPaise: number;
      lineTotalPaise: number;
    }>;
  }>;
  reports: Array<{
    id: string;
    organizationId: string;
    reportNumber: string;
    title: string;
    category: ReportCategory;
    summary: string;
    payloadJson: Record<string, unknown>;
    workflowId: string | null;
    generatedBy: string;
    verified: boolean;
    createdAt: Date;
  }>;
  notifications: Array<{
    id: string;
    organizationId: string;
    title: string;
    description: string;
    severity: NotificationSeverity;
    href: string;
    read: boolean;
    createdAt: Date;
  }>;
  auditLogs: Array<{
    id: string;
    organizationId: string;
    userId: string;
    actorName: string;
    actorRole: Role;
    actionKey: string;
    targetResource: string;
    outcome: AuditOutcome;
    details: string;
    createdAt: Date;
  }>;
  integrations: Array<{
    id: string;
    organizationId: string;
    key: string;
    name: string;
    category: string;
    status: IntegrationStatus;
  }>;
  actionDefinitions: Array<{
    actionKey: string;
    domain: string;
    description: string;
    riskLevel: ActionRiskLevel;
    allowedRoles: Role[];
    inputSchemaJson: Record<string, unknown>;
  }>;
}

export function buildSyntheticDataset(
  referenceDate = getSeedReferenceDate()
): SyntheticDataset {
  const rng = createRng(20261203);
  const randInt = (min: number, max: number) =>
    Math.floor(rng() * (max - min + 1)) + min;

  // 1. Two Indian Organizations
  const organizations = [
    {
      id: "org_bharatmart",
      name: "BharatMart Retail Pvt. Ltd.",
      slug: "bharatmart-retail",
      gstin: "29AABCB1234F1Z5",
      city: "Bengaluru",
      state: "Karnataka",
      currency: "INR",
      plan: "Enterprise",
    },
    {
      id: "org_deccan_supply",
      name: "Deccan Industrial Supply Co.",
      slug: "deccan-industrial",
      gstin: "36AABCD5678K1Z2",
      city: "Hyderabad",
      state: "Telangana",
      currency: "INR",
      plan: "Enterprise",
    },
  ];

  // 2. Demo Users across all 5 Roles
  const users = [
    {
      id: "usr_ananya_mgr",
      email: "ananya.rao@bharatmart.in",
      fullName: "Ananya Rao",
      department: "Operations & Procurement",
      memberships: [
        { organizationId: "org_bharatmart", role: Role.MANAGER, isDefault: true },
        { organizationId: "org_deccan_supply", role: Role.ANALYST, isDefault: false },
      ],
    },
    {
      id: "usr_rohan_admin",
      email: "rohan.mehta@bharatmart.in",
      fullName: "Rohan Mehta",
      department: "Platform Engineering",
      memberships: [
        { organizationId: "org_bharatmart", role: Role.ADMINISTRATOR, isDefault: true },
        { organizationId: "org_deccan_supply", role: Role.ADMINISTRATOR, isDefault: false },
      ],
    },
    {
      id: "usr_kavya_analyst",
      email: "kavya.iyer@bharatmart.in",
      fullName: "Kavya Iyer",
      department: "Revenue & Payment Analytics",
      memberships: [
        { organizationId: "org_bharatmart", role: Role.ANALYST, isDefault: true },
      ],
    },
    {
      id: "usr_vikram_support",
      email: "vikram.nair@bharatmart.in",
      fullName: "Vikram Nair",
      department: "Customer Success",
      memberships: [
        { organizationId: "org_bharatmart", role: Role.SUPPORT_EXECUTIVE, isDefault: true },
      ],
    },
    {
      id: "usr_priya_viewer",
      email: "priya.sharma@bharatmart.in",
      fullName: "Priya Sharma",
      department: "Executive Finance",
      memberships: [
        { organizationId: "org_bharatmart", role: Role.VIEWER, isDefault: true },
      ],
    },
    {
      id: "usr_siddharth_deccan",
      email: "siddharth.kulkarni@deccansupply.in",
      fullName: "Siddharth Kulkarni",
      department: "Supply Operations",
      memberships: [
        { organizationId: "org_deccan_supply", role: Role.MANAGER, isDefault: true },
      ],
    },
  ];

  // 3. 20 Indian Suppliers (12 for org 1, 8 for org 2)
  const suppliers: SyntheticDataset["suppliers"] = [];
  for (let i = 0; i < 20; i++) {
    const orgId = i < 12 ? organizations[0].id : organizations[1].id;
    const loc = INDIAN_CITIES[i % INDIAN_CITIES.length];
    const cat = PRODUCT_CATEGORIES[i % PRODUCT_CATEGORIES.length];
    suppliers.push({
      id: `sup_${String(i + 1).padStart(3, "0")}`,
      organizationId: orgId,
      code: `SUP-${101 + i}`,
      name: `${COMPANY_PREFIXES[i % COMPANY_PREFIXES.length]} ${
        i % 2 === 0 ? "Industrial Solutions" : "Packaging & Trade Pvt. Ltd."
      }`,
      category: cat.category,
      city: loc.city,
      gstin: `27AABCS${1000 + i}A1Z${i % 9}`,
      leadTimeDays: randInt(2, 8),
      reliabilityPct: randInt(890, 992),
      avgDiscountPct: randInt(35, 120),
      paymentTerms: i % 3 === 0 ? "Net 45" : i % 2 === 0 ? "Net 30" : "Net 15",
      preferred: i % 3 === 0,
    });
  }

  // 4. 100 Products + Inventory (60 for org 1, 40 for org 2)
  const warehouses = ["BLR-FC-01", "BOM-HUB-02", "DEL-NORTH-03", "HYD-SOUTH-01"];
  const products: SyntheticDataset["products"] = [];
  for (let i = 0; i < 100; i++) {
    const orgId = i < 60 ? organizations[0].id : organizations[1].id;
    const orgSuppliers = suppliers.filter((s) => s.organizationId === orgId);
    const cat = PRODUCT_CATEGORIES[i % PRODUCT_CATEGORIES.length];
    const noun = PRODUCT_NOUNS[i % PRODUCT_NOUNS.length];
    const series = Math.floor(i / PRODUCT_NOUNS.length) + 1;
    const unitCostPaise = randInt(cat.minCost, cat.maxCost);
    const unitPricePaise = Math.round(unitCostPaise * (1.32 + rng() * 0.35));
    const dailyRunRateTenths = randInt(15, 75); // 1.5 to 7.5 units/day

    // Ensure clear inventory shortages (<=7 days runway) on first 10 items per org
    const orgIdx = i < 60 ? i : i - 60;
    const isShortage = orgIdx < 8;
    const targetDays = isShortage ? randInt(2, 6) : randInt(14, 55);
    const stockOnHand = Math.max(
      2,
      Math.round((dailyRunRateTenths / 10) * targetDays)
    );
    const reorderPoint = Math.round((dailyRunRateTenths / 10) * 10);

    products.push({
      id: `prd_${String(i + 1).padStart(3, "0")}`,
      organizationId: orgId,
      sku: `IN-SKU-${2001 + i}`,
      name: `${noun} Series-${series} (${cat.category.split(" ")[0]})`,
      category: cat.category,
      hsnCode: cat.hsn,
      unitCostPaise,
      unitPricePaise,
      stockOnHand,
      reorderPoint,
      safetyStock: Math.max(5, Math.round(reorderPoint * 0.5)),
      dailyRunRateTenths,
      warehouse: warehouses[i % warehouses.length],
      preferredSupplierId: orgSuppliers[i % orgSuppliers.length].id,
    });
  }

  // 5. 300 Indian Customers (180 for org 1, 120 for org 2)
  const customers: SyntheticDataset["customers"] = [];
  for (let i = 0; i < 300; i++) {
    const orgId = i < 180 ? organizations[0].id : organizations[1].id;
    const loc = INDIAN_CITIES[i % INDIAN_CITIES.length];
    const isB2B = i % 3 !== 0;
    const fn = FIRST_NAMES[i % FIRST_NAMES.length];
    const ln = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const name = isB2B
      ? `${COMPANY_PREFIXES[i % COMPANY_PREFIXES.length]} ${
          COMPANY_SUFFIXES[i % COMPANY_SUFFIXES.length]
        } #${i + 1}`
      : `${fn} ${ln}`;
    const emailHandle = `${fn.toLowerCase()}.${ln.toLowerCase()}.${i + 1}`;
    const tier =
      i % 7 === 0
        ? CustomerTier.ENTERPRISE
        : i % 3 === 0
        ? CustomerTier.MID_MARKET
        : CustomerTier.GROWTH;

    customers.push({
      id: `cust_${String(i + 1).padStart(3, "0")}`,
      organizationId: orgId,
      code: `CUST-${3001 + i}`,
      name,
      email: `${emailHandle}@${isB2B ? "indcorp.in" : "mail.in"}`,
      phone: `+91 98${String(10000000 + i * 1973).slice(0, 8)}`,
      city: loc.city,
      state: loc.state,
      gstin: `29AAACC${2000 + i}M1Z${i % 9}`,
      tier,
      health: i % 9 === 0 ? CustomerHealth.AT_RISK : CustomerHealth.HEALTHY,
      lifetimeValuePaise: 0,
      ordersCount: 0,
    });
  }

  // 6. 1,500 Orders + 1,500 Payments (950 for org 1, 550 for org 2)
  const orders: SyntheticDataset["orders"] = [];
  const payments: SyntheticDataset["payments"] = [];
  const gateways = [
    PaymentGateway.RAZORPAY_SIM,
    PaymentGateway.CASHFREE_SIM,
    PaymentGateway.PAYU_SIM,
    PaymentGateway.UPI_DIRECT_SIM,
  ];
  const channels = [
    OrderChannel.WEB_STOREFRONT,
    OrderChannel.B2B_PORTAL,
    OrderChannel.API_CHECKOUT,
  ];
  const methods = [
    "UPI · GPay / PhonePe",
    "RuPay Corporate •••• 4192",
    "HDFC NetBanking",
    "ICICI Corporate Visa •••• 8821",
    "SBI Business Card •••• 3044",
  ];

  const customerMap = new Map(customers.map((c) => [c.id, c]));

  for (let i = 0; i < 1500; i++) {
    const orgId = i < 950 ? organizations[0].id : organizations[1].id;
    const orgCustomers = customers.filter((c) => c.organizationId === orgId);
    const orgProducts = products.filter((p) => p.organizationId === orgId);
    const customer = orgCustomers[i % orgCustomers.length];

    // Spread orders over trailing 60 days; bias recent 7 days for rich investigation data
    const daysAgo = i < 240 ? randInt(0, 6) : randInt(7, 59);
    const hoursAgo = randInt(0, 23);
    const placedAt = new Date(
      referenceDate.getTime() - (daysAgo * 24 + hoursAgo) * 3600 * 1000
    );

    const lineCount = randInt(1, 3);
    const items: SyntheticDataset["orders"][number]["items"] = [];
    let subtotalPaise = 0;
    let itemsCount = 0;

    for (let li = 0; li < lineCount; li++) {
      // Pick slightly lower sales on last 5 org products to create worst-performing SKUs
      const pIdx =
        daysAgo < 30 && rng() < 0.85
          ? randInt(0, orgProducts.length - 6)
          : randInt(0, orgProducts.length - 1);
      const prod = orgProducts[pIdx];
      const qty = randInt(1, 6);
      const lineTotal = prod.unitPricePaise * qty;
      subtotalPaise += lineTotal;
      itemsCount += qty;
      items.push({
        productId: prod.id,
        quantity: qty,
        unitPricePaise: prod.unitPricePaise,
        lineTotalPaise: lineTotal,
      });
    }

    const gstPaise = Math.round(subtotalPaise * 0.18);
    const totalPaise = subtotalPaise + gstPaise;

    // ~7% failed payments overall, ~18% in recent 7 days for rich root-cause investigation
    const failChance = daysAgo <= 6 ? 0.18 : 0.05;
    const isFailed = rng() < failChance;
    const isRefunded = !isFailed && rng() < 0.025;

    const orderStatus = isFailed
      ? OrderStatus.PENDING_PAYMENT
      : isRefunded
      ? OrderStatus.CANCELLED
      : daysAgo === 0
      ? OrderStatus.PROCESSING
      : OrderStatus.FULFILLED;

    const paymentStatus = isFailed
      ? PaymentStatus.FAILED
      : isRefunded
      ? PaymentStatus.REFUNDED
      : PaymentStatus.SUCCEEDED;

    const orderId = `ord_${String(i + 1).padStart(4, "0")}`;
    orders.push({
      id: orderId,
      organizationId: orgId,
      customerId: customer.id,
      orderNumber: `ORD-${50001 + i}`,
      status: orderStatus,
      channel: channels[i % channels.length],
      subtotalPaise,
      gstPaise,
      totalPaise,
      itemsCount,
      placedAt,
      items,
    });

    const cause = isFailed ? FAILURE_CAUSES[i % FAILURE_CAUSES.length] : null;
    payments.push({
      id: `pay_${String(i + 1).padStart(4, "0")}`,
      organizationId: orgId,
      orderId,
      transactionRef: `TXN-${80001 + i}`,
      gateway: gateways[i % gateways.length],
      methodLabel: methods[i % methods.length],
      amountPaise: totalPaise,
      status: paymentStatus,
      failureCode: cause?.code ?? null,
      failureReason: cause?.reason ?? null,
      attemptedAt: new Date(placedAt.getTime() + 90 * 1000),
    });

    if (paymentStatus === PaymentStatus.SUCCEEDED) {
      const cRef = customerMap.get(customer.id);
      if (cRef) {
        cRef.lifetimeValuePaise += totalPaise;
        cRef.ordersCount += 1;
      }
    }
  }

  // 7. 150 Support Tickets (95 for org 1, 55 for org 2)
  const ticketSubjects = [
    "UPI intent verification timed out during B2B checkout",
    "GST invoice mismatch on multi-warehouse dispatch",
    "Delayed e-Way bill generation for shipment",
    "Request to update NEFT/RTGS settlement bank details",
    "Urgent stock allocation check for SKU replenishment",
    "Portal SSO login loop reported by warehouse supervisor",
  ];
  const tickets: SyntheticDataset["tickets"] = [];
  for (let i = 0; i < 150; i++) {
    const orgId = i < 95 ? organizations[0].id : organizations[1].id;
    const orgCustomers = customers.filter((c) => c.organizationId === orgId);
    const cust = orgCustomers[i % orgCustomers.length];
    const priority =
      i % 10 === 0
        ? TicketPriority.CRITICAL
        : i % 4 === 0
        ? TicketPriority.HIGH
        : i % 2 === 0
        ? TicketPriority.MEDIUM
        : TicketPriority.LOW;
    const status =
      i % 5 === 0
        ? TicketStatus.OPEN
        : i % 3 === 0
        ? TicketStatus.IN_PROGRESS
        : TicketStatus.RESOLVED;
    const assigneeUserId =
      status === TicketStatus.OPEN &&
      (priority === TicketPriority.CRITICAL || priority === TicketPriority.HIGH)
        ? null
        : orgId === organizations[0].id
        ? "usr_vikram_support"
        : "usr_siddharth_deccan";

    tickets.push({
      id: `tkt_${String(i + 1).padStart(3, "0")}`,
      organizationId: orgId,
      customerId: cust.id,
      ticketNumber: `TKT-${7001 + i}`,
      subject: `${ticketSubjects[i % ticketSubjects.length]} (#${7001 + i})`,
      description: `Reported by ${cust.name} (${cust.city}) regarding order fulfillment and billing workflow.`,
      priority,
      status,
      assigneeUserId,
      slaRemainingHours:
        priority === TicketPriority.CRITICAL
          ? 2
          : priority === TicketPriority.HIGH
          ? 6
          : 24,
      createdAt: new Date(
        referenceDate.getTime() - randInt(1, 300) * 3600 * 1000
      ),
    });
  }

  // 8. Purchase Order Drafts (prioritized replenishment POs)
  const purchaseOrders: SyntheticDataset["purchaseOrders"] = [
    {
      id: "po_seed_1",
      organizationId: organizations[0].id,
      supplierId: suppliers[0].id,
      poNumber: "PO-2026-901",
      status: PurchaseOrderStatus.PENDING_APPROVAL,
      totalPaise: products[0].unitCostPaise * 40 + products[1].unitCostPaise * 30,
      requiresManagerApproval: true,
      notes: "Automated 7-day stockout replenishment draft pending Manager approval.",
      createdByUserId: "usr_ananya_mgr",
      createdAt: new Date(referenceDate.getTime() - 2 * 3600 * 1000),
      items: [
        {
          productId: products[0].id,
          quantity: 40,
          unitCostPaise: products[0].unitCostPaise,
          lineTotalPaise: products[0].unitCostPaise * 40,
        },
        {
          productId: products[1].id,
          quantity: 30,
          unitCostPaise: products[1].unitCostPaise,
          lineTotalPaise: products[1].unitCostPaise * 30,
        },
      ],
    },
    {
      id: "po_seed_2",
      organizationId: organizations[0].id,
      supplierId: suppliers[1].id,
      poNumber: "PO-2026-902",
      status: PurchaseOrderStatus.SUBMITTED,
      totalPaise: products[2].unitCostPaise * 60,
      requiresManagerApproval: true,
      notes: "Approved corrugated packaging restock dispatched to supplier.",
      createdByUserId: "usr_ananya_mgr",
      createdAt: new Date(referenceDate.getTime() - 28 * 3600 * 1000),
      items: [
        {
          productId: products[2].id,
          quantity: 60,
          unitCostPaise: products[2].unitCostPaise,
          lineTotalPaise: products[2].unitCostPaise * 60,
        },
      ],
    },
  ];

  // 9. Persistent Reports
  const reports: SyntheticDataset["reports"] = [
    {
      id: "rpt_seed_1",
      organizationId: organizations[0].id,
      reportNumber: "RPT-2041",
      title: "7-Day Failed Payment Root-Cause Analysis (INR)",
      category: ReportCategory.PAYMENT_AUDIT,
      summary:
        "Analyzed trailing 7-day failed Razorpay, Cashfree, PayU, and UPI Direct transactions across BharatMart Retail.",
      payloadJson: { windowDays: 7, currency: "INR" },
      workflowId: null,
      generatedBy: "IntentFlow Deterministic Service",
      verified: true,
      createdAt: new Date(referenceDate.getTime() - 3 * 3600 * 1000),
    },
    {
      id: "rpt_seed_2",
      organizationId: organizations[0].id,
      reportNumber: "RPT-2040",
      title: "7-Day Stockout Forecast & Supplier Allocation",
      category: ReportCategory.INVENTORY_FORECAST,
      summary:
        "Identified 8 SKUs below 7-day inventory runway across BLR-FC-01 and BOM-HUB-02; mapped preferred suppliers.",
      payloadJson: { horizonDays: 7 },
      workflowId: null,
      generatedBy: "Inventory Forecast Service",
      verified: true,
      createdAt: new Date(referenceDate.getTime() - 18 * 3600 * 1000),
    },
  ];

  // 10. Notifications
  const notifications: SyntheticDataset["notifications"] = [
    {
      id: "not_seed_1",
      organizationId: organizations[0].id,
      title: "Purchase Order PO-2026-901 awaiting Manager approval",
      description: "7-day stockout replenishment draft requires Manager or Administrator authorization.",
      severity: NotificationSeverity.WARNING,
      href: "/purchase-orders",
      read: false,
      createdAt: new Date(referenceDate.getTime() - 2 * 3600 * 1000),
    },
    {
      id: "not_seed_2",
      organizationId: organizations[0].id,
      title: "8 SKUs below 7-day stockout threshold",
      description: "Critical inventory runway detected across Bengaluru and Mumbai fulfillment centers.",
      severity: NotificationSeverity.ERROR,
      href: "/inventory",
      read: false,
      createdAt: new Date(referenceDate.getTime() - 5 * 3600 * 1000),
    },
    {
      id: "not_seed_3",
      organizationId: organizations[0].id,
      title: "Payment Failure Audit RPT-2041 verified",
      description: "Trailing 7-day UPI & card failure summary verified against ledger records.",
      severity: NotificationSeverity.SUCCESS,
      href: "/reports",
      read: true,
      createdAt: new Date(referenceDate.getTime() - 3 * 3600 * 1000),
    },
  ];

  // 11. Audit Logs & Integrations & Action Definitions
  const auditLogs: SyntheticDataset["auditLogs"] = [
    {
      id: "aud_seed_1",
      organizationId: organizations[0].id,
      userId: "usr_ananya_mgr",
      actorName: "Ananya Rao",
      actorRole: Role.MANAGER,
      actionKey: "purchaseOrders.createDraft",
      targetResource: "PO-2026-901",
      outcome: AuditOutcome.PENDING,
      details: "Draft PO persisted; submission gated for Manager approval.",
      createdAt: new Date(referenceDate.getTime() - 2 * 3600 * 1000),
    },
    {
      id: "aud_seed_2",
      organizationId: organizations[0].id,
      userId: "usr_kavya_analyst",
      actorName: "Kavya Iyer",
      actorRole: Role.ANALYST,
      actionKey: "payments.queryFailed",
      targetResource: "RPT-2041",
      outcome: AuditOutcome.VERIFIED,
      details: "Generated 7-day INR failed payment audit report.",
      createdAt: new Date(referenceDate.getTime() - 3 * 3600 * 1000),
    },
  ];

  const integrations: SyntheticDataset["integrations"] = [
    {
      id: "int_seed_1",
      organizationId: organizations[0].id,
      key: "razorpay_sim",
      name: "Razorpay Simulated Gateway",
      category: "Payments",
      status: IntegrationStatus.ACTIVE,
    },
    {
      id: "int_seed_2",
      organizationId: organizations[0].id,
      key: "gst_einvoice_sim",
      name: "GST & e-Way Bill Adapter (Sim)",
      category: "Compliance",
      status: IntegrationStatus.ACTIVE,
    },
  ];

  const actionDefinitions: SyntheticDataset["actionDefinitions"] = [
    {
      actionKey: "payments.queryFailed",
      domain: "Payments",
      description: "Query failed INR payment transactions over a bounded day window.",
      riskLevel: ActionRiskLevel.READ,
      allowedRoles: [Role.ANALYST, Role.MANAGER, Role.ADMINISTRATOR],
      inputSchemaJson: { windowDays: "number" },
    },
    {
      actionKey: "payments.deleteRecord",
      domain: "Payments",
      description: "Permanently blocked by immutable financial audit policy.",
      riskLevel: ActionRiskLevel.BLOCKED,
      allowedRoles: [],
      inputSchemaJson: { paymentId: "string" },
    },
    {
      actionKey: "inventory.forecastStockouts",
      domain: "Inventory",
      description: "Compute days-until-stockout from stock on hand and trailing run rate.",
      riskLevel: ActionRiskLevel.READ,
      allowedRoles: [Role.VIEWER, Role.ANALYST, Role.MANAGER, Role.ADMINISTRATOR],
      inputSchemaJson: { maxDays: "number" },
    },
    {
      actionKey: "purchaseOrders.createDraft",
      domain: "Procurement",
      description: "Create draft purchase order mapped to preferred supplier.",
      riskLevel: ActionRiskLevel.WRITE,
      allowedRoles: [Role.MANAGER, Role.ADMINISTRATOR],
      inputSchemaJson: { supplierId: "string", items: "array" },
    },
    {
      actionKey: "purchaseOrders.approveAndSubmit",
      domain: "Procurement",
      description: "Approve and submit purchase order (Manager/Admin gate).",
      riskLevel: ActionRiskLevel.APPROVAL_REQUIRED,
      allowedRoles: [Role.MANAGER, Role.ADMINISTRATOR],
      inputSchemaJson: { purchaseOrderId: "string" },
    },
    {
      actionKey: "tickets.assignOwner",
      domain: "Support",
      description: "Assign unresolved support ticket to support staff.",
      riskLevel: ActionRiskLevel.WRITE,
      allowedRoles: [Role.SUPPORT_EXECUTIVE, Role.MANAGER, Role.ADMINISTRATOR],
      inputSchemaJson: { ticketId: "string", assigneeUserId: "string" },
    },
    {
      actionKey: "reports.createPaymentAudit",
      domain: "Reports",
      description: "Persist auditable payment failure report in INR.",
      riskLevel: ActionRiskLevel.WRITE,
      allowedRoles: [Role.ANALYST, Role.MANAGER, Role.ADMINISTRATOR],
      inputSchemaJson: { windowDays: "number" },
    },
  ];

  return {
    referenceDate,
    organizations,
    users,
    suppliers,
    products,
    customers,
    orders,
    payments,
    tickets,
    purchaseOrders,
    reports,
    notifications,
    auditLogs,
    integrations,
    actionDefinitions,
  };
}

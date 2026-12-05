import {
  AuditOutcome,
  NotificationSeverity,
  OrderStatus,
  ReportCategory,
  TicketStatus,
} from "@prisma/client";
import type { AuthContext } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { listPayments } from "@/lib/services/payments.service";
import { formatINRFromPaise } from "@/lib/format";

export async function listOrders(
  organizationId: string,
  options?: { status?: string; limit?: number }
) {
  const limit = Math.min(options?.limit ?? 100, 300);

  if (isDatabaseConfigured() && prisma) {
    const status =
      options?.status && options.status !== "all"
        ? (options.status.toUpperCase().replace(" ", "_") as OrderStatus)
        : undefined;

    const rows = await prisma.order.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {}),
      },
      include: {
        customer: { select: { name: true, email: true, city: true } },
        payments: { select: { status: true }, take: 1 },
      },
      orderBy: { placedAt: "desc" },
      take: limit,
    });

    return {
      dataSource: "database" as const,
      orders: rows.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customer.name,
        customerEmail: o.customer.email,
        customerCity: o.customer.city,
        totalPaise: o.totalPaise,
        itemsCount: o.itemsCount,
        status: o.status,
        paymentStatus: o.payments[0]?.status ?? "PENDING",
        channel: o.channel,
        placedAt: o.placedAt.toISOString(),
      })),
    };
  }

  const store = getMemoryStore();
  const custMap = new Map(store.customers.map((c) => [c.id, c]));
  const payMap = new Map(store.payments.map((p) => [p.orderId, p.status]));

  const orders = store.orders
    .filter((o) => o.organizationId === organizationId)
    .filter((o) =>
      !options?.status || options.status === "all"
        ? true
        : o.status.toLowerCase() ===
          options.status.toLowerCase().replace(" ", "_")
    )
    .sort((a, b) => b.placedAt.getTime() - a.placedAt.getTime())
    .slice(0, limit)
    .map((o) => {
      const c = custMap.get(o.customerId);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: c?.name ?? "Customer",
        customerEmail: c?.email ?? "",
        customerCity: c?.city ?? "",
        totalPaise: o.totalPaise,
        itemsCount: o.itemsCount,
        status: o.status,
        paymentStatus: payMap.get(o.id) ?? "PENDING",
        channel: o.channel,
        placedAt: o.placedAt.toISOString(),
      };
    });

  return { dataSource: "local-seeded-fallback" as const, orders };
}

export async function listCustomers(organizationId: string, limit = 100) {
  if (isDatabaseConfigured() && prisma) {
    const rows = await prisma.customer.findMany({
      where: { organizationId },
      include: {
        _count: { select: { tickets: { where: { status: { not: TicketStatus.RESOLVED } } } } },
      },
      orderBy: { lifetimeValuePaise: "desc" },
      take: limit,
    });
    return {
      dataSource: "database" as const,
      customers: rows.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        email: c.email,
        city: c.city,
        state: c.state,
        tier: c.tier,
        health: c.health,
        lifetimeValuePaise: c.lifetimeValuePaise,
        ordersCount: c.ordersCount,
        openTickets: c._count.tickets,
      })),
    };
  }

  const store = getMemoryStore();
  const customers = store.customers
    .filter((c) => c.organizationId === organizationId)
    .sort((a, b) => b.lifetimeValuePaise - a.lifetimeValuePaise)
    .slice(0, limit)
    .map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      email: c.email,
      city: c.city,
      state: c.state,
      tier: c.tier,
      health: c.health,
      lifetimeValuePaise: c.lifetimeValuePaise,
      ordersCount: c.ordersCount,
      openTickets: store.tickets.filter(
        (t) =>
          t.organizationId === organizationId &&
          t.customerId === c.id &&
          t.status !== TicketStatus.RESOLVED
      ).length,
    }));

  return { dataSource: "local-seeded-fallback" as const, customers };
}

export async function listSupportTickets(
  organizationId: string,
  options?: { filter?: string; limit?: number }
) {
  const limit = Math.min(options?.limit ?? 100, 200);

  if (isDatabaseConfigured() && prisma) {
    const rows = await prisma.supportTicket.findMany({
      where: {
        organizationId,
        ...(options?.filter === "unassigned"
          ? { assigneeUserId: null, status: { not: TicketStatus.RESOLVED } }
          : options?.filter && options.filter !== "all"
          ? { status: options.filter.toUpperCase().replace(" ", "_") as TicketStatus }
          : {}),
      },
      include: {
        customer: { select: { name: true } },
        assignee: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return {
      dataSource: "database" as const,
      tickets: rows.map((t) => ({
        id: t.id,
        ticketNumber: t.ticketNumber,
        subject: t.subject,
        customerName: t.customer.name,
        priority: t.priority,
        status: t.status,
        assignee: t.assignee?.fullName ?? null,
        assigneeUserId: t.assigneeUserId,
        slaRemainingHours: t.slaRemainingHours,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  const store = getMemoryStore();
  const custMap = new Map(store.customers.map((c) => [c.id, c.name]));
  const userMap = new Map(store.users.map((u) => [u.id, u.fullName]));

  const tickets = store.tickets
    .filter((t) => t.organizationId === organizationId)
    .filter((t) => {
      if (options?.filter === "unassigned") {
        return !t.assigneeUserId && t.status !== TicketStatus.RESOLVED;
      }
      if (options?.filter && options.filter !== "all") {
        return (
          t.status.toLowerCase() ===
          options.filter.toLowerCase().replace(" ", "_")
        );
      }
      return true;
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit)
    .map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      customerName: custMap.get(t.customerId) ?? "Customer",
      priority: t.priority,
      status: t.status,
      assignee: t.assigneeUserId ? userMap.get(t.assigneeUserId) ?? null : null,
      assigneeUserId: t.assigneeUserId,
      slaRemainingHours: t.slaRemainingHours,
      createdAt: t.createdAt.toISOString(),
    }));

  return { dataSource: "local-seeded-fallback" as const, tickets };
}

export async function assignSupportTicket(
  ctx: AuthContext,
  ticketId: string,
  assigneeUserId?: string
) {
  const targetAssigneeId = assigneeUserId || ctx.userId;

  if (isDatabaseConfigured() && prisma) {
    const existing = await prisma.supportTicket.findFirstOrThrow({
      where: { id: ticketId, organizationId: ctx.organizationId },
    });
    const updated = await prisma.supportTicket.update({
      where: { id: existing.id },
      data: {
        assigneeUserId: targetAssigneeId,
        status: TicketStatus.IN_PROGRESS,
      },
      include: {
        customer: { select: { name: true } },
        assignee: { select: { fullName: true } },
      },
    });
    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        actionKey: "tickets.assignOwner",
        targetResource: updated.ticketNumber,
        outcome: AuditOutcome.VERIFIED,
        details: `Assigned ${updated.ticketNumber} to ${updated.assignee?.fullName ?? targetAssigneeId}.`,
      },
    });

    return {
      id: updated.id,
      ticketNumber: updated.ticketNumber,
      subject: updated.subject,
      customerName: updated.customer.name,
      priority: updated.priority,
      status: updated.status,
      assignee: updated.assignee?.fullName ?? ctx.fullName,
      assigneeUserId: updated.assigneeUserId,
      slaRemainingHours: updated.slaRemainingHours,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  const store = getMemoryStore();
  const t = store.tickets.find(
    (row) => row.id === ticketId && row.organizationId === ctx.organizationId
  );
  if (!t) throw new Error("Ticket not found in organization");
  t.assigneeUserId = targetAssigneeId;
  t.status = TicketStatus.IN_PROGRESS;
  const userMap = new Map(store.users.map((u) => [u.id, u.fullName]));
  const custMap = new Map(store.customers.map((c) => [c.id, c.name]));

  return {
    id: t.id,
    ticketNumber: t.ticketNumber,
    subject: t.subject,
    customerName: custMap.get(t.customerId) ?? "Customer",
    priority: t.priority,
    status: t.status,
    assignee: userMap.get(targetAssigneeId) ?? ctx.fullName,
    assigneeUserId: t.assigneeUserId,
    slaRemainingHours: t.slaRemainingHours,
    createdAt: t.createdAt.toISOString(),
  };
}

export async function listReports(organizationId: string) {
  if (isDatabaseConfigured() && prisma) {
    const rows = await prisma.report.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    });
    return {
      dataSource: "database" as const,
      reports: rows.map((r) => ({
        id: r.id,
        reportNumber: r.reportNumber,
        title: r.title,
        category: r.category,
        summary: r.summary,
        payloadJson: r.payloadJson,
        generatedBy: r.generatedBy,
        workflowId: r.workflowId,
        verified: r.verified,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  const store = getMemoryStore();
  return {
    dataSource: "local-seeded-fallback" as const,
    reports: store.reports
      .filter((r) => r.organizationId === organizationId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
  };
}

export async function generatePaymentFailureReport(
  ctx: AuthContext,
  windowDaysOrOptions:
    | number
    | {
        windowDays?: number;
        fromIso?: string;
        toIso?: string;
        idempotencyKey?: string;
        workflowId?: string;
      } = 7
) {
  const opts =
    typeof windowDaysOrOptions === "number"
      ? { windowDays: windowDaysOrOptions }
      : windowDaysOrOptions;
  const windowDays = opts.windowDays ?? 7;

  if (opts.idempotencyKey && isDatabaseConfigured() && prisma) {
    const existing = await prisma.report.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: ctx.organizationId,
          idempotencyKey: opts.idempotencyKey,
        },
      },
    });
    if (existing) {
      return {
        ...existing,
        createdAt: existing.createdAt.toISOString(),
      };
    }
  }

  const { analysis } = await listPayments(ctx.organizationId, {
    status: "FAILED",
    windowDays,
    fromIso: opts.fromIso,
    toIso: opts.toIso,
  });
  const topCausesText = analysis.causes
    .slice(0, 3)
    .map((c) => `${c.cause} (${c.count})`)
    .join(", ");

  const reportNumber = `RPT-${Math.floor(2100 + Math.random() * 899)}`;
  const summary = `Analyzed ${analysis.failedCount} failed INR payments (${formatINRFromPaise(
    analysis.failedVolumePaise
  )}) over the trailing ${windowDays} days. Top causes: ${topCausesText || "None"}.`;

  if (isDatabaseConfigured() && prisma) {
    const created = await prisma.report.create({
      data: {
        organizationId: ctx.organizationId,
        reportNumber,
        title: `${windowDays}-Day Failed Payment Root-Cause Report`,
        category: ReportCategory.PAYMENT_AUDIT,
        summary,
        payloadJson: {
          ...analysis,
          fromIso: opts.fromIso ?? null,
          toIso: opts.toIso ?? null,
        } as unknown as object,
        workflowId: opts.workflowId ?? null,
        idempotencyKey: opts.idempotencyKey ?? null,
        generatedBy: `${ctx.fullName} (${ctx.roleLabel})`,
        verified: true,
      },
    });
    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        workflowId: opts.workflowId ?? null,
        actionKey: "reports.generate",
        targetResource: created.reportNumber,
        outcome: AuditOutcome.VERIFIED,
        details: summary,
      },
    });
    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
    };
  }

  const store = getMemoryStore();
  const created = {
    id: `rpt_${Date.now()}`,
    organizationId: ctx.organizationId,
    reportNumber,
    title: `${windowDays}-Day Failed Payment Root-Cause Report`,
    category: ReportCategory.PAYMENT_AUDIT,
    summary,
    payloadJson: analysis as unknown as Record<string, unknown>,
    workflowId: opts.workflowId ?? null,
    generatedBy: `${ctx.fullName} (${ctx.roleLabel})`,
    verified: true,
    createdAt: new Date(),
  };
  store.reports.unshift(created);
  return {
    ...created,
    createdAt: created.createdAt.toISOString(),
  };
}

const DEPARTMENT_ALIASES: Record<string, string[]> = {
  finance: ["Executive Finance", "Revenue & Payment Analytics", "Finance"],
  operations: ["Operations & Procurement", "Supply Operations", "Operations"],
  procurement: ["Operations & Procurement", "Supply Operations"],
  support: ["Customer Success", "Support"],
  engineering: ["Platform Engineering"],
  executive: ["Executive Finance", "Operations & Procurement"],
};

export async function resolveDepartmentAudience(
  organizationId: string,
  department: string
): Promise<{
  resolved: boolean;
  canonicalDepartment: string;
  recipients: Array<{ userId: string; fullName: string; email: string; department: string }>;
  reason?: string;
}> {
  const key = department.trim().toLowerCase().replace(/\s+department$/, "");
  const matchedDepts = DEPARTMENT_ALIASES[key];
  if (!matchedDepts) {
    return {
      resolved: false,
      canonicalDepartment: department,
      recipients: [],
      reason: `Department "${department}" could not be mapped to an authorized tenant recipient group.`,
    };
  }

  const canonicalDepartment =
    key.charAt(0).toUpperCase() + key.slice(1) + " Department";

  if (isDatabaseConfigured() && prisma) {
    const memberships = await prisma.organizationMembership.findMany({
      where: {
        organizationId,
        user: {
          isActive: true,
          department: { in: matchedDepts },
        },
      },
      include: {
        user: {
          select: { id: true, fullName: true, email: true, department: true },
        },
      },
    });

    if (memberships.length === 0) {
      return {
        resolved: false,
        canonicalDepartment,
        recipients: [],
        reason: `No active users in organization belong to ${canonicalDepartment}.`,
      };
    }

    return {
      resolved: true,
      canonicalDepartment,
      recipients: memberships.map((m) => ({
        userId: m.user.id,
        fullName: m.user.fullName,
        email: m.user.email,
        department: m.user.department ?? canonicalDepartment,
      })),
    };
  }

  const store = getMemoryStore();
  const recipients = store.users
    .filter(
      (u) =>
        u.memberships.some((m) => m.organizationId === organizationId) &&
        matchedDepts.includes(u.department)
    )
    .map((u) => ({
      userId: u.id,
      fullName: u.fullName,
      email: u.email,
      department: u.department,
    }));

  if (recipients.length === 0) {
    return {
      resolved: false,
      canonicalDepartment,
      recipients: [],
      reason: `No active users in organization belong to ${canonicalDepartment}.`,
    };
  }

  return { resolved: true, canonicalDepartment, recipients };
}

export async function notifyDepartment(
  ctx: AuthContext,
  input: {
    department: string;
    title: string;
    message: string;
    reportId?: string;
    reportNumber?: string;
    severity?: "INFO" | "WARNING" | "ERROR" | "SUCCESS";
    href?: string;
    workflowId?: string;
    idempotencyKey?: string;
  }
) {
  const audience = await resolveDepartmentAudience(
    ctx.organizationId,
    input.department
  );
  if (!audience.resolved) {
    throw new Error(
      audience.reason ||
        `Unable to resolve authorized recipients for ${input.department}.`
    );
  }

  const recipientSummary = audience.recipients
    .map((r) => `${r.fullName} (${r.email})`)
    .join(", ");
  const reportTag = input.reportNumber
    ? ` [Report: ${input.reportNumber}]`
    : input.reportId
    ? ` [Report ID: ${input.reportId}]`
    : "";
  const fullTitle = `[${audience.canonicalDepartment}] ${input.title}${reportTag}`;
  const fullDescription = `${input.message} — Audience: ${recipientSummary}. (In-app tenant notification; no external email delivery.)`;
  const severity = (input.severity ?? "WARNING") as NotificationSeverity;
  const href = input.href || "/reports";

  if (isDatabaseConfigured() && prisma) {
    if (input.idempotencyKey) {
      const existingAudit = await prisma.auditLog.findFirst({
        where: {
          organizationId: ctx.organizationId,
          actionKey: "notifications.notifyDepartment",
          targetResource: input.idempotencyKey,
        },
      });
      if (existingAudit) {
        const existingNotif = await prisma.notification.findFirst({
          where: {
            organizationId: ctx.organizationId,
            title: fullTitle,
          },
          orderBy: { createdAt: "desc" },
        });
        if (existingNotif) {
          return {
            notification: {
              ...existingNotif,
              createdAt: existingNotif.createdAt.toISOString(),
            },
            audience: audience.canonicalDepartment,
            recipients: audience.recipients,
            deliveryChannel: "in-app" as const,
            deduplicated: true,
          };
        }
      }
    }

    const created = await prisma.notification.create({
      data: {
        organizationId: ctx.organizationId,
        title: fullTitle,
        description: fullDescription,
        severity,
        href,
        read: false,
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        workflowId: input.workflowId ?? null,
        actionKey: "notifications.notifyDepartment",
        targetResource: input.idempotencyKey || created.id,
        outcome: AuditOutcome.VERIFIED,
        details: `Persisted in-app notification ${created.id} for ${audience.canonicalDepartment}${reportTag}.`,
      },
    });

    return {
      notification: {
        ...created,
        createdAt: created.createdAt.toISOString(),
      },
      audience: audience.canonicalDepartment,
      recipients: audience.recipients,
      deliveryChannel: "in-app" as const,
      deduplicated: false,
    };
  }

  const store = getMemoryStore();
  const created = {
    id: `not_${Date.now()}`,
    organizationId: ctx.organizationId,
    title: fullTitle,
    description: fullDescription,
    severity,
    href,
    read: false,
    createdAt: new Date(),
  };
  store.notifications.unshift(created);

  return {
    notification: {
      ...created,
      createdAt: created.createdAt.toISOString(),
    },
    audience: audience.canonicalDepartment,
    recipients: audience.recipients,
    deliveryChannel: "in-app" as const,
    deduplicated: false,
  };
}

export async function listNotifications(organizationId: string) {
  if (isDatabaseConfigured() && prisma) {
    const rows = await prisma.notification.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    });
    return {
      dataSource: "database" as const,
      notifications: rows.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  const store = getMemoryStore();
  return {
    dataSource: "local-seeded-fallback" as const,
    notifications: store.notifications
      .filter((n) => n.organizationId === organizationId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
  };
}

export async function markAllNotificationsRead(organizationId: string) {
  if (isDatabaseConfigured() && prisma) {
    await prisma.notification.updateMany({
      where: { organizationId, read: false },
      data: { read: true },
    });
    return;
  }

  const store = getMemoryStore();
  store.notifications.forEach((n) => {
    if (n.organizationId === organizationId) n.read = true;
  });
}

export async function toggleNotificationRead(
  organizationId: string,
  notificationId: string,
  read: boolean
) {
  if (isDatabaseConfigured() && prisma) {
    await prisma.notification.updateMany({
      where: { id: notificationId, organizationId },
      data: { read },
    });
    return;
  }

  const store = getMemoryStore();
  const target = store.notifications.find(
    (n) => n.id === notificationId && n.organizationId === organizationId
  );
  if (target) target.read = read;
}

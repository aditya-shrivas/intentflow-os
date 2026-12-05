import { OrderStatus } from "@prisma/client";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";

export async function getRevenueAnalytics(
  organizationId: string,
  windowDays = 30
) {
  const refDate = getSeedReferenceDate();
  const currentStart = new Date(refDate.getTime() - windowDays * 86400 * 1000);
  const previousStart = new Date(
    refDate.getTime() - windowDays * 2 * 86400 * 1000
  );

  let orders: Array<{ status: OrderStatus; totalPaise: number; placedAt: Date }> =
    [];

  if (isDatabaseConfigured() && prisma) {
    orders = await prisma.order.findMany({
      where: {
        organizationId,
        placedAt: { gte: previousStart },
        status: { not: OrderStatus.CANCELLED },
      },
      select: { status: true, totalPaise: true, placedAt: true },
    });
  } else {
    const store = getMemoryStore();
    orders = store.orders
      .filter(
        (o) =>
          o.organizationId === organizationId &&
          o.status !== OrderStatus.CANCELLED &&
          o.placedAt >= previousStart
      )
      .map((o) => ({
        status: o.status,
        totalPaise: o.totalPaise,
        placedAt: o.placedAt,
      }));
  }

  let currentRevenuePaise = 0;
  let previousRevenuePaise = 0;
  let currentOrdersCount = 0;
  let previousOrdersCount = 0;

  for (const o of orders) {
    if (o.placedAt >= currentStart) {
      currentRevenuePaise += o.totalPaise;
      currentOrdersCount += 1;
    } else {
      previousRevenuePaise += o.totalPaise;
      previousOrdersCount += 1;
    }
  }

  const deltaPaise = currentRevenuePaise - previousRevenuePaise;
  const deltaPct =
    previousRevenuePaise > 0
      ? Number(((deltaPaise / previousRevenuePaise) * 100).toFixed(1))
      : 0;

  return {
    windowDays,
    currency: "INR",
    currentRevenuePaise,
    previousRevenuePaise,
    deltaPaise,
    deltaPct,
    currentOrdersCount,
    previousOrdersCount,
  };
}

export async function rankProductPerformance(
  organizationId: string,
  options?: { order?: "asc" | "desc"; limit?: number; windowDays?: number }
) {
  const order = options?.order ?? "asc";
  const limit = Math.min(options?.limit ?? 5, 50);
  const windowDays = options?.windowDays ?? 30;
  const refDate = getSeedReferenceDate();
  const windowStart = new Date(refDate.getTime() - windowDays * 86400 * 1000);

  const revenueByProduct = new Map<
    string,
    { productId: string; sku: string; name: string; category: string; unitsSold: number; revenuePaise: number }
  >();

  if (isDatabaseConfigured() && prisma) {
    const products = await prisma.product.findMany({
      where: { organizationId },
      select: { id: true, sku: true, name: true, category: true },
    });
    for (const p of products) {
      revenueByProduct.set(p.id, {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        unitsSold: 0,
        revenuePaise: 0,
      });
    }

    const items = await prisma.orderItem.findMany({
      where: {
        order: {
          organizationId,
          placedAt: { gte: windowStart },
          status: { not: OrderStatus.CANCELLED },
        },
      },
      select: { productId: true, quantity: true, lineTotalPaise: true },
    });

    for (const item of items) {
      const bucket = revenueByProduct.get(item.productId);
      if (bucket) {
        bucket.unitsSold += item.quantity;
        bucket.revenuePaise += item.lineTotalPaise;
      }
    }
  } else {
    const store = getMemoryStore();
    for (const p of store.products.filter(
      (prod) => prod.organizationId === organizationId
    )) {
      revenueByProduct.set(p.id, {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        unitsSold: 0,
        revenuePaise: 0,
      });
    }

    for (const ord of store.orders) {
      if (
        ord.organizationId !== organizationId ||
        ord.status === OrderStatus.CANCELLED ||
        ord.placedAt < windowStart
      ) {
        continue;
      }
      for (const item of ord.items) {
        const bucket = revenueByProduct.get(item.productId);
        if (bucket) {
          bucket.unitsSold += item.quantity;
          bucket.revenuePaise += item.lineTotalPaise;
        }
      }
    }
  }

  const ranked = Array.from(revenueByProduct.values()).sort((a, b) =>
    order === "asc"
      ? a.revenuePaise - b.revenuePaise
      : b.revenuePaise - a.revenuePaise
  );

  return {
    windowDays,
    order,
    products: ranked.slice(0, limit),
  };
}

export async function getOrderDetails(
  organizationId: string,
  orderIdentifier: string
) {
  if (isDatabaseConfigured() && prisma) {
    const found = await prisma.order.findFirst({
      where: {
        organizationId,
        OR: [{ id: orderIdentifier }, { orderNumber: orderIdentifier }],
      },
      include: {
        customer: { select: { name: true, email: true, city: true } },
        items: {
          include: { product: { select: { sku: true, name: true } } },
        },
        payments: {
          select: {
            transactionRef: true,
            gateway: true,
            status: true,
            amountPaise: true,
            failureReason: true,
          },
        },
      },
    });
    if (!found) return null;
    return {
      id: found.id,
      orderNumber: found.orderNumber,
      status: found.status,
      channel: found.channel,
      totalPaise: found.totalPaise,
      placedAt: found.placedAt.toISOString(),
      customer: found.customer,
      items: found.items.map((i) => ({
        sku: i.product.sku,
        name: i.product.name,
        quantity: i.quantity,
        lineTotalPaise: i.lineTotalPaise,
      })),
      payments: found.payments,
    };
  }

  const store = getMemoryStore();
  const found = store.orders.find(
    (o) =>
      o.organizationId === organizationId &&
      (o.id === orderIdentifier || o.orderNumber === orderIdentifier)
  );
  if (!found) return null;
  const cust = store.customers.find((c) => c.id === found.customerId);
  const prodMap = new Map(store.products.map((p) => [p.id, p]));
  const payments = store.payments.filter((p) => p.orderId === found.id);

  return {
    id: found.id,
    orderNumber: found.orderNumber,
    status: found.status,
    channel: found.channel,
    totalPaise: found.totalPaise,
    placedAt: found.placedAt.toISOString(),
    customer: {
      name: cust?.name ?? "Customer",
      email: cust?.email ?? "",
      city: cust?.city ?? "",
    },
    items: found.items.map((i) => ({
      sku: prodMap.get(i.productId)?.sku ?? i.productId,
      name: prodMap.get(i.productId)?.name ?? "Product",
      quantity: i.quantity,
      lineTotalPaise: i.lineTotalPaise,
    })),
    payments: payments.map((p) => ({
      transactionRef: p.transactionRef,
      gateway: p.gateway,
      status: p.status,
      amountPaise: p.amountPaise,
      failureReason: p.failureReason,
    })),
  };
}

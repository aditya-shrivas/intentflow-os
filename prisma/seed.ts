import { PrismaClient, InventoryMovementType } from "@prisma/client";
import { buildSyntheticDataset } from "../src/lib/seed/synthetic-data";

const prisma = new PrismaClient();

async function main() {
  const dataset = buildSyntheticDataset();
  console.log(
    `[IntentFlow Seed] Reference date: ${dataset.referenceDate.toISOString()}`
  );

  // 1. Organizations (idempotent upsert)
  for (const org of dataset.organizations) {
    await prisma.organization.upsert({
      where: { id: org.id },
      update: { name: org.name, city: org.city, state: org.state },
      create: org,
    });
  }

  // 2. Users & Organization Memberships
  for (const u of dataset.users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, department: u.department },
      create: {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        department: u.department,
      },
    });
    for (const m of u.memberships) {
      await prisma.organizationMembership.upsert({
        where: {
          organizationId_userId: {
            organizationId: m.organizationId,
            userId: u.id,
          },
        },
        update: { role: m.role, isDefault: m.isDefault },
        create: {
          organizationId: m.organizationId,
          userId: u.id,
          role: m.role,
          isDefault: m.isDefault,
        },
      });
    }
  }

  // 3. Action Definitions (built-in registry)
  for (const action of dataset.actionDefinitions) {
    await prisma.actionDefinition.upsert({
      where: { actionKey: action.actionKey },
      update: {
        description: action.description,
        riskLevel: action.riskLevel,
        allowedRoles: action.allowedRoles,
      },
      create: {
        actionKey: action.actionKey,
        domain: action.domain,
        description: action.description,
        riskLevel: action.riskLevel,
        allowedRoles: action.allowedRoles,
        inputSchemaJson: action.inputSchemaJson as object,
        isBuiltIn: true,
        isApproved: true,
      },
    });
  }

  // 4. Suppliers
  await prisma.supplier.createMany({
    data: dataset.suppliers,
    skipDuplicates: true,
  });

  // 5. Products, Inventories & SupplierProducts
  await prisma.product.createMany({
    data: dataset.products.map((p) => ({
      id: p.id,
      organizationId: p.organizationId,
      sku: p.sku,
      name: p.name,
      category: p.category,
      hsnCode: p.hsnCode,
      unitCostPaise: p.unitCostPaise,
      unitPricePaise: p.unitPricePaise,
    })),
    skipDuplicates: true,
  });

  await prisma.inventory.createMany({
    data: dataset.products.map((p) => ({
      organizationId: p.organizationId,
      productId: p.id,
      warehouse: p.warehouse,
      stockOnHand: p.stockOnHand,
      reorderPoint: p.reorderPoint,
      safetyStock: p.safetyStock,
      dailyRunRateTenths: p.dailyRunRateTenths,
      preferredSupplierId: p.preferredSupplierId,
    })),
    skipDuplicates: true,
  });

  await prisma.supplierProduct.createMany({
    data: dataset.products.map((p) => ({
      organizationId: p.organizationId,
      supplierId: p.preferredSupplierId,
      productId: p.id,
      supplierUnitPaise: p.unitCostPaise,
      minOrderQuantity: 10,
      leadTimeDays: 4,
      isPreferredMapping: true,
    })),
    skipDuplicates: true,
  });

  // 6. Customers (300)
  await prisma.customer.createMany({
    data: dataset.customers,
    skipDuplicates: true,
  });

  // 7. Orders (1,500) + OrderItems + InventoryMovements in batches
  await prisma.order.createMany({
    data: dataset.orders.map((o) => ({
      id: o.id,
      organizationId: o.organizationId,
      customerId: o.customerId,
      orderNumber: o.orderNumber,
      status: o.status,
      channel: o.channel,
      subtotalPaise: o.subtotalPaise,
      gstPaise: o.gstPaise,
      totalPaise: o.totalPaise,
      itemsCount: o.itemsCount,
      placedAt: o.placedAt,
    })),
    skipDuplicates: true,
  });

  const existingOrderItemsCount = await prisma.orderItem.count();
  if (existingOrderItemsCount === 0) {
    const orderItemsRows = dataset.orders.flatMap((o) =>
      o.items.map((item) => ({
        orderId: o.id,
        productId: item.productId,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        lineTotalPaise: item.lineTotalPaise,
      }))
    );
    for (let i = 0; i < orderItemsRows.length; i += 500) {
      await prisma.orderItem.createMany({
        data: orderItemsRows.slice(i, i + 500),
      });
    }

    const movementRows = dataset.orders.slice(0, 300).flatMap((o) =>
      o.items.map((item) => ({
        organizationId: o.organizationId,
        productId: item.productId,
        type: InventoryMovementType.SALE_DEDUCTION,
        quantityDelta: -item.quantity,
        referenceCode: o.orderNumber,
        createdAt: o.placedAt,
      }))
    );
    await prisma.inventoryMovement.createMany({ data: movementRows });
  }

  // 8. Payments (1,500)
  for (let i = 0; i < dataset.payments.length; i += 500) {
    await prisma.payment.createMany({
      data: dataset.payments.slice(i, i + 500),
      skipDuplicates: true,
    });
  }

  // 9. Support Tickets (150)
  await prisma.supportTicket.createMany({
    data: dataset.tickets,
    skipDuplicates: true,
  });

  // 10. Purchase Orders + Items
  for (const po of dataset.purchaseOrders) {
    await prisma.purchaseOrder.upsert({
      where: { id: po.id },
      update: {},
      create: {
        id: po.id,
        organizationId: po.organizationId,
        supplierId: po.supplierId,
        poNumber: po.poNumber,
        status: po.status,
        totalPaise: po.totalPaise,
        requiresManagerApproval: po.requiresManagerApproval,
        notes: po.notes,
        createdByUserId: po.createdByUserId,
        createdAt: po.createdAt,
        items: {
          create: po.items,
        },
      },
    });
  }

  // 11. Reports, Notifications, AuditLogs, Integrations
  await prisma.report.createMany({
    data: dataset.reports.map((r) => ({
      ...r,
      payloadJson: r.payloadJson as object,
    })),
    skipDuplicates: true,
  });

  await prisma.notification.createMany({
    data: dataset.notifications,
    skipDuplicates: true,
  });

  await prisma.auditLog.createMany({
    data: dataset.auditLogs,
    skipDuplicates: true,
  });

  await prisma.integration.createMany({
    data: dataset.integrations,
    skipDuplicates: true,
  });

  console.log(
    `[IntentFlow Seed] Completed: ${dataset.organizations.length} orgs, ${dataset.users.length} users, ${dataset.suppliers.length} suppliers, ${dataset.products.length} products, ${dataset.customers.length} customers, ${dataset.orders.length} orders, ${dataset.payments.length} payments, ${dataset.tickets.length} tickets.`
  );
}

main()
  .catch((e) => {
    console.error("[IntentFlow Seed] Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

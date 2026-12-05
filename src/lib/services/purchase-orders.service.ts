import crypto from "crypto";
import { AuditOutcome, PurchaseOrderStatus } from "@prisma/client";
import type { AuthContext } from "@/lib/auth/rbac";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";

export interface PurchaseOrderLineItemDTO {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitCostPaise: number;
  lineTotalPaise: number;
}

export interface PurchaseOrderDTO {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  itemsSummary: string;
  items?: PurchaseOrderLineItemDTO[];
  totalPaise: number;
  status: string;
  requiresManagerApproval: boolean;
  notes: string | null;
  createdAt: string;
}

export async function listPurchaseOrders(
  organizationId: string,
  statusFilter?: string
): Promise<{
  purchaseOrders: PurchaseOrderDTO[];
  dataSource: "database" | "local-seeded-fallback";
}> {
  if (isDatabaseConfigured() && prisma) {
    const status =
      statusFilter && statusFilter !== "all"
        ? (statusFilter.toUpperCase().replace(" ", "_") as PurchaseOrderStatus)
        : undefined;

    const rows = await prisma.purchaseOrder.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {}),
      },
      include: {
        supplier: { select: { name: true } },
        items: {
          include: { product: { select: { name: true, sku: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      dataSource: "database",
      purchaseOrders: rows.map((po) => ({
        id: po.id,
        poNumber: po.poNumber,
        supplierId: po.supplierId,
        supplierName: po.supplier.name,
        itemsSummary: po.items
          .map((i) => `${i.product.sku} (${i.quantity})`)
          .join(", "),
        items: po.items.map((i) => ({
          productId: i.productId,
          sku: i.product.sku,
          productName: i.product.name,
          quantity: i.quantity,
          unitCostPaise: i.unitCostPaise,
          lineTotalPaise: i.lineTotalPaise,
        })),
        totalPaise: po.totalPaise,
        status: po.status,
        requiresManagerApproval: po.requiresManagerApproval,
        notes: po.notes,
        createdAt: po.createdAt.toISOString(),
      })),
    };
  }

  const store = getMemoryStore();
  const supMap = new Map(store.suppliers.map((s) => [s.id, s.name]));
  const prodMap = new Map(store.products.map((p) => [p.id, p]));

  const filtered = store.purchaseOrders
    .filter((po) => po.organizationId === organizationId)
    .filter((po) =>
      !statusFilter || statusFilter === "all"
        ? true
        : po.status.toLowerCase() ===
          statusFilter.toLowerCase().replace(" ", "_")
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return {
    dataSource: "local-seeded-fallback",
    purchaseOrders: filtered.map((po) => ({
      id: po.id,
      poNumber: po.poNumber,
      supplierId: po.supplierId,
      supplierName: supMap.get(po.supplierId) ?? "Supplier",
      itemsSummary: po.items
        .map((i) => `${prodMap.get(i.productId)?.sku ?? i.productId} (${i.quantity})`)
        .join(", "),
      totalPaise: po.totalPaise,
      status: po.status,
      requiresManagerApproval: po.requiresManagerApproval,
      notes: po.notes,
      createdAt: po.createdAt.toISOString(),
    })),
  };
}

export async function createPurchaseOrderDraft(
  ctx: AuthContext,
  input: {
    supplierId: string;
    items: Array<{ productId: string; quantity: number }>;
    notes?: string;
    workflowId?: string;
    idempotencyKey?: string;
  }
): Promise<PurchaseOrderDTO> {
  const poNumber = `PO-2026-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  if (isDatabaseConfigured() && prisma) {
    if (input.idempotencyKey) {
      const existing = await prisma.purchaseOrder.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: ctx.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: {
          supplier: { select: { name: true } },
          items: { include: { product: { select: { sku: true, name: true } } } },
        },
      });
      if (existing) {
        return {
          id: existing.id,
          poNumber: existing.poNumber,
          supplierId: existing.supplierId,
          supplierName: existing.supplier.name,
          itemsSummary: existing.items
            .map((i) => `${i.product.sku} (${i.quantity})`)
            .join(", "),
          items: existing.items.map((i) => ({
            productId: i.productId,
            sku: i.product.sku,
            productName: i.product.name,
            quantity: i.quantity,
            unitCostPaise: i.unitCostPaise,
            lineTotalPaise: i.lineTotalPaise,
          })),
          totalPaise: existing.totalPaise,
          status: existing.status,
          requiresManagerApproval: existing.requiresManagerApproval,
          notes: existing.notes,
          createdAt: existing.createdAt.toISOString(),
        };
      }
    }

    const supplier = await prisma.supplier.findFirstOrThrow({
      where: { id: input.supplierId, organizationId: ctx.organizationId },
    });
    const productIds = input.items.map((i) => i.productId);
    const [products, supplierMappings, anyMappingCount] = await Promise.all([
      prisma.product.findMany({
        where: {
          organizationId: ctx.organizationId,
          id: { in: productIds },
        },
      }),
      prisma.supplierProduct.findMany({
        where: {
          organizationId: ctx.organizationId,
          supplierId: supplier.id,
          productId: { in: productIds },
        },
      }),
      prisma.supplierProduct.count({
        where: { organizationId: ctx.organizationId },
      }),
    ]);
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const spMap = new Map(supplierMappings.map((m) => [m.productId, m]));

    let totalPaise = 0;
    const itemCreates = input.items.map((item) => {
      const prod = prodMap.get(item.productId);
      if (!prod) {
        throw new Error(`Product ${item.productId} not found in organization`);
      }
      const sp = spMap.get(prod.id);
      if (anyMappingCount > 0 && !sp) {
        throw new Error(
          `Incompatible supplier assignment: ${supplier.name} (${supplier.code}) is not contracted to supply ${prod.sku} (${prod.name}).`
        );
      }
      const unitCostPaise = sp?.supplierUnitPaise ?? prod.unitCostPaise;
      const effectiveQty = sp
        ? Math.max(sp.minOrderQuantity, item.quantity)
        : item.quantity;
      const lineTotalPaise = unitCostPaise * effectiveQty;
      totalPaise += lineTotalPaise;
      return {
        productId: prod.id,
        quantity: effectiveQty,
        unitCostPaise,
        lineTotalPaise,
      };
    });

    const created = await prisma.purchaseOrder.create({
      data: {
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
        poNumber,
        status: PurchaseOrderStatus.PENDING_APPROVAL,
        totalPaise,
        requiresManagerApproval: true,
        notes: input.notes ?? "Drafted via Purchase Order Service",
        createdByUserId: ctx.userId,
        workflowId: input.workflowId ?? null,
        idempotencyKey: input.idempotencyKey,
        items: { create: itemCreates },
      },
      include: {
        supplier: { select: { name: true } },
        items: { include: { product: { select: { sku: true, name: true } } } },
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        actionKey: "purchaseOrders.createDraft",
        targetResource: created.poNumber,
        outcome: AuditOutcome.PENDING,
        details: `Created PO draft ${created.poNumber} for ${supplier.name}. Pending Manager approval.`,
      },
    });

    return {
      id: created.id,
      poNumber: created.poNumber,
      supplierId: created.supplierId,
      supplierName: created.supplier.name,
      itemsSummary: created.items
        .map((i) => `${i.product.sku} (${i.quantity})`)
        .join(", "),
      items: created.items.map((i) => ({
        productId: i.productId,
        sku: i.product.sku,
        productName: i.product.name,
        quantity: i.quantity,
        unitCostPaise: i.unitCostPaise,
        lineTotalPaise: i.lineTotalPaise,
      })),
      totalPaise: created.totalPaise,
      status: created.status,
      requiresManagerApproval: created.requiresManagerApproval,
      notes: created.notes,
      createdAt: created.createdAt.toISOString(),
    };
  }

  // Fallback memory store
  const store = getMemoryStore();
  const supplier = store.suppliers.find(
    (s) => s.id === input.supplierId && s.organizationId === ctx.organizationId
  );
  if (!supplier) throw new Error("Supplier not found in organization");

  let totalPaise = 0;
  const items = input.items.map((i) => {
    const prod = store.products.find(
      (p) => p.id === i.productId && p.organizationId === ctx.organizationId
    );
    if (!prod) throw new Error("Product not found in organization");
    const lineTotalPaise = prod.unitCostPaise * i.quantity;
    totalPaise += lineTotalPaise;
    return {
      productId: prod.id,
      quantity: i.quantity,
      unitCostPaise: prod.unitCostPaise,
      lineTotalPaise,
    };
  });

  const newPo = {
    id: `po_${Date.now()}`,
    organizationId: ctx.organizationId,
    supplierId: supplier.id,
    poNumber,
    status: PurchaseOrderStatus.PENDING_APPROVAL,
    totalPaise,
    requiresManagerApproval: true,
    notes: input.notes ?? "Drafted via Purchase Order Service",
    createdByUserId: ctx.userId,
    createdAt: new Date(),
    items,
  };
  store.purchaseOrders.unshift(newPo);
  store.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    actorName: ctx.fullName,
    actorRole: ctx.role,
    actionKey: "purchaseOrders.createDraft",
    targetResource: newPo.poNumber,
    outcome: AuditOutcome.PENDING,
    details: `Created PO draft ${newPo.poNumber} for ${supplier.name}. Pending Manager approval.`,
    createdAt: new Date(),
  });

  const prodMap = new Map(store.products.map((p) => [p.id, p]));
  return {
    id: newPo.id,
    poNumber: newPo.poNumber,
    supplierId: newPo.supplierId,
    supplierName: supplier.name,
    itemsSummary: newPo.items
      .map((i) => `${prodMap.get(i.productId)?.sku ?? i.productId} (${i.quantity})`)
      .join(", "),
    totalPaise: newPo.totalPaise,
    status: newPo.status,
    requiresManagerApproval: newPo.requiresManagerApproval,
    notes: newPo.notes,
    createdAt: newPo.createdAt.toISOString(),
  };
}

export async function decidePurchaseOrder(
  ctx: AuthContext,
  poId: string,
  decision: "APPROVE" | "REJECT",
  mode: "APPROVE_DRAFT" | "SUBMIT" = "SUBMIT"
): Promise<PurchaseOrderDTO> {
  const nextStatus =
    decision === "REJECT"
      ? PurchaseOrderStatus.REJECTED
      : mode === "APPROVE_DRAFT"
      ? PurchaseOrderStatus.APPROVED
      : PurchaseOrderStatus.SUBMITTED;

  if (isDatabaseConfigured() && prisma) {
    const existing = await prisma.purchaseOrder.findFirstOrThrow({
      where: { id: poId, organizationId: ctx.organizationId },
    });
    const updated = await prisma.purchaseOrder.update({
      where: { id: existing.id },
      data: { status: nextStatus },
      include: {
        supplier: { select: { name: true } },
        items: { include: { product: { select: { sku: true, name: true } } } },
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        actorName: ctx.fullName,
        actorRole: ctx.role,
        workflowId: existing.workflowId,
        actionKey:
          mode === "APPROVE_DRAFT"
            ? "purchaseOrders.approveDraft"
            : "purchaseOrders.approveAndSubmit",
        targetResource: updated.poNumber,
        outcome: AuditOutcome.VERIFIED,
        details: `${decision} (${mode}) decision applied by ${ctx.roleLabel}; PO status set to ${nextStatus}.`,
      },
    });

    return {
      id: updated.id,
      poNumber: updated.poNumber,
      supplierId: updated.supplierId,
      supplierName: updated.supplier.name,
      itemsSummary: updated.items
        .map((i) => `${i.product.sku} (${i.quantity})`)
        .join(", "),
      items: updated.items.map((i) => ({
        productId: i.productId,
        sku: i.product.sku,
        productName: i.product.name,
        quantity: i.quantity,
        unitCostPaise: i.unitCostPaise,
        lineTotalPaise: i.lineTotalPaise,
      })),
      totalPaise: updated.totalPaise,
      status: updated.status,
      requiresManagerApproval: updated.requiresManagerApproval,
      notes: updated.notes,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  const store = getMemoryStore();
  const po = store.purchaseOrders.find(
    (p) => p.id === poId && p.organizationId === ctx.organizationId
  );
  if (!po) throw new Error("Purchase Order not found in organization");
  po.status = nextStatus;

  store.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    actorName: ctx.fullName,
    actorRole: ctx.role,
    actionKey: "purchaseOrders.approveAndSubmit",
    targetResource: po.poNumber,
    outcome: AuditOutcome.VERIFIED,
    details: `${decision} decision applied by ${ctx.roleLabel}; PO status set to ${nextStatus}.`,
    createdAt: new Date(),
  });

  const supMap = new Map(store.suppliers.map((s) => [s.id, s.name]));
  const prodMap = new Map(store.products.map((p) => [p.id, p]));
  return {
    id: po.id,
    poNumber: po.poNumber,
    supplierId: po.supplierId,
    supplierName: supMap.get(po.supplierId) ?? "Supplier",
    itemsSummary: po.items
      .map((i) => `${prodMap.get(i.productId)?.sku ?? i.productId} (${i.quantity})`)
      .join(", "),
    totalPaise: po.totalPaise,
    status: po.status,
    requiresManagerApproval: po.requiresManagerApproval,
    notes: po.notes,
    createdAt: po.createdAt.toISOString(),
  };
}

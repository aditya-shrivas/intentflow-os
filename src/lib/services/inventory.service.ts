import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";

export interface InventoryItemDTO {
  id: string;
  productId: string;
  sku: string;
  name: string;
  category: string;
  warehouse: string;
  stockOnHand: number;
  reorderPoint: number;
  safetyStock: number;
  dailyRunRate: number;
  daysUntilStockout: number;
  unitCostPaise: number;
  unitPricePaise: number;
  preferredSupplierId: string | null;
  preferredSupplierName: string;
  status: "Healthy" | "Low Stock" | "Critical";
}

export async function listInventoryWithForecast(
  organizationId: string,
  options?: { maxDays?: number }
): Promise<{
  items: InventoryItemDTO[];
  totalValuationPaise: number;
  stockoutRiskCount: number;
  forecastSeries: Array<Record<string, string | number>>;
  dataSource: "database" | "local-seeded-fallback";
}> {
  let items: InventoryItemDTO[] = [];
  let dataSource: "database" | "local-seeded-fallback" = "local-seeded-fallback";

  if (isDatabaseConfigured() && prisma) {
    dataSource = "database";
    const rows = await prisma.inventory.findMany({
      where: { organizationId },
      include: {
        product: true,
        preferredSupplier: true,
      },
      orderBy: { stockOnHand: "asc" },
    });

    items = rows.map((row) => {
      const dailyRunRate = Math.max(0.1, row.dailyRunRateTenths / 10);
      const daysUntilStockout = Math.floor(row.stockOnHand / dailyRunRate);
      const status: InventoryItemDTO["status"] =
        daysUntilStockout <= 7
          ? "Critical"
          : row.stockOnHand <= row.reorderPoint
          ? "Low Stock"
          : "Healthy";

      return {
        id: row.product.id,
        productId: row.product.id,
        sku: row.product.sku,
        name: row.product.name,
        category: row.product.category,
        warehouse: row.warehouse,
        stockOnHand: row.stockOnHand,
        reorderPoint: row.reorderPoint,
        safetyStock: row.safetyStock,
        dailyRunRate,
        daysUntilStockout,
        unitCostPaise: row.product.unitCostPaise,
        unitPricePaise: row.product.unitPricePaise,
        preferredSupplierId: row.preferredSupplierId,
        preferredSupplierName: row.preferredSupplier?.name ?? "Unassigned",
        status,
      };
    });
  } else {
    const store = getMemoryStore();
    const supplierMap = new Map(
      store.suppliers
        .filter((s) => s.organizationId === organizationId)
        .map((s) => [s.id, s.name])
    );

    items = store.products
      .filter((p) => p.organizationId === organizationId)
      .map((p) => {
        const dailyRunRate = Math.max(0.1, p.dailyRunRateTenths / 10);
        const daysUntilStockout = Math.floor(p.stockOnHand / dailyRunRate);
        const status: InventoryItemDTO["status"] =
          daysUntilStockout <= 7
            ? "Critical"
            : p.stockOnHand <= p.reorderPoint
            ? "Low Stock"
            : "Healthy";

        return {
          id: p.id,
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          warehouse: p.warehouse,
          stockOnHand: p.stockOnHand,
          reorderPoint: p.reorderPoint,
          safetyStock: p.safetyStock,
          dailyRunRate,
          daysUntilStockout,
          unitCostPaise: p.unitCostPaise,
          unitPricePaise: p.unitPricePaise,
          preferredSupplierId: p.preferredSupplierId,
          preferredSupplierName:
            supplierMap.get(p.preferredSupplierId) ?? "Unassigned",
          status,
        };
      })
      .sort((a, b) => a.daysUntilStockout - b.daysUntilStockout);
  }

  const totalValuationPaise = items.reduce(
    (sum, i) => sum + i.stockOnHand * i.unitCostPaise,
    0
  );
  const stockoutRiskCount = items.filter(
    (i) => i.daysUntilStockout <= 7
  ).length;

  const topAtRisk = items.slice(0, 3);
  const forecastSeries = [0, 2, 4, 6].map((dayOffset) => {
    const point: Record<string, string | number> = {
      day: dayOffset === 0 ? "Today" : `+${dayOffset}d`,
    };
    topAtRisk.forEach((sku, idx) => {
      point[`sku${idx + 1}`] = Math.max(
        0,
        Math.round(sku.stockOnHand - sku.dailyRunRate * dayOffset)
      );
      point[`sku${idx + 1}Name`] = sku.sku;
    });
    return point;
  });

  const filtered =
    options?.maxDays !== undefined
      ? items.filter((i) => i.daysUntilStockout <= options.maxDays!)
      : items;

  return {
    items: filtered,
    totalValuationPaise,
    stockoutRiskCount,
    forecastSeries,
    dataSource,
  };
}

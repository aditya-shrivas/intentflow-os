import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";

export interface SupplierDTO {
  id: string;
  code: string;
  name: string;
  category: string;
  city: string;
  gstin: string | null;
  leadTimeDays: number;
  reliabilityPct: number;
  avgDiscountPct: number;
  paymentTerms: string;
  preferred: boolean;
  mappedProductsCount: number;
  comparisonScore: number;
  eligibleProductIds?: string[];
  eligibleSkus?: string[];
  coverageCount?: number;
}

export interface EligibleSupplierMapping {
  productId: string;
  sku: string;
  supplierId: string;
  supplierUnitPaise: number;
  minOrderQuantity: number;
  leadTimeDays: number;
  isPreferredMapping: boolean;
}

export async function listSuppliersWithComparison(
  organizationId: string,
  options?: { productIds?: string[] }
): Promise<{
  suppliers: SupplierDTO[];
  eligibleMappings: EligibleSupplierMapping[];
  uncoveredProductIds: string[];
  dataSource: "database" | "local-seeded-fallback";
}> {
  const targetProductIds =
    options?.productIds && options.productIds.length > 0
      ? Array.from(new Set(options.productIds))
      : null;

  if (isDatabaseConfigured() && prisma) {
    const [rows, mappings] = await Promise.all([
      prisma.supplier.findMany({
        where: { organizationId },
        include: { _count: { select: { supplierProducts: true } } },
        orderBy: [{ preferred: "desc" }, { reliabilityPct: "desc" }],
      }),
      targetProductIds
        ? prisma.supplierProduct.findMany({
            where: {
              organizationId,
              productId: { in: targetProductIds },
            },
            include: { product: { select: { id: true, sku: true } } },
          })
        : Promise.resolve([]),
    ]);

    const bySupplier = new Map<string, { ids: string[]; skus: string[] }>();
    const coveredSet = new Set<string>();
    const eligibleMappings: EligibleSupplierMapping[] = mappings.map((m) => {
      coveredSet.add(m.productId);
      const bucket = bySupplier.get(m.supplierId) ?? { ids: [], skus: [] };
      bucket.ids.push(m.productId);
      bucket.skus.push(m.product.sku);
      bySupplier.set(m.supplierId, bucket);
      return {
        productId: m.productId,
        sku: m.product.sku,
        supplierId: m.supplierId,
        supplierUnitPaise: m.supplierUnitPaise,
        minOrderQuantity: m.minOrderQuantity,
        leadTimeDays: m.leadTimeDays,
        isPreferredMapping: m.isPreferredMapping,
      };
    });

    const mappedSuppliers: SupplierDTO[] = rows.map((s) => {
      const reliability = s.reliabilityPct / 10;
      const discount = s.avgDiscountPct / 10;
      const comparisonScore = Number(
        (reliability * 0.65 + (10 - s.leadTimeDays) * 2.5 + discount * 1.2).toFixed(1)
      );
      const elig = bySupplier.get(s.id);
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        category: s.category,
        city: s.city,
        gstin: s.gstin,
        leadTimeDays: s.leadTimeDays,
        reliabilityPct: reliability,
        avgDiscountPct: discount,
        paymentTerms: s.paymentTerms,
        preferred: s.preferred,
        mappedProductsCount: s._count.supplierProducts,
        comparisonScore,
        ...(targetProductIds
          ? {
              eligibleProductIds: elig?.ids ?? [],
              eligibleSkus: elig?.skus ?? [],
              coverageCount: elig?.ids.length ?? 0,
            }
          : {}),
      };
    });

    const filteredSuppliers = targetProductIds
      ? mappedSuppliers
          .filter((s) => (s.coverageCount ?? 0) > 0)
          .sort(
            (a, b) =>
              (b.coverageCount ?? 0) - (a.coverageCount ?? 0) ||
              b.comparisonScore - a.comparisonScore
          )
      : mappedSuppliers;

    const uncoveredProductIds = targetProductIds
      ? targetProductIds.filter((pid) => !coveredSet.has(pid))
      : [];

    return {
      dataSource: "database",
      suppliers: filteredSuppliers,
      eligibleMappings,
      uncoveredProductIds,
    };
  }

  const store = getMemoryStore();
  const eligibleMappings: EligibleSupplierMapping[] = [];
  const bySupplier = new Map<string, { ids: string[]; skus: string[] }>();
  const coveredSet = new Set<string>();

  if (targetProductIds) {
    for (const p of store.products) {
      if (
        p.organizationId === organizationId &&
        targetProductIds.includes(p.id) &&
        p.preferredSupplierId
      ) {
        coveredSet.add(p.id);
        const bucket = bySupplier.get(p.preferredSupplierId) ?? { ids: [], skus: [] };
        bucket.ids.push(p.id);
        bucket.skus.push(p.sku);
        bySupplier.set(p.preferredSupplierId, bucket);
        eligibleMappings.push({
          productId: p.id,
          sku: p.sku,
          supplierId: p.preferredSupplierId,
          supplierUnitPaise: p.unitCostPaise,
          minOrderQuantity: 10,
          leadTimeDays: 4,
          isPreferredMapping: true,
        });
      }
    }
  }

  const suppliers = store.suppliers
    .filter((s) => s.organizationId === organizationId)
    .map((s) => {
      const reliability = s.reliabilityPct / 10;
      const discount = s.avgDiscountPct / 10;
      const mappedProductsCount = store.products.filter(
        (p) => p.organizationId === organizationId && p.preferredSupplierId === s.id
      ).length;
      const comparisonScore = Number(
        (reliability * 0.65 + (10 - s.leadTimeDays) * 2.5 + discount * 1.2).toFixed(1)
      );
      const elig = bySupplier.get(s.id);
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        category: s.category,
        city: s.city,
        gstin: s.gstin,
        leadTimeDays: s.leadTimeDays,
        reliabilityPct: reliability,
        avgDiscountPct: discount,
        paymentTerms: s.paymentTerms,
        preferred: s.preferred,
        mappedProductsCount,
        comparisonScore,
        ...(targetProductIds
          ? {
              eligibleProductIds: elig?.ids ?? [],
              eligibleSkus: elig?.skus ?? [],
              coverageCount: elig?.ids.length ?? 0,
            }
          : {}),
      };
    })
    .filter((s) => (targetProductIds ? (s.coverageCount ?? 0) > 0 : true))
    .sort(
      (a, b) =>
        (b.coverageCount ?? 0) - (a.coverageCount ?? 0) ||
        b.comparisonScore - a.comparisonScore
    );

  return {
    suppliers,
    eligibleMappings,
    uncoveredProductIds: targetProductIds
      ? targetProductIds.filter((pid) => !coveredSet.has(pid))
      : [],
    dataSource: "local-seeded-fallback",
  };
}

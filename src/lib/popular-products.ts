import { isHiddenStorefrontProductType } from "@/lib/storefront-categories";

/** Slots in the homepage 「熱門商品」 grid. */
export const HOME_FEATURED_LIMIT = 4;

/** 飲品／零食 never appear in 熱門商品, picked by hand or ranked by sales. */
export const FEATURED_EXCLUDED_TYPES = ["FOOD_BEVERAGE"] as const;

/** Product type values left out of 熱門商品, including taxonomy rows labelled 飲品零食. */
export function featuredExcludedTypes(
  productTypeOptions: { value: string; label?: string | null }[] = [],
): string[] {
  const values = new Set<string>(FEATURED_EXCLUDED_TYPES);
  for (const option of productTypeOptions) {
    if (isHiddenStorefrontProductType(option.value, option.label)) values.add(option.value);
  }
  return [...values];
}

export function isFeaturedEligibleType(type: string, excludedTypes: readonly string[]): boolean {
  return !excludedTypes.includes(type);
}

export type FeaturedSource = "manual" | "auto";

/**
 * Manual picks keep their order; sold-out picks are skipped. Remaining slots are
 * filled from the sales ranking without repeating a product.
 */
export function mergeFeaturedProducts<T extends { id: string; variants: { stock: number }[] }>(
  manual: T[],
  auto: T[],
  limit = HOME_FEATURED_LIMIT,
): { product: T; source: FeaturedSource }[] {
  const picked: { product: T; source: FeaturedSource }[] = [];
  const seen = new Set<string>();
  for (const product of manual) {
    if (picked.length >= limit) break;
    if (seen.has(product.id) || !isInStockProduct(product)) continue;
    seen.add(product.id);
    picked.push({ product, source: "manual" });
  }
  for (const product of auto) {
    if (picked.length >= limit) break;
    if (seen.has(product.id) || !isInStockProduct(product)) continue;
    seen.add(product.id);
    picked.push({ product, source: "auto" });
  }
  return picked;
}

/** Paid, shipped, and completed orders count as a finished purchase. Pending and cancelled do not. */
export const COMPLETED_PURCHASE_STATUSES = ["PAID", "SHIPPED", "COMPLETED"] as const;

export type PopularCandidate = {
  variants: { stock: number }[];
  /** Units sold on completed purchases. */
  purchaseCount: number;
  createdAt?: Date | string | null;
};

export function isInStockProduct(product: { variants: { stock: number }[] }): boolean {
  return product.variants.some((variant) => variant.stock > 0);
}

/**
 * Drop sold-out products, then take the top rows by completed purchase quantity.
 * Ties keep newer products first. The homepage SQL uses the same order.
 */
export function rankInStockProducts<T extends PopularCandidate>(products: T[], limit = 4): T[] {
  return products
    .filter(isInStockProduct)
    .slice()
    .sort((a, b) => {
      if (b.purchaseCount !== a.purchaseCount) return b.purchaseCount - a.purchaseCount;
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    })
    .slice(0, limit);
}

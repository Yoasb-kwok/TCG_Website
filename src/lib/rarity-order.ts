import { compareProductIds } from "@/lib/product-list-order";

/**
 * 老闆指定的稀有度次序。愈稀有愈前。
 * FUR 和 C 不在分類表裡，排序仍然認這兩個代碼。
 * 比對的是整段代碼，RR 不會被當成 R，UR 也不會被當成 R。
 */
export const NAMED_RARITY_ORDER = ["MUR", "FUR", "SAR", "SR", "AR", "RR", "R", "C"] as const;

const NAMED_RANK = new Map<string, number>(
  NAMED_RARITY_ORDER.map((code, index) => [code, index]),
);

export interface RarityLabelSource {
  rarity?: string | null;
  rarityTier?: string | null;
  /** 有這兩欄時，不讀推斷後的 rarityTier。 */
  storedRarity?: string | null;
  storedRarityTier?: string | null;
}

function hasStoredRarity(product: RarityLabelSource): boolean {
  return "storedRarity" in product || "storedRarityTier" in product;
}

/** 排序用的稀有度文字：已儲存的分類優先，沒有才用稀有度原文。不推斷、不改寫。 */
export function productRarityLabel(product: RarityLabelSource): string {
  const tier = (hasStoredRarity(product) ? product.storedRarityTier : product.rarityTier)?.trim() ?? "";
  if (tier) return tier;
  return (hasStoredRarity(product) ? product.storedRarity : product.rarity)?.trim() ?? "";
}

/**
 * 命名代碼在前，次序是 MUR、FUR、SAR、SR、AR、RR、R、C。
 * 大小寫不同的同一個代碼留在該代碼的位置，再依原文排序。
 * 老闆沒有點名的稀有度全部排在 C 之後，彼此只按 zh-HK 文字順序，不另給稀有度名次。
 * 空白排在所有有文字的稀有度之後。
 */
export function compareRarityLabels(a?: string | null, b?: string | null): number {
  const left = a?.trim() ?? "";
  const right = b?.trim() ?? "";
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;

  const leftRank = NAMED_RANK.get(left.toUpperCase());
  const rightRank = NAMED_RANK.get(right.toUpperCase());
  if (leftRank != null && rightRank != null && leftRank !== rightRank) return leftRank - rightRank;
  if (leftRank != null && rightRank == null) return -1;
  if (leftRank == null && rightRank != null) return 1;
  return left.localeCompare(right, "zh-HK");
}

export interface RaritySortRow extends RarityLabelSource {
  id: string;
  createdAt?: Date | string | number | null;
}

function createdAtMs(value: Date | string | number | null | undefined): number | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * 商品名單、倉存，以及前台非單卡的「稀有度」排序。
 * 同一稀有度維持原本的次排序：建立時間新的在前，再以 id 分開，避免翻頁重複。
 * 不讀 raritySortIndex。
 */
export function compareCatalogRarity(a: RaritySortRow, b: RaritySortRow): number {
  const byRarity = compareRarityLabels(productRarityLabel(a), productRarityLabel(b));
  if (byRarity !== 0) return byRarity;

  const left = createdAtMs(a.createdAt);
  const right = createdAtMs(b.createdAt);
  if (left != null && right != null && left !== right) return right - left;
  if (left == null && right != null) return 1;
  if (left != null && right == null) return -1;
  return compareProductIds(a.id, b.id);
}

/** 先排好整份 id，呼叫端再切頁。 */
export function rankProductIdsByRarity(products: readonly RaritySortRow[]): string[] {
  return products
    .map((product, index) => ({ product, index }))
    .sort((a, b) => {
      const diff = compareCatalogRarity(a.product, b.product);
      if (diff !== 0) return diff;
      return a.index - b.index;
    })
    .map((item) => item.product.id);
}

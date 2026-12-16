import { parseCardNumberIndex } from "@/lib/card-number-format";
import { compareProductIds, minListedPrice } from "@/lib/product-list-order";
import type { ProductSort } from "@/lib/types";

/**
 * 單卡列表的 Moon Road 分組。
 *
 * 篩選後的單卡先依系列、再依稀有度排成連續區段，然後才分頁。
 * 若只把目前這一頁就地分組，價格或上架時間會把同一個系列拆開，下一頁又再出現。
 *
 * 一個區段超過一頁時，下一頁開頭會再顯示同一個標題，讓這頁仍能看出稀有度。
 * 該標題不會在插入其他系列之後再次出現。
 *
 * 系列代碼與稀有度只用商品已儲存的欄位。空白不會從卡名或 SKU 推斷。
 * 系列代碼保持原樣，不會在後面加上 F，也不會改寫 M6a-FP / M6a-FPK。
 */

export const BLANK_SERIES_LABEL = "未標系列";
export const BLANK_RARITY_LABEL = "未標稀有度";

export interface SingleGroupProduct {
  id: string;
  name?: string;
  setCode?: string | null;
  cardSet?: string | null;
  cardNumber?: string | null;
  rarity?: string | null;
  rarityTier?: string | null;
  /** 分組用。有這幾個欄位時，忽略推斷後的 setCode / rarityTier。 */
  storedSetCode?: string | null;
  storedRarity?: string | null;
  storedRarityTier?: string | null;
  setSortIndex?: number | null;
  raritySortIndex?: number | null;
  createdAt?: Date | string | number | null;
  variants?: readonly { price: number }[];
}

export interface CatalogSeriesNameSource {
  code: string;
  nameZhTw?: string | null;
  nameEn?: string | null;
  nameJa?: string | null;
}

export interface SingleGroup<T> {
  key: string;
  heading: string;
  products: T[];
}

interface StoredTaxonomy {
  setCode: string;
  rarityTier: string;
  rarity: string;
}

export function isSinglesListing(filters: {
  type?: string | null;
  types?: readonly string[] | null;
}): boolean {
  const listed = (filters.types ?? []).map((value) => value.trim()).filter(Boolean);
  const values = listed.length > 0 ? listed : filters.type?.trim() ? [filters.type.trim()] : [];
  const unique = [...new Set(values)];
  return unique.length === 1 && unique[0] === "SINGLE";
}

function hasStoredTaxonomy(product: SingleGroupProduct): boolean {
  return (
    "storedSetCode" in product ||
    "storedRarity" in product ||
    "storedRarityTier" in product
  );
}

/** 已儲存的系列與稀有度。不從卡名、SKU 或稀有度文字推斷。 */
export function storedTaxonomy(product: SingleGroupProduct): StoredTaxonomy {
  const source = hasStoredTaxonomy(product)
    ? {
        setCode: product.storedSetCode,
        rarityTier: product.storedRarityTier,
        rarity: product.storedRarity,
      }
    : {
        setCode: product.setCode,
        rarityTier: product.rarityTier,
        rarity: product.rarity,
      };
  return {
    setCode: source.setCode?.trim() ?? "",
    rarityTier: source.rarityTier?.trim() ?? "",
    rarity: source.rarity?.trim() ?? "",
  };
}

/** 區段用的稀有度：先用 rarityTier，沒有才用 rarity。兩者都空則留空。 */
export function storedRarityValue(product: SingleGroupProduct): string {
  const taxonomy = storedTaxonomy(product);
  return taxonomy.rarityTier || taxonomy.rarity;
}

export function singleGroupKey(product: SingleGroupProduct): string {
  const taxonomy = storedTaxonomy(product);
  return `${taxonomy.setCode}\u0000${storedRarityValue(product)}`;
}

export function blankRarityCount(products: readonly SingleGroupProduct[]): number {
  return products.filter((product) => storedRarityValue(product) === "").length;
}

export function catalogSeriesLabel(row: CatalogSeriesNameSource): string {
  const name = row.nameZhTw?.trim() || row.nameEn?.trim() || row.nameJa?.trim() || "";
  if (!name) return "";
  if (name.toLowerCase() === row.code.trim().toLowerCase()) return "";
  return name;
}

/**
 * 以商品上的系列代碼對卡表。比對的是整段代碼，M6a 不會配到 M6aF，也不會改寫代碼。
 * 回傳的鍵是商品自己的代碼。
 */
export function mapCatalogSeriesNames(
  productCodes: readonly string[],
  rows: readonly CatalogSeriesNameSource[],
): Record<string, string> {
  const names: Record<string, string> = {};
  for (const code of productCodes) {
    const trimmed = code.trim();
    if (!trimmed || names[trimmed]) continue;
    const row = rows.find((item) => item.code.trim().toLowerCase() === trimmed.toLowerCase());
    if (!row) continue;
    const label = catalogSeriesLabel(row);
    if (label) names[trimmed] = label;
  }
  return names;
}

export function seriesDisplayName(
  setCode: string,
  cardSet: string | null | undefined,
  seriesNames: Readonly<Record<string, string>> | undefined,
): string {
  const named = setCode ? seriesNames?.[setCode]?.trim() : "";
  if (named) return named;
  if (setCode && seriesNames) {
    const folded = Object.entries(seriesNames).find(
      ([key]) => key.toLowerCase() === setCode.toLowerCase(),
    );
    if (folded?.[1]?.trim()) return folded[1].trim();
  }
  const setName = cardSet?.trim() ?? "";
  if (setName && setName.toLowerCase() !== setCode.toLowerCase()) return setName;
  return "";
}

/** `M6a | 30th CELEBRATION · FUR`。沒有系列名稱時不留空的直線。 */
export function moonRoadHeading(setCode: string, seriesName: string, rarityValue: string): string {
  const code = setCode || BLANK_SERIES_LABEL;
  const rarity = rarityValue || BLANK_RARITY_LABEL;
  const left = seriesName ? `${code} | ${seriesName}` : code;
  return `${left} · ${rarity}`;
}

export function groupStorefrontSingles<T extends SingleGroupProduct>(
  products: readonly T[],
  seriesNames?: Readonly<Record<string, string>>,
): SingleGroup<T>[] {
  const groups: SingleGroup<T>[] = [];
  for (const product of products) {
    const key = singleGroupKey(product);
    const current = groups[groups.length - 1];
    if (current && current.key === key) {
      current.products.push(product);
      continue;
    }
    groups.push({ key, heading: "", products: [product] });
  }

  for (const group of groups) {
    const taxonomy = storedTaxonomy(group.products[0]);
    let seriesName = "";
    for (const product of group.products) {
      seriesName = seriesDisplayName(taxonomy.setCode, product.cardSet, seriesNames);
      if (seriesName) break;
    }
    group.heading = moonRoadHeading(taxonomy.setCode, seriesName, storedRarityValue(group.products[0]));
  }

  return groups;
}

function finiteIndex(value: number | null | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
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

function compareCardNumber(a?: string | null, b?: string | null): number {
  const left = a?.trim() ?? "";
  const right = b?.trim() ?? "";
  const leftIndex = left ? parseCardNumberIndex(left) : null;
  const rightIndex = right ? parseCardNumberIndex(right) : null;
  if (leftIndex != null && rightIndex != null && leftIndex !== rightIndex) return leftIndex - rightIndex;
  if (leftIndex == null && rightIndex != null) return 1;
  if (leftIndex != null && rightIndex == null) return -1;
  return left.localeCompare(right, "zh-HK");
}

function compareWithinGroup(a: SingleGroupProduct, b: SingleGroupProduct, sort: ProductSort): number {
  if (sort === "priceAsc" || sort === "priceDesc") {
    const left = minListedPrice((a.variants ?? []).map((variant) => variant.price));
    const right = minListedPrice((b.variants ?? []).map((variant) => variant.price));
    if (left == null && right != null) return 1;
    if (left != null && right == null) return -1;
    if (left != null && right != null && left !== right) {
      return sort === "priceAsc" ? left - right : right - left;
    }
  } else if (sort === "newest") {
    const left = createdAtMs(a.createdAt);
    const right = createdAtMs(b.createdAt);
    if (left == null && right != null) return 1;
    if (left != null && right == null) return -1;
    if (left != null && right != null && left !== right) return right - left;
  } else {
    const byName = (a.name ?? "").localeCompare(b.name ?? "", "zh-HK");
    if (byName !== 0) return byName;
  }

  const byNumber = compareCardNumber(a.cardNumber, b.cardNumber);
  if (byNumber !== 0) return byNumber;
  return compareProductIds(a.id, b.id);
}

/**
 * 全份篩選結果的單卡順序。呼叫端再切頁。
 * 系列與稀有度的順位用商品上的 sort index；同一個代碼取最小順位，避免同一系列被拆開。
 * 排序選項只影響區段裡面的順序。
 */
export function sortSinglesForStorefront<T extends SingleGroupProduct>(
  products: readonly T[],
  sort: ProductSort = "newest",
): T[] {
  const seriesRank = new Map<string, number>();
  const rarityRank = new Map<string, number>();

  for (const product of products) {
    const taxonomy = storedTaxonomy(product);
    const setIndex = finiteIndex(product.setSortIndex, 999);
    const previousSet = seriesRank.get(taxonomy.setCode);
    if (previousSet == null || setIndex < previousSet) seriesRank.set(taxonomy.setCode, setIndex);

    const rarity = storedRarityValue(product);
    if (!rarity) continue;
    const rarityKey = `${taxonomy.setCode}\u0000${rarity}`;
    const rarityIndex = finiteIndex(product.raritySortIndex, 99);
    const previousRarity = rarityRank.get(rarityKey);
    if (previousRarity == null || rarityIndex < previousRarity) rarityRank.set(rarityKey, rarityIndex);
  }

  return products
    .map((product, index) => ({ product, index }))
    .sort((a, b) => {
      const diff = compareGrouped(a.product, b.product, sort, seriesRank, rarityRank);
      if (diff !== 0) return diff;
      return a.index - b.index;
    })
    .map((item) => item.product);
}

function compareGrouped(
  a: SingleGroupProduct,
  b: SingleGroupProduct,
  sort: ProductSort,
  seriesRank: ReadonlyMap<string, number>,
  rarityRank: ReadonlyMap<string, number>,
): number {
  const seriesA = storedTaxonomy(a).setCode;
  const seriesB = storedTaxonomy(b).setCode;
  if (!seriesA && seriesB) return 1;
  if (seriesA && !seriesB) return -1;
  const seriesOrderA = seriesRank.get(seriesA) ?? 999;
  const seriesOrderB = seriesRank.get(seriesB) ?? 999;
  if (seriesOrderA !== seriesOrderB) return seriesOrderA - seriesOrderB;
  const bySeries = seriesA.localeCompare(seriesB, "zh-HK");
  if (bySeries !== 0) return bySeries;

  const rarityA = storedRarityValue(a);
  const rarityB = storedRarityValue(b);
  if (!rarityA && rarityB) return 1;
  if (rarityA && !rarityB) return -1;
  if (rarityA && rarityB) {
    const rarityOrderA = rarityRank.get(`${seriesA}\u0000${rarityA}`) ?? 99;
    const rarityOrderB = rarityRank.get(`${seriesB}\u0000${rarityB}`) ?? 99;
    if (rarityOrderA !== rarityOrderB) return rarityOrderA - rarityOrderB;
    const byRarity = rarityA.localeCompare(rarityB, "zh-HK");
    if (byRarity !== 0) return byRarity;
  }

  return compareWithinGroup(a, b, sort);
}

export const POS_SHELF_PAGE_SIZES = [50, 100] as const;
export type PosShelfPageSize = (typeof POS_SHELF_PAGE_SIZES)[number];
export const POS_SHELF_DEFAULT_PAGE_SIZE: PosShelfPageSize = 50;

/** Only 50 and 100 are offered. Anything else falls back to 50. */
export function parsePosShelfPageSize(value: string | number | null | undefined): PosShelfPageSize {
  return Number(value) === 100 ? 100 : POS_SHELF_DEFAULT_PAGE_SIZE;
}

export function posShelfPageSizeLabel(size: PosShelfPageSize): string {
  return `每頁 ${size} 個`;
}

/**
 * Cashier and buyback share this. A search still loads the whole match so a
 * named card is not left on a later page. Series, rarity, type, and the
 * unfiltered shelf stay paged, and the cashier picks 50 or 100 per page.
 */
export function posShelfNeedsFullList(input: {
  search: string;
  type: string;
  setCode: string;
  rarityTier: string;
}): boolean {
  return input.search.trim().length > 0;
}

export interface PosChoiceLabel {
  value: string;
  label: string;
  sortIndex?: number;
  active?: boolean;
}

/** Distinct stored product values. Blank is not a choice; taxonomy-only names never enter. */
export function stockedChoiceValues(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of values) {
    const value = raw?.trim() ?? "";
    if (!value || seen.has(value)) continue;
    seen.add(value);
    kept.push(value);
  }
  return kept;
}

export function stockedFacets(rows: Array<{ setCode?: string | null; rarityTier?: string | null }>) {
  return {
    setCodes: stockedChoiceValues(rows.map((row) => row.setCode)),
    rarityTiers: stockedChoiceValues(rows.map((row) => row.rarityTier)),
  };
}

/**
 * Labels come from taxonomy only for a value already stored on a product.
 * A taxonomy row with no product, including trailing-F series codes and
 * Chinese names that are not product set codes, is left out.
 * Series order follows taxonomy sortIndex. Rarity order is passed in so the
 * dropdown uses MUR、FUR、SAR、SR、AR、RR、R、C, with unnamed codes after C.
 */
export function labelStockedChoices(
  values: string[],
  taxonomy: PosChoiceLabel[] = [],
  compare?: (a: string, b: string) => number,
): PosChoiceLabel[] {
  const active = taxonomy.filter((option) => option.active !== false && option.value.trim());
  const exact = new Map(active.map((option) => [option.value, option]));
  const folded = new Map(active.map((option) => [option.value.toLowerCase(), option]));
  const rank = (value: string) => {
    const row = exact.get(value) ?? folded.get(value.toLowerCase());
    return typeof row?.sortIndex === "number" ? row.sortIndex : 1000;
  };
  return stockedChoiceValues(values)
    .sort(
      compare ??
        ((a, b) => {
          const diff = rank(a) - rank(b);
          if (diff !== 0) return diff;
          return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
        }),
    )
    .map((value) => {
      const row = exact.get(value) ?? folded.get(value.toLowerCase());
      return { value, label: row?.label?.trim() || value };
    });
}

/**
 * Inventory lists every product from the start, a page at a time. Stock status
 * is applied on the client, so a stock filter or a search loads every row of
 * the current query instead.
 */
export function inventoryNeedsFullList(input: { search: string; stock: string }): boolean {
  return input.search.trim().length > 0 || input.stock !== "all";
}

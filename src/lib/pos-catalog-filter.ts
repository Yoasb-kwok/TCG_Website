/**
 * Cashier and buyback share this. Search, a series, a rarity, or a non-single
 * type loads the whole match. 單卡 alone stays paged, because that set is the
 * whole singles catalog and is what the series dropdown is for.
 */
export function posShelfNeedsFullList(input: {
  search: string;
  type: string;
  setCode: string;
  rarityTier: string;
}): boolean {
  const searching = input.search.trim().length > 0;
  const seriesOrRarity = input.setCode !== "" || input.rarityTier !== "";
  const narrowType = input.type !== "" && input.type !== "SINGLE";
  return searching || seriesOrRarity || narrowType;
}

/** Inventory stays blank until staff pick a type, series, rarity, or a search. */
export function inventoryListReady(input: {
  search: string;
  type: string;
  setCode: string;
  rarityTier: string;
}): boolean {
  return input.search.trim().length > 0 || input.type !== "" || input.setCode !== "" || input.rarityTier !== "";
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
 * Stock status is applied on the client, so a stock filter needs every row of
 * the already narrowed query. A stock chip by itself does not open the list.
 */
export function inventoryNeedsFullList(input: {
  search: string;
  type: string;
  setCode: string;
  rarityTier: string;
  stock: string;
}): boolean {
  if (!inventoryListReady(input)) return false;
  return input.search.trim().length > 0 || input.stock !== "all";
}

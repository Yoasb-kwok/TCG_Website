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

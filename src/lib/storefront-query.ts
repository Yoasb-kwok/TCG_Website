import type { ProductFilters } from "@/lib/products";
import { isSinglesListing } from "@/lib/single-groups";
import {
  isStorefrontOptionHidden,
  type StorefrontVisibilityRow,
} from "@/lib/storefront-visibility";
import type { ProductSort, ProductType, ProductsResponse } from "@/lib/types";

export const STOREFRONT_PAGE_SIZE = 24;
export const STOREFRONT_MAX_PRICE = 5000;

export interface FilterState {
  types: ProductType[];
  rarities: string[];
  cardSets: string[];
  pokemonTypes: string[];
  setCodes: string[];
  rarityTiers: string[];
  languages: string[];
  inStock: boolean;
  priceRange: [number, number];
  sort: ProductSort;
}

export const DEFAULT_STOREFRONT_FILTERS: FilterState = {
  types: [],
  rarities: [],
  cardSets: [],
  pokemonTypes: [],
  setCodes: [],
  rarityTiers: [],
  languages: [],
  inStock: false,
  priceRange: [0, STOREFRONT_MAX_PRICE],
  sort: "newest",
};

export const STOREFRONT_SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: "newest", label: "最新上架" },
  { value: "setCode", label: "系列編號" },
  { value: "rarityTier", label: "稀有度" },
  { value: "priceAsc", label: "價格由低至高" },
  { value: "priceDesc", label: "價格由高至低" },
];

export const IN_STOCK_FILTER_VALUE = "inStock";

/** Sort choices stay listed until an admin marks that value inactive. */
export function visibleStorefrontSortOptions(
  rows?: StorefrontVisibilityRow[] | null,
): { value: ProductSort; label: string }[] {
  return STOREFRONT_SORT_OPTIONS.filter((option) => !isStorefrontOptionHidden(rows, option.value));
}

/** 有現貨 stays on the filter until an admin marks that row inactive. */
export function isInStockFilterHidden(rows?: StorefrontVisibilityRow[] | null): boolean {
  return isStorefrontOptionHidden(rows, IN_STOCK_FILTER_VALUE);
}

const CATEGORY_FILTER_KEYS = [
  "type",
  "setCode",
  "cardSet",
  "language",
  "rarity",
  "rarityTier",
  "pokemonType",
] as const;

/** Category params from the menu. Search text is not included. */
export function categoryFilterKey(url: SearchListReader): string {
  const params = new URLSearchParams();
  for (const key of CATEGORY_FILTER_KEYS) {
    for (const value of url.getAll(key)) {
      if (value) params.append(key, value);
    }
  }
  return params.toString();
}

/** Panel state for a category URL. An empty panel means the visitor cleared it. */
export function filtersFromSearchParams(url: SearchListReader): FilterState {
  return {
    ...DEFAULT_STOREFRONT_FILTERS,
    types: url.getAll("type").filter(Boolean),
    rarities: url.getAll("rarity").filter(Boolean),
    cardSets: url.getAll("cardSet").filter(Boolean),
    pokemonTypes: url.getAll("pokemonType").filter(Boolean),
    setCodes: url.getAll("setCode").filter(Boolean),
    rarityTiers: url.getAll("rarityTier").filter(Boolean),
    languages: url.getAll("language").filter(Boolean),
    inStock: url.get("inStock") === "true",
  };
}

/** Keeps sort, stock, and price; replaces only the category fields carried in the URL. */
export function applyCategoryFilters(base: FilterState, url: SearchListReader): FilterState {
  const fromUrl = filtersFromSearchParams(url);
  return {
    ...base,
    types: fromUrl.types,
    rarities: fromUrl.rarities,
    cardSets: fromUrl.cardSets,
    pokemonTypes: fromUrl.pokemonTypes,
    setCodes: fromUrl.setCodes,
    rarityTiers: fromUrl.rarityTiers,
    languages: fromUrl.languages,
  };
}

/**
 * Writes the panel's category choices and the in-stock toggle onto the current query.
 * A cleared category or an unchecked 有現貨 drops that param. Sort and price stay off the URL.
 */
export function searchParamsWithFilters(
  current: { toString(): string },
  filters: FilterState,
): URLSearchParams {
  const params = new URLSearchParams(current.toString());
  for (const key of CATEGORY_FILTER_KEYS) params.delete(key);
  for (const value of filters.types) params.append("type", value);
  for (const value of filters.setCodes) params.append("setCode", value);
  for (const value of filters.cardSets) params.append("cardSet", value);
  for (const value of filters.languages) params.append("language", value);
  for (const value of filters.rarities) params.append("rarity", value);
  for (const value of filters.rarityTiers) params.append("rarityTier", value);
  for (const value of filters.pokemonTypes) params.append("pokemonType", value);
  if (filters.inStock) params.set("inStock", "true");
  else params.delete("inStock");
  params.delete("page");
  return params;
}

export function storefrontProductsHref(query: string): string {
  return query ? `/products?${query}` : "/products";
}

/** Param order and encoding can differ; the filter values are what must match. */
export function sameQueryString(a: string, b: string): boolean {
  const left = new URLSearchParams(a);
  const right = new URLSearchParams(b);
  const keys = [...new Set([...left.keys(), ...right.keys()])].sort();
  for (const key of keys) {
    const leftValues = left.getAll(key);
    const rightValues = right.getAll(key);
    if (leftValues.length !== rightValues.length) return false;
    for (let index = 0; index < leftValues.length; index += 1) {
      if (leftValues[index] !== rightValues[index]) return false;
    }
  }
  return true;
}

export interface FilterQuerySync {
  /** Last query the panel published. Null before it writes, or after an outside navigation. */
  latestQuery: string | null;
  /** Router query when the current edit streak started. */
  baseQuery: string | null;
  /** True after the router has reported `latestQuery`, so the pre-edit URL is no longer in flight. */
  confirmed: boolean;
  /** Every query this streak published. A slower echo of an earlier tap stays recognizable. */
  publishedQueries: readonly string[];
}

/**
 * Checkbox edits publish the address bar before Next's router reports them.
 * Until the router confirms the latest query, the pre-edit URL is still in flight.
 * After that, an older tap can still arrive late. Neither one may be copied onto
 * the checkbox. A menu link that is none of those queries still replaces the panel.
 */
export function classifyRouterFilterEcho(
  sync: FilterQuerySync,
  routerQuery: string,
): "external" | "caught-up" | "ignore-stale" {
  if (sync.latestQuery === null) return "external";
  if (sameQueryString(routerQuery, sync.latestQuery)) return "caught-up";
  if (!sync.confirmed && sync.baseQuery !== null && sameQueryString(routerQuery, sync.baseQuery)) {
    return "ignore-stale";
  }
  if (sync.publishedQueries.some((query) => sameQueryString(query, routerQuery))) return "ignore-stale";
  return "external";
}

interface SearchReader {
  get(name: string): string | null;
}

interface SearchListReader extends SearchReader {
  getAll(name: string): string[];
}

export function recordToURLSearchParams(
  raw: Record<string, string | string[] | undefined>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.append(key, value);
    else if (Array.isArray(value)) {
      for (const item of value) params.append(key, item);
    }
  }
  return params;
}

function appendAll(params: URLSearchParams, key: string, values: string[]) {
  const unique = values.filter(Boolean);
  if (unique[0]) params.set(key, unique[0]);
  for (const value of unique.slice(1)) params.append(key, value);
}

/**
 * Price floor for the catalog request.
 * The slider starts at 0, which means the visitor did not set a minimum.
 * Singles listings then omit the floor, so a card with price 0 still appears
 * and keeps the 未定價 label. It does not become purchasable.
 * Every other listing still uses 1, including 飲品／零食.
 * A floor the visitor actually raises is sent for every listing.
 */
export function storefrontMinPrice(filters: FilterState): number | undefined {
  if (filters.priceRange[0] > 0) return filters.priceRange[0];
  if (isSinglesListing({ types: filters.types })) return undefined;
  return 1;
}

/**
 * Query string the storefront sends to the catalog.
 * Category fields come from the panel. Seed that panel from the URL
 * with filtersFromSearchParams so a menu link still applies on first paint.
 * Search and game stay on the URL.
 * 有現貨 is the only stock filter. It is off until the visitor checks it.
 */
export function storefrontRequestParams(
  url: SearchListReader,
  filters: FilterState,
  page: number,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("pageSize", String(STOREFRONT_PAGE_SIZE));

  if (filters.inStock) params.set("inStock", "true");
  const minPrice = storefrontMinPrice(filters);
  if (minPrice !== undefined) params.set("minPrice", String(minPrice));
  if (filters.priceRange[1] < STOREFRONT_MAX_PRICE) {
    params.set("maxPrice", String(filters.priceRange[1]));
  }

  const urlSearch = url.get("search")?.trim();
  const urlGame = url.get("game")?.trim();

  appendAll(params, "type", filters.types);
  appendAll(params, "cardSet", filters.cardSets);
  appendAll(params, "language", filters.languages);
  if (urlSearch) params.set("search", urlSearch);
  if (urlGame) params.set("game", urlGame);
  if (filters.sort && filters.sort !== "newest") params.set("sort", filters.sort);

  for (const rarity of filters.rarities) params.append("rarity", rarity);
  for (const code of filters.setCodes) params.append("setCode", code);
  for (const tier of filters.rarityTiers) params.append("rarityTier", tier);
  for (const pokemonType of filters.pokemonTypes) params.append("pokemonType", pokemonType);

  return params;
}

export function productFiltersFromSearchParams(searchParams: SearchListReader): ProductFilters {
  const page = Number(searchParams.get("page") ?? "1");
  const requestedSize = Number(searchParams.get("pageSize") ?? "24");
  const pageSize = Number.isFinite(requestedSize)
    ? Math.min(100, Math.max(1, Math.floor(requestedSize)))
    : 24;
  const minPrice = searchParams.get("minPrice");
  const maxPrice = searchParams.get("maxPrice");
  const setCodes = searchParams.getAll("setCode").filter(Boolean);
  const rarityTiers = searchParams.getAll("rarityTier").filter(Boolean);
  const types = searchParams.getAll("type").filter(Boolean);
  const cardSets = searchParams.getAll("cardSet").filter(Boolean);
  const rarities = searchParams.getAll("rarity").filter(Boolean);
  const pokemonTypes = searchParams.getAll("pokemonType").filter(Boolean);
  const languages = searchParams.getAll("language").filter(Boolean);
  const sort = (searchParams.get("sort") as ProductSort | null) ?? "newest";

  return {
    page: Number.isNaN(page) ? 1 : page,
    pageSize: Number.isNaN(pageSize) ? 24 : pageSize,
    minPrice: minPrice ? Number(minPrice) : undefined,
    maxPrice: maxPrice ? Number(maxPrice) : undefined,
    cardSet: cardSets[0],
    cardSets: cardSets.length ? cardSets : undefined,
    rarity: rarities[0],
    rarities: rarities.length ? rarities : undefined,
    setCodes: setCodes.length ? setCodes : undefined,
    rarityTiers: rarityTiers.length ? rarityTiers : undefined,
    pokemonType: pokemonTypes[0],
    pokemonTypes: pokemonTypes.length ? pokemonTypes : undefined,
    type: types[0],
    types: types.length ? types : undefined,
    inStock: searchParams.get("inStock") === "true",
    search: searchParams.get("search") ?? undefined,
    language: languages[0],
    languages: languages.length ? languages : undefined,
    game: searchParams.get("game") ?? undefined,
    sort,
    stocked: searchParams.get("stocked") === "1",
  };
}

/** The list currently on screen. A response for any other query is not shown. */
export function catalogForRequest(
  loaded: { key: string; data: ProductsResponse } | null,
  activeKey: string,
): ProductsResponse | null {
  if (!loaded || loaded.key !== activeKey) return null;
  return loaded.data;
}

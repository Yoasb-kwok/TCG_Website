import type { ProductSort, ProductType, ProductsResponse } from "@/lib/types";
import type { ProductFilters } from "@/lib/products";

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

/** Writes the panel's category choices onto the current query, dropping a cleared category. */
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
  params.delete("page");
  return params;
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
 * Query string the storefront sends to the catalog.
 * Category fields come from the panel. Seed that panel from the URL
 * with filtersFromSearchParams so a menu link still applies on first paint.
 * Search and game stay on the URL.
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
  params.set(
    "minPrice",
    String(filters.priceRange[0] > 0 ? filters.priceRange[0] : 1),
  );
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

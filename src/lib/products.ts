import { catalogFrameProduct } from "@/lib/catalog-frame";
import { DEMO_PRODUCTS } from "@/lib/demo-products";
import { productSlugCandidates } from "@/lib/product-slug";
import { isSupportedCatalogGame, productMatchesGame } from "@/lib/games";
import { taxonomyFromCard } from "@/lib/card-taxonomy";
import { resolveCatalogProductSearch } from "@/lib/catalog-product-search";
import { productMatchesSearch, productSearchOr } from "@/lib/product-search";
import { getSortIndexFromMap } from "@/lib/taxonomy-db";
import {
  compareMinPrice,
  compareProductIds,
  minListedPrice,
  productListOrderBy,
  rankProductIdsByMinPrice,
} from "@/lib/product-list-order";
import { compareRarityLabels, productRarityLabel, rankProductIdsByRarity } from "@/lib/rarity-order";
import {
  isSinglesListing,
  mapCatalogSeriesNames,
  sortSinglesForStorefront,
  type CatalogSeriesNameSource,
} from "@/lib/single-groups";
import { stockedFacets } from "@/lib/pos-catalog-filter";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type {
  ProductType,
  ProductWithVariants,
  ProductsResponse,
  ProductSort,
} from "@/lib/types";

export interface ProductFilters {
  page?: number;
  pageSize?: number;
  minPrice?: number;
  maxPrice?: number;
  cardSet?: string;
  cardSets?: string[];
  rarity?: string;
  rarities?: string[];
  setCodes?: string[];
  rarityTiers?: string[];
  pokemonType?: string;
  pokemonTypes?: string[];
  type?: ProductType;
  types?: string[];
  inStock?: boolean;
  search?: string;
  language?: string;
  languages?: string[];
  sort?: ProductSort;
  game?: string;
  /** POS dropdowns. Distinct stored setCode and rarityTier, not enriched guesses. */
  stocked?: boolean;
}

function chosenValues(values?: string[], single?: string): string[] {
  const source = values && values.length > 0 ? values : single ? [single] : [];
  return [...new Set(source.map((value) => value.trim()).filter(Boolean))];
}

export function enrichProduct<T extends ProductWithVariants>(p: T): T {
  const t = taxonomyFromCard({
    externalCardId: p.externalCardId ?? p.variants[0]?.sku,
    rarity: p.rarity,
    name: p.name,
    setCode: p.setCode,
    rarityTier: p.rarityTier,
  });
  return {
    ...p,
    setCode: p.setCode ?? t.setCode,
    rarityTier: p.rarityTier ?? t.rarityTier,
  };
}

/** 列表回傳前保留資料庫原值，分組不會讀到推斷出來的系列或稀有度。 */
function presentListedProduct<T extends ProductWithVariants>(product: T): T {
  return {
    ...enrichProduct(product),
    storedSetCode: product.setCode ?? null,
    storedRarity: product.rarity ?? null,
    storedRarityTier: product.rarityTier ?? null,
  };
}

function sortProducts(
  products: ProductWithVariants[],
  sort: ProductSort = "newest",
  sortMaps?: { setCode: Record<string, number> },
): ProductWithVariants[] {
  const list = [...products];
  const setMap = sortMaps?.setCode ?? {};
  switch (sort) {
    case "setCode":
      return list.sort((a, b) => {
        const sa = getSortIndexFromMap(setMap, a.setCode, 999);
        const sb = getSortIndexFromMap(setMap, b.setCode, 999);
        if (sa !== sb) return sa - sb;
        const byName = a.name.localeCompare(b.name, "zh-HK");
        return byName === 0 ? compareProductIds(a.id, b.id) : byName;
      });
    case "rarityTier":
      return list.sort((a, b) => {
        const byRarity = compareRarityLabels(productRarityLabel(a), productRarityLabel(b));
        if (byRarity !== 0) return byRarity;
        const byName = a.name.localeCompare(b.name, "zh-HK");
        return byName === 0 ? compareProductIds(a.id, b.id) : byName;
      });
    case "priceAsc":
    case "priceDesc":
      return list.sort((a, b) =>
        compareMinPrice(
          { id: a.id, minPrice: minListedPrice(a.variants.map((variant) => variant.price)) },
          { id: b.id, minPrice: minListedPrice(b.variants.map((variant) => variant.price)) },
          sort === "priceAsc" ? "asc" : "desc",
        ),
      );
    default:
      return list;
  }
}

function buildFilterMeta(products: ProductWithVariants[]) {
  const cardSets = [...new Set(products.map((p) => p.cardSet).filter(Boolean))] as string[];
  const rarities = [...new Set(products.map((p) => p.rarity).filter(Boolean))] as string[];
  const pokemonTypes = [
    ...new Set(products.map((p) => p.pokemonType).filter(Boolean)),
  ] as string[];
  const setCodes = [...new Set(products.map((p) => p.setCode).filter(Boolean))] as string[];
  const rarityTiers = [
    ...new Set(products.map((p) => p.rarityTier).filter(Boolean)),
  ] as string[];
  const types = [...new Set(products.map((p) => p.type).filter(Boolean))] as string[];
  const languages = [...new Set(products.map((p) => p.language).filter(Boolean))] as string[];

  return {
    cardSets,
    rarities,
    pokemonTypes,
    setCodes,
    rarityTiers,
    types,
    languages,
  };
}

function emptyProducts(filters: ProductFilters): ProductsResponse {
  return {
    products: [],
    total: 0,
    page: filters.page ?? 1,
    pageSize: filters.pageSize ?? 24,
    totalPages: 1,
    selectionSetCodes: [],
    filters: {
      cardSets: [],
      rarities: [],
      pokemonTypes: [],
      setCodes: [],
      rarityTiers: [],
      types: [],
      languages: [],
    },
    ...(filters.stocked ? { stocked: stockedFacets([]) } : {}),
  };
}

/**
 * Variant constraint on the catalog query.
 * Undefined means price and stock are not constrained, so a price of 0 stays listed.
 * The storefront only sends minPrice when a listing should hide that price.
 */
export function listingVariantWhere(filters: {
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
}): { price?: { gte?: number; lte?: number }; stock?: { gt: number } } | undefined {
  const variantWhere: { price?: { gte?: number; lte?: number }; stock?: { gt: number } } = {};
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    variantWhere.price = {};
    if (filters.minPrice !== undefined) variantWhere.price.gte = filters.minPrice;
    if (filters.maxPrice !== undefined) variantWhere.price.lte = filters.maxPrice;
  }
  if (filters.inStock) variantWhere.stock = { gt: 0 };
  return variantWhere.price || variantWhere.stock ? variantWhere : undefined;
}

function setCodesOnProducts(products: { setCode?: string | null }[]): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const product of products) {
    const code = product.setCode?.trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    codes.push(code);
  }
  return codes;
}

function narrowDemoProducts(filters: ProductFilters, ignoreSetCodes = false): ProductWithVariants[] {
  let products = DEMO_PRODUCTS.map(presentListedProduct);

  if (filters.search) {
    products = products.filter((p) => productMatchesSearch(p, filters.search!));
  }

  const types = chosenValues(filters.types, filters.type);
  if (types.length) {
    products = products.filter((p) => types.includes(p.type));
  }

  const cardSets = chosenValues(filters.cardSets, filters.cardSet);
  if (cardSets.length) {
    products = products.filter((p) =>
      cardSets.some((cardSet) => p.cardSet?.toLowerCase().includes(cardSet.toLowerCase())),
    );
  }

  const rarities = chosenValues(filters.rarities, filters.rarity);
  if (rarities.length) {
    products = products.filter((p) => p.rarity != null && rarities.includes(p.rarity));
  }

  if (!ignoreSetCodes && filters.setCodes?.length) {
    products = products.filter((p) => p.setCode && filters.setCodes!.includes(p.setCode));
  }

  if (filters.rarityTiers?.length) {
    products = products.filter(
      (p) => p.rarityTier && filters.rarityTiers!.includes(p.rarityTier),
    );
  }

  const pokemonTypes = chosenValues(filters.pokemonTypes, filters.pokemonType);
  if (pokemonTypes.length) {
    products = products.filter(
      (p) => p.pokemonType != null && pokemonTypes.includes(p.pokemonType),
    );
  }

  const languages = chosenValues(filters.languages, filters.language);
  if (languages.length) {
    products = products.filter((p) => languages.includes(p.language));
  }

  if (filters.game) {
    products = products.filter((p) => productMatchesGame(p.game, filters.game));
  }

  if (filters.inStock) {
    products = products.filter((p) => p.variants.some((v) => v.stock > 0));
  }

  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    products = products.filter((p) => {
      const minVariantPrice = Math.min(...p.variants.map((v) => v.price));
      if (filters.minPrice !== undefined && minVariantPrice < filters.minPrice) {
        return false;
      }
      if (filters.maxPrice !== undefined && minVariantPrice > filters.maxPrice) {
        return false;
      }
      return true;
    });
  }

  return products;
}

function filterDemoProducts(filters: ProductFilters): ProductsResponse {
  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 24;
  const sort = filters.sort ?? "newest";
  const singlesListing = isSinglesListing(filters);
  const selection = narrowDemoProducts(filters, true);
  const narrowed = narrowDemoProducts(filters);
  const products = singlesListing
    ? sortSinglesForStorefront(narrowed, sort)
    : sortProducts(narrowed, sort);

  const total = products.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const paginated = products.slice(start, start + pageSize);

  return {
    products: paginated,
    total,
    page,
    pageSize,
    totalPages,
    selectionSetCodes: setCodesOnProducts(selection),
    filters: buildFilterMeta(DEMO_PRODUCTS.map(enrichProduct)),
    ...(singlesListing ? { seriesNames: {} } : {}),
    ...(filters.stocked ? { stocked: stockedFacets(DEMO_PRODUCTS) } : {}),
  };
}

function productDetailInclude() {
  return {
    variants: { orderBy: { price: "asc" as const } },
    images: { orderBy: { sortOrder: "asc" as const } },
  };
}

/**
 * Price is on variants. Rank the filtered ids first, then load one page in
 * that order, so skip/take cannot drop a cheap product that shares createdAt
 * with the rest of the import.
 */
async function findProductsOrderedByMinPrice(
  prisma: ReturnType<typeof getPrisma>,
  where: Prisma.ProductWhereInput,
  sort: "priceAsc" | "priceDesc",
  skip: number,
  take: number,
) {
  const ranked = await prisma.product.findMany({
    where,
    select: {
      id: true,
      variants: { select: { price: true } },
    },
  });
  const ids = rankProductIdsByMinPrice(
    ranked.map((product) => ({
      id: product.id,
      prices: product.variants.map((variant) => variant.price),
    })),
    sort,
  ).slice(skip, skip + take);
  if (ids.length === 0) return [];

  const rows = await prisma.product.findMany({
    where: { id: { in: ids } },
    include: productDetailInclude(),
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}

/**
 * 稀有度文字不能用 Prisma 排成指定次序。
 * 先排好符合條件的 id，再載入這一頁，避免過時的 raritySortIndex 把 AR 排到 MUR 前面。
 */
async function findProductsOrderedByRarity(
  prisma: ReturnType<typeof getPrisma>,
  where: Prisma.ProductWhereInput,
  skip: number,
  take: number,
) {
  const ranked = await prisma.product.findMany({
    where,
    select: {
      id: true,
      rarity: true,
      rarityTier: true,
      createdAt: true,
    },
  });
  const ids = rankProductIdsByRarity(ranked).slice(skip, skip + take);
  if (ids.length === 0) return [];

  const rows = await prisma.product.findMany({
    where: { id: { in: ids } },
    include: productDetailInclude(),
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}

/**
 * 單卡先依系列、再依稀有度排好整份結果，再切出這一頁。
 * 價格排序也走這裡，所以便宜的卡不會把同一個稀有度拆到不同區段。
 */
async function findSinglesGroupedPage(
  prisma: ReturnType<typeof getPrisma>,
  where: Prisma.ProductWhereInput,
  sort: ProductSort,
  skip: number,
  take: number,
) {
  const ranked = await prisma.product.findMany({
    where,
    select: {
      id: true,
      name: true,
      setCode: true,
      cardNumber: true,
      rarity: true,
      rarityTier: true,
      setSortIndex: true,
      createdAt: true,
      variants: { select: { price: true } },
    },
  });
  const ids = sortSinglesForStorefront(ranked, sort)
    .slice(skip, skip + take)
    .map((row) => row.id);
  if (ids.length === 0) return [];

  const rows = await prisma.product.findMany({
    where: { id: { in: ids } },
    include: productDetailInclude(),
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}

async function lookupSeriesNames(
  prisma: ReturnType<typeof getPrisma>,
  codes: string[],
): Promise<Record<string, string>> {
  const unique = [...new Set(codes.map((code) => code.trim()).filter(Boolean))];
  if (unique.length === 0) return {};
  const rows = await prisma.catalogSet.findMany({
    where: {
      OR: unique.map((code) => ({
        code: { equals: code, mode: "insensitive" as const },
      })),
    },
    select: { code: true, nameZhTw: true, nameEn: true, nameJa: true },
  });
  return mapCatalogSeriesNames(unique, rows satisfies CatalogSeriesNameSource[]);
}

export async function getProducts(filters: ProductFilters): Promise<ProductsResponse> {
  if (!isSupportedCatalogGame(filters.game)) {
    return emptyProducts(filters);
  }

  if (!isDatabaseConfigured()) {
    return filterDemoProducts(filters);
  }

  try {
    const page = Math.max(1, filters.page ?? 1);
    const requestedSize = filters.pageSize ?? 24;
    const pageSize = Math.min(100, Math.max(1, Number.isFinite(requestedSize) ? requestedSize : 24));
    const skip = (page - 1) * pageSize;
    const sort = filters.sort ?? "newest";
    const singlesListing = isSinglesListing(filters);

    const where: Record<string, unknown> = {};
    let catalog: ProductsResponse["catalog"];

    const types = chosenValues(filters.types, filters.type);
    if (types.length === 1) where.type = types[0];
    else if (types.length > 1) where.type = { in: types };

    const cardSets = chosenValues(filters.cardSets, filters.cardSet);
    if (cardSets.length === 1) {
      where.cardSet = { contains: cardSets[0], mode: "insensitive" };
    } else if (cardSets.length > 1) {
      where.AND = [
        {
          OR: cardSets.map((cardSet) => ({
            cardSet: { contains: cardSet, mode: "insensitive" as const },
          })),
        },
      ];
    }

    const rarities = chosenValues(filters.rarities, filters.rarity);
    if (rarities.length === 1) where.rarity = rarities[0];
    else if (rarities.length > 1) where.rarity = { in: rarities };

    if (filters.setCodes?.length) {
      where.setCode = { in: filters.setCodes };
    }
    if (filters.rarityTiers?.length) {
      where.rarityTier = { in: filters.rarityTiers };
    }

    const pokemonTypes = chosenValues(filters.pokemonTypes, filters.pokemonType);
    if (pokemonTypes.length === 1) where.pokemonType = pokemonTypes[0];
    else if (pokemonTypes.length > 1) where.pokemonType = { in: pokemonTypes };

    const languages = chosenValues(filters.languages, filters.language);
    if (languages.length === 1) where.language = languages[0];
    else if (languages.length > 1) where.language = { in: languages };
    if (filters.search) {
      const or = productSearchOr(filters.search);
      const resolved = await resolveCatalogProductSearch(filters.search);
      if (resolved.total > 0) {
        catalog = { cards: resolved.cards, total: resolved.total };
      }
      const combined = [...or, ...resolved.productOr];
      if (combined.length > 0) where.OR = combined;
    }

    const variantWhere = listingVariantWhere(filters);
    if (variantWhere) {
      where.variants = { some: variantWhere };
    }

    const prisma = getPrisma();
    const productWhere = where as Prisma.ProductWhereInput;
    const seriesWhere = { ...where };
    delete seriesWhere.setCode;
    const [products, total, allProducts, seriesRows] = await Promise.all([
      singlesListing
        ? findSinglesGroupedPage(prisma, productWhere, sort, skip, pageSize)
        : sort === "priceAsc" || sort === "priceDesc"
          ? findProductsOrderedByMinPrice(prisma, productWhere, sort, skip, pageSize)
          : sort === "rarityTier"
            ? findProductsOrderedByRarity(prisma, productWhere, skip, pageSize)
            : prisma.product.findMany({
              where: productWhere,
              include: productDetailInclude(),
              orderBy: productListOrderBy(sort),
              skip,
              take: pageSize,
            }),
      prisma.product.count({ where: productWhere }),
      prisma.product.findMany({
        select: {
          cardSet: true,
          rarity: true,
          pokemonType: true,
          cardCategory: true,
          setCode: true,
          rarityTier: true,
          type: true,
          language: true,
        },
      }),
      prisma.product.findMany({
        where: seriesWhere as Prisma.ProductWhereInput,
        select: { setCode: true },
        distinct: ["setCode"],
      }),
    ]);

    const mapped = (products as ProductWithVariants[]).map(presentListedProduct);
    let seriesNames: Record<string, string> | undefined;
    if (singlesListing) {
      try {
        seriesNames = await lookupSeriesNames(
          prisma,
          (products as { setCode?: string | null }[]).map((product) => product.setCode ?? ""),
        );
      } catch {
        seriesNames = {};
      }
    }

    const allMapped = allProducts.map((p) =>
      enrichProduct({
        ...p,
        id: "",
        name: "",
        slug: "",
        description: null,
        type: p.type,
        cardNumber: null,
        language: p.language,
        variants: [],
        images: [],
      } as ProductWithVariants),
    );

    return {
      products: mapped,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      selectionSetCodes: setCodesOnProducts(seriesRows),
      filters: buildFilterMeta(allMapped),
      ...(catalog ? { catalog } : {}),
      ...(seriesNames ? { seriesNames } : {}),
      ...(filters.stocked ? { stocked: stockedFacets(allProducts) } : {}),
    };
  } catch {
    return filterDemoProducts(filters);
  }
}

/** Figma smoke path uses the short slug. The seeded demo row keeps the demo- prefix. */
const STOREFRONT_SLUG_ALIASES: Record<string, string> = {
  "umbreon-vmax-evolving": "demo-umbreon-vmax-evolving",
};

function listedProductForSlug(candidates: string[]): ProductWithVariants | undefined {
  for (const candidate of candidates) {
    const framed = catalogFrameProduct(candidate);
    if (framed) return framed;
    const demo = DEMO_PRODUCTS.find((product) => product.slug === candidate);
    if (demo) return demo;
  }
  return undefined;
}

export async function getProductBySlug(slug: string): Promise<ProductWithVariants | null> {
  const candidates = productSlugCandidates(slug);
  const listed = listedProductForSlug(candidates);

  if (!isDatabaseConfigured()) {
    return listed ? enrichProduct(listed) : null;
  }

  try {
    const prisma = getPrisma();
    const include = productDetailInclude();
    for (const candidate of candidates) {
      const product =
        (await prisma.product.findUnique({ where: { slug: candidate }, include })) ??
        (STOREFRONT_SLUG_ALIASES[candidate]
          ? await prisma.product.findUnique({
              where: { slug: STOREFRONT_SLUG_ALIASES[candidate] },
              include,
            })
          : null);
      if (product) return enrichProduct(product as ProductWithVariants);
    }
    return null;
  } catch {
    return listed ? enrichProduct(listed) : null;
  }
}

import { ABOUT_CONTACT_BODY, resolveAboutContactBody } from "@/lib/about-contact";
import { SHOW_STORE_ADDRESS, SITE_BRAND, STORE } from "@/lib/constants";
import {
  bannerLayoutFromRow,
  defaultHomeBanners,
  isLegacyHomeBanner,
  resolveHeroLayout,
  type HomeBannerItem,
  type HomeHeroLayout,
} from "@/lib/home-hero";
import {
  resolveHomeServices,
  type HomeServiceCardContent,
} from "@/lib/home-services";
import { HOME_SHOWCASE_PRODUCTS } from "@/lib/home-showcase";
import { isPlayableMapVideoUrl } from "@/lib/map-video";
import {
  featuredExcludedTypes,
  HOME_FEATURED_LIMIT,
  isInStockProduct,
  mergeFeaturedProducts,
  type FeaturedSource,
} from "@/lib/popular-products";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { getStoreMapEmbedUrl } from "@/lib/store-maps";
import type { ProductWithVariants } from "@/lib/types";

export type { HomeBannerItem, HomeHeroLayout } from "@/lib/home-hero";

export interface AboutSectionItem {
  id: string;
  title: string;
  body: string;
}

export interface AboutContent {
  pageTitle: string;
  pageSubtitle: string;
  sections: AboutSectionItem[];
  storeAddressZh: string;
  storeAddressEn: string;
  storeHours: string;
  storeMtr: string;
  mapEmbedUrl: string;
  mapVideoUrl: string;
  contactBody: string;
  showStoreInfo: boolean;
}

export const DEFAULT_ABOUT_CONTENT: AboutContent = {
  pageTitle: "關於我們",
  pageSubtitle: `${SITE_BRAND} — 香港 Pokémon TCG 專門店`,
  sections: [
    {
      id: "who-we-are",
      title: "我們是誰",
      body:
        `${SITE_BRAND} 專注 Pokémon TCG 的卡牌平台。我們提供單卡買賣、最新系列封盒及補充包現貨，並定期舉辦店內標準賽及新手友善賽，歡迎各位訓練家交流、組牌與對戰。\n\n` +
        "無論你是收藏玩家、競技牌手，還是剛入門的新手，我們都樂意為你解答卡牌、品相及賽制相關問題。",
    },
    {
      id: "what-we-offer",
      title: "我們提供",
      body:
        "Pokémon TCG 單卡、封盒、補充包及周邊配件\n" +
        "每週店賽 — 標準賽制、瑞士輪及淘汰賽\n" +
        "門市自取（詳情請下單後與我們確認）",
    },
  ],
  storeAddressZh: STORE.address.zh,
  storeAddressEn: STORE.address.en,
  storeHours: STORE.hours,
  storeMtr: STORE.mtr,
  mapEmbedUrl: getStoreMapEmbedUrl(),
  mapVideoUrl: "",
  contactBody: ABOUT_CONTACT_BODY,
  showStoreInfo: SHOW_STORE_ADDRESS,
};

export interface HomeContent {
  /** Active banners only. */
  banners: HomeBannerItem[];
  hero: HomeHeroLayout;
  featuredProducts: ProductWithVariants[];
  /** True when banner or featured data comes from defaults, not CMS rows */
  fallback: boolean;
  /** True when every featured slot comes from the sales ranking (no manual pick shown) */
  featuredAuto: boolean;
}

export function getDefaultHomeBanners(): HomeBannerItem[] {
  return defaultHomeBanners();
}

export function homeBannerFromRow(row: {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  href: string;
  gradient: string;
  active: boolean;
  sortIndex: number;
}): HomeBannerItem {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    image: row.imageUrl,
    href: row.href,
    ...bannerLayoutFromRow(row),
    active: row.active,
    sortIndex: row.sortIndex,
  };
}

const productInclude = {
  variants: { orderBy: { price: "asc" as const } },
  images: { orderBy: { sortOrder: "asc" as const } },
};

const inStockShowcase = HOME_SHOWCASE_PRODUCTS.filter(isInStockProduct).slice(0, 4);

export interface PopularProductSummary {
  id: string;
  name: string;
  purchaseCount: number;
}

export interface HomeFeaturedItem {
  product: ProductWithVariants;
  source: FeaturedSource;
  purchaseCount: number;
}

/** Product type values that can never be 熱門商品 (飲品／零食). */
export async function loadFeaturedExcludedTypes(): Promise<string[]> {
  if (!isDatabaseConfigured()) return featuredExcludedTypes();
  try {
    const options = await getPrisma().taxonomyOption.findMany({
      where: { kind: "PRODUCT_TYPE" },
      select: { value: true, label: true },
    });
    return featuredExcludedTypes(options);
  } catch {
    return featuredExcludedTypes();
  }
}

/**
 * In-stock products, excluding 飲品／零食, ranked by units on paid, shipped, or completed orders.
 */
export async function loadPopularProducts(
  limit = HOME_FEATURED_LIMIT,
  excludedTypes?: string[],
): Promise<{
  products: ProductWithVariants[];
  summaries: PopularProductSummary[];
}> {
  const showcase = () => {
    const products = inStockShowcase.slice(0, limit);
    return {
      products,
      summaries: products.map((product) => ({
        id: product.id,
        name: product.name,
        purchaseCount: 0,
      })),
    };
  };
  if (!isDatabaseConfigured()) return showcase();

  try {
    const prisma = getPrisma();
    const excluded = excludedTypes ?? (await loadFeaturedExcludedTypes());
    const rows = await prisma.$queryRaw<Array<{ id: string; purchase_count: number }>>`
      SELECT p.id,
             COALESCE(
               SUM(oi.quantity) FILTER (
                 WHERE o.status IN (
                   'PAID'::"OrderStatus",
                   'SHIPPED'::"OrderStatus",
                   'COMPLETED'::"OrderStatus"
                 )
               ),
               0
             )::int AS purchase_count
      FROM "Product" p
      JOIN "ProductVariant" v ON v."productId" = p.id
      LEFT JOIN "OrderItem" oi ON oi."variantId" = v.id
      LEFT JOIN "Order" o ON o.id = oi."orderId"
      WHERE EXISTS (
        SELECT 1 FROM "ProductVariant" s
        WHERE s."productId" = p.id AND s.stock > 0
      )
        AND NOT (p.type = ANY(${excluded}::text[]))
      GROUP BY p.id, p."createdAt"
      ORDER BY purchase_count DESC, p."createdAt" DESC
      LIMIT ${limit}
    `;
    const ids = rows.map((row) => row.id);
    if (!ids.length) return { products: [], summaries: [] };

    const found = await prisma.product.findMany({
      where: { id: { in: ids } },
      include: productInclude,
    });
    const order = new Map(ids.map((id, index) => [id, index]));
    const counts = new Map(rows.map((row) => [row.id, Number(row.purchase_count) || 0]));
    const products = (found as ProductWithVariants[])
      .filter(isInStockProduct)
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return {
      products,
      summaries: products.map((product) => ({
        id: product.id,
        name: product.name,
        purchaseCount: counts.get(product.id) ?? 0,
      })),
    };
  } catch {
    return showcase();
  }
}

/**
 * Homepage 熱門商品: the merchant's picks from HomeFeaturedProduct in their saved order,
 * then the sales ranking for any slots left. No picks means the sales ranking alone.
 */
export async function loadHomeFeatured(): Promise<HomeFeaturedItem[]> {
  const excluded = await loadFeaturedExcludedTypes();
  let manual: ProductWithVariants[] = [];
  if (isDatabaseConfigured()) {
    try {
      const rows = await getPrisma().homeFeaturedProduct.findMany({
        orderBy: { sortIndex: "asc" },
        include: { product: { include: productInclude } },
      });
      manual = rows
        .map((row) => row.product as ProductWithVariants)
        .filter((product) => !excluded.includes(product.type));
    } catch {
      manual = [];
    }
  }
  const popular = await loadPopularProducts(HOME_FEATURED_LIMIT + manual.length, excluded);
  const counts = new Map(popular.summaries.map((row) => [row.id, row.purchaseCount]));
  return mergeFeaturedProducts(manual, popular.products).map((row) => ({
    ...row,
    purchaseCount: counts.get(row.product.id) ?? 0,
  }));
}

export async function getHomeServices(): Promise<HomeServiceCardContent[]> {
  if (!isDatabaseConfigured()) return resolveHomeServices([]);
  try {
    const rows = await getPrisma().homeServiceCard.findMany({
      orderBy: { sortIndex: "asc" },
    });
    return resolveHomeServices(rows);
  } catch {
    return resolveHomeServices([]);
  }
}

export interface PublicRecycleListing {
  id: string;
  productId: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  setCode: string | null;
  cardNumber: string | null;
  quantity: number;
  price: number;
}

export async function getPublicRecycleListings(): Promise<PublicRecycleListing[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const rows = await getPrisma().recycleListing.findMany({
      where: { active: true, quantity: { gt: 0 } },
      orderBy: [{ sortIndex: "asc" }, { createdAt: "asc" }],
      include: {
        product: {
          include: { images: { orderBy: { sortOrder: "asc" }, take: 1 } },
        },
      },
    });
    return rows
      .filter((row) => row.product.type === "SINGLE")
      .map((row) => ({
        id: row.id,
        productId: row.productId,
        name: row.product.name,
        slug: row.product.slug,
        imageUrl: row.product.images[0]?.url ?? null,
        setCode: row.product.setCode,
        cardNumber: row.product.cardNumber,
        quantity: row.quantity,
        price: row.price,
      }));
  } catch {
    return [];
  }
}

function normalizeSections(raw: unknown): AboutSectionItem[] {
  if (!Array.isArray(raw)) return DEFAULT_ABOUT_CONTENT.sections;
  const sections = raw
    .map((item, index) => {
      const row = item as Partial<AboutSectionItem>;
      const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : `section-${index + 1}`;
      const title = typeof row.title === "string" ? row.title.trim() : "";
      const body = typeof row.body === "string" ? row.body.trim() : "";
      if (!title || !body) return null;
      return { id, title, body };
    })
    .filter(Boolean) as AboutSectionItem[];
  return sections.length ? sections : DEFAULT_ABOUT_CONTENT.sections;
}

/** Stored copy that still names the previous street address. */
function isLegacyStoreCopy(value: string | null | undefined): boolean {
  if (!value) return false;
  return /宏開道|wang hoi/i.test(value);
}

function resolveStoreAddress(stored: string | null | undefined, fallback: string): string {
  const value = stored?.trim() ?? "";
  if (!value || isLegacyStoreCopy(value)) return fallback;
  return value;
}

function normalizeMapEmbedUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  const text = raw.trim();
  if (!text) return "";

  const iframeMatch = text.match(/src=["']([^"']+)["']/i);
  const url = iframeMatch?.[1] ?? text;

  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    const host = parsed.hostname.toLowerCase();
    const allowed = host.endsWith("google.com") || host.endsWith("google.com.hk") || host === "maps.google.com";
    return allowed ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export async function getHomeContent(): Promise<HomeContent> {
  const defaultBanners = getDefaultHomeBanners();
  const featured = await loadHomeFeatured();
  const featuredProducts = featured.map((row) => row.product);
  const featuredAuto = featured.every((row) => row.source === "auto");

  const fallback: HomeContent = {
    banners: defaultBanners,
    hero: resolveHeroLayout(defaultBanners),
    featuredProducts,
    fallback: true,
    featuredAuto,
  };

  if (!isDatabaseConfigured()) return fallback;

  try {
    const prisma = getPrisma();
    const bannerRows = await prisma.homeBanner.findMany({
      orderBy: [{ sortIndex: "asc" }, { createdAt: "asc" }],
    });
    const rows = bannerRows.map(homeBannerFromRow);
    const activeRows = rows.filter((item) => item.active);

    const usingDefaultBanners =
      activeRows.length === 0 || activeRows.every((item) => isLegacyHomeBanner(item));
    const banners = usingDefaultBanners ? defaultBanners : activeRows;

    return {
      banners,
      hero: resolveHeroLayout(usingDefaultBanners ? defaultBanners : rows),
      featuredProducts,
      fallback: usingDefaultBanners,
      featuredAuto,
    };
  } catch {
    return fallback;
  }
}

export async function getAboutContent(): Promise<AboutContent> {
  if (!isDatabaseConfigured()) return DEFAULT_ABOUT_CONTENT;

  try {
    const prisma = getPrisma();
    const row = await prisma.aboutPageContent.findUnique({
      where: { id: "default" },
    });
    if (!row) return DEFAULT_ABOUT_CONTENT;

    const legacyAddress =
      isLegacyStoreCopy(row.storeAddressZh) || isLegacyStoreCopy(row.storeAddressEn);
    const storedMap = normalizeMapEmbedUrl(row.mapEmbedUrl);
    const mapEmbedUrl =
      !storedMap || isLegacyStoreCopy(row.mapEmbedUrl)
        ? DEFAULT_ABOUT_CONTENT.mapEmbedUrl
        : storedMap;

    return {
      pageTitle: row.pageTitle || DEFAULT_ABOUT_CONTENT.pageTitle,
      pageSubtitle: row.pageSubtitle || DEFAULT_ABOUT_CONTENT.pageSubtitle,
      sections: normalizeSections(row.sections),
      storeAddressZh: resolveStoreAddress(row.storeAddressZh, DEFAULT_ABOUT_CONTENT.storeAddressZh),
      storeAddressEn: resolveStoreAddress(row.storeAddressEn, DEFAULT_ABOUT_CONTENT.storeAddressEn),
      storeHours: row.storeHours || DEFAULT_ABOUT_CONTENT.storeHours,
      storeMtr: row.storeMtr || DEFAULT_ABOUT_CONTENT.storeMtr,
      mapEmbedUrl,
      mapVideoUrl: row.mapVideoUrl && isPlayableMapVideoUrl(row.mapVideoUrl) ? row.mapVideoUrl : "",
      contactBody: resolveAboutContactBody(row.contactBody, DEFAULT_ABOUT_CONTENT.contactBody),
      showStoreInfo: legacyAddress ? SHOW_STORE_ADDRESS : row.showStoreInfo,
    };
  } catch {
    return DEFAULT_ABOUT_CONTENT;
  }
}

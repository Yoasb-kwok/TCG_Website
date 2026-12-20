import { HERO_BANNERS } from "./constants";

/** Right-hand art that stays with the Scarlet & Violet 151 copy until a merchant replaces it. */
export const BUILTIN_HERO_ARTWORK = "preset:sv151";

/** Designed cover art shipped in the repo. These files already contain their type. */
export const DESIGNED_COVER_PREFIX = "/banners/covers/";

const LEGACY_SET_LOGO = "images.pokemontcg.io/sv3pt5";

/** Previous default slides. A database that only has these should show the shipped covers. */
const LEGACY_COVER_IMAGES = ["/brand/home/pikachu-151.png"];

/** Left carousel, or one of the three stacked promo tiles on the right (top to bottom). */
export const HERO_SLOT = "hero";
export const TILE_SLOTS = ["tile_1", "tile_2", "tile_3"] as const;
export type TileSlot = (typeof TILE_SLOTS)[number];
export type BannerSlot = typeof HERO_SLOT | TileSlot;

export const BANNER_SLOT_LABELS: Record<BannerSlot, string> = {
  hero: "左側主輪播",
  tile_1: "右 1（上）",
  tile_2: "右 2（中）",
  tile_3: "右 3（下）",
};

export interface HomeBannerItem {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  href: string;
  slot: BannerSlot;
  /** HTML title/subtitle over the image. Off for artwork that already has its type. */
  showOverlay: boolean;
  active?: boolean;
  sortIndex?: number;
}

export interface HomeBannerLayout {
  slot: BannerSlot;
  showOverlay: boolean;
}

export interface HomeHeroLayout {
  slides: HomeBannerItem[];
  /** Always three entries, top to bottom. `null` is a tile the merchant switched off. */
  tiles: (HomeBannerItem | null)[];
}

export function isBannerSlot(value: unknown): value is BannerSlot {
  return value === HERO_SLOT || TILE_SLOTS.includes(value as TileSlot);
}

export function heroUsesBuiltinArtwork(slide: { title: string; image: string }): boolean {
  const image = slide.image.trim();
  if (!image || image === BUILTIN_HERO_ARTWORK) return true;
  return (
    image.includes(LEGACY_SET_LOGO) &&
    /scarlet/i.test(slide.title) &&
    slide.title.includes("151")
  );
}

export function bannerIsDesignedArtwork(image: string): boolean {
  return image.trim().startsWith(DESIGNED_COVER_PREFIX);
}

/** Left well, in carousel order. The store collage is the second slide. */
export const COVER_CAROUSEL_IMAGES = [
  "/banners/covers/01-wave-lucario.webp",
  "/banners/covers/05-store.webp",
] as const;

/** Right column, top to bottom. */
export const COVER_TILE_IMAGES = [
  "/banners/covers/02-singles.webp",
  "/banners/covers/03-preorder.webp",
  "/banners/covers/04-accessories.webp",
] as const;

/**
 * HomeBanner has no slot columns. The layout lives as JSON in the otherwise unused
 * `gradient` text column so production rows keep working without a migration.
 */
export function encodeBannerLayout(layout: HomeBannerLayout): string {
  return JSON.stringify({ slot: layout.slot, showOverlay: layout.showOverlay });
}

export function decodeBannerLayout(raw: string | null | undefined): HomeBannerLayout | null {
  const text = raw?.trim() ?? "";
  if (!text.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(text) as { slot?: unknown; showOverlay?: unknown };
    if (!isBannerSlot(parsed.slot)) return null;
    return { slot: parsed.slot, showOverlay: parsed.showOverlay === true };
  } catch {
    return null;
  }
}

/**
 * Rows saved before slots existed. The shipped covers go back to their designed place
 * with their baked-in type; any other image was a full-width slide with HTML copy.
 */
export function inferBannerLayout(image: string): HomeBannerLayout {
  const trimmed = image.trim();
  const tile = COVER_TILE_IMAGES.indexOf(trimmed as (typeof COVER_TILE_IMAGES)[number]);
  if (tile >= 0) return { slot: TILE_SLOTS[tile], showOverlay: false };
  if (bannerIsDesignedArtwork(trimmed)) return { slot: HERO_SLOT, showOverlay: false };
  return { slot: HERO_SLOT, showOverlay: true };
}

export function bannerLayoutFromRow(row: { imageUrl: string; gradient: string }): HomeBannerLayout {
  return decodeBannerLayout(row.gradient) ?? inferBannerLayout(row.imageUrl);
}

export function defaultHomeBanners(): HomeBannerItem[] {
  return HERO_BANNERS.map((banner, index) => ({
    ...banner,
    sortIndex: index,
    active: true,
  }));
}

export function defaultTileBanner(slot: TileSlot): HomeBannerItem {
  const banner = defaultHomeBanners().find((item) => item.slot === slot);
  if (!banner) throw new Error(`No default banner for ${slot}`);
  return banner;
}

function renderable(banner: HomeBannerItem): boolean {
  return banner.active !== false && !heroUsesBuiltinArtwork(banner);
}

/**
 * Always the split cover: carousel on the left, three tiles on the right.
 * An empty carousel or a tile with no row falls back to the shipped cover for that place.
 */
export function resolveHeroLayout(banners: readonly HomeBannerItem[]): HomeHeroLayout {
  const defaults = defaultHomeBanners();
  const slides = banners.filter((banner) => banner.slot === HERO_SLOT && renderable(banner));
  const tiles = TILE_SLOTS.map((slot) => {
    const row = banners.find((banner) => banner.slot === slot);
    if (!row) return defaults.find((banner) => banner.slot === slot) ?? null;
    return renderable(row) ? row : null;
  });
  return {
    slides: slides.length ? slides : defaults.filter((banner) => banner.slot === HERO_SLOT),
    tiles,
  };
}

export function isLegacyHomeBanner(slide: { title: string; image: string }): boolean {
  if (heroUsesBuiltinArtwork(slide)) return true;
  const image = slide.image.trim();
  return LEGACY_COVER_IMAGES.some((legacy) => image === legacy);
}

import { HERO_SLOT, TILE_SLOTS, isBannerSlot, type BannerSlot } from "./home-hero";
import { isSafeImageDataUrl } from "./image-upload";

export const BANNER_TITLE_MAX = 120;
export const BANNER_SUBTITLE_MAX = 200;
export const BANNER_HERO_MAX = 12;

export interface HomeBannerInput {
  title: string;
  subtitle: string;
  image: string;
  href: string;
  slot: BannerSlot;
  showOverlay: boolean;
  active: boolean;
}

function isSiteRelativePath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\");
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Empty (no link), a site path such as `/products?listing=latest`, or an http(s) URL. */
export function isSafeBannerHref(raw: string): boolean {
  const href = raw.trim();
  if (!href) return true;
  if (/[\s\u0000-\u001f]/.test(href)) return false;
  return isSiteRelativePath(href) || isHttpUrl(href);
}

/** A file under this site, an http(s) URL, or the raster data URL `/api/admin/upload` returns without Blob. */
export function isSafeBannerImage(raw: string): boolean {
  const image = raw.trim();
  if (!image) return false;
  if (image.startsWith("data:")) return isSafeImageDataUrl(image);
  if (/[\s\u0000-\u001f]/.test(image)) return false;
  return isSiteRelativePath(image) || isHttpUrl(image);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function label(slot: BannerSlot, heroIndex: number): string {
  if (slot === HERO_SLOT) return `左側輪播第 ${heroIndex} 張`;
  return `右 ${TILE_SLOTS.indexOf(slot) + 1}`;
}

/**
 * Validates the `banners` array of `PUT /api/admin/content/home`.
 * Returns rows in save order: carousel slides first (as given), then tiles top to bottom.
 */
export function parseHomeBannersInput(
  raw: unknown,
): { ok: true; banners: HomeBannerInput[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "缺少 Banner 資料" };

  const slides: HomeBannerInput[] = [];
  const tiles = new Map<BannerSlot, HomeBannerInput>();

  for (const item of raw) {
    const row = (item ?? {}) as Record<string, unknown>;
    const slot = row.slot ?? HERO_SLOT;
    if (!isBannerSlot(slot)) return { ok: false, error: "Banner 位置無效" };
    const name = label(slot, slides.length + 1);

    const banner: HomeBannerInput = {
      title: text(row.title),
      subtitle: text(row.subtitle),
      image: text(row.image),
      href: text(row.href),
      slot,
      showOverlay: row.showOverlay === true,
      active: row.active !== false,
    };

    if (!banner.image) return { ok: false, error: `${name}：請上傳圖片或填寫圖片網址` };
    if (!isSafeBannerImage(banner.image)) {
      return { ok: false, error: `${name}：圖片網址須為 / 開頭、http(s) 網址或上傳的圖片` };
    }
    if (!isSafeBannerHref(banner.href)) {
      return { ok: false, error: `${name}：「點擊後前往」的外部網址須為完整網址，例如 https://example.com` };
    }
    if (banner.showOverlay && !banner.title) {
      return { ok: false, error: `${name}：顯示疊加文字時須填寫標題` };
    }
    if (banner.title.length > BANNER_TITLE_MAX) {
      return { ok: false, error: `${name}：標題最多 ${BANNER_TITLE_MAX} 字` };
    }
    if (banner.subtitle.length > BANNER_SUBTITLE_MAX) {
      return { ok: false, error: `${name}：副標最多 ${BANNER_SUBTITLE_MAX} 字` };
    }

    if (slot === HERO_SLOT) {
      slides.push(banner);
    } else {
      if (tiles.has(slot)) return { ok: false, error: `${name} 只可設定一張圖` };
      tiles.set(slot, banner);
    }
  }

  if (!slides.length) return { ok: false, error: "左側主輪播最少要有一張" };
  if (slides.length > BANNER_HERO_MAX) {
    return { ok: false, error: `左側主輪播最多 ${BANNER_HERO_MAX} 張` };
  }

  const orderedTiles = TILE_SLOTS.flatMap((slot) => {
    const tile = tiles.get(slot);
    return tile ? [tile] : [];
  });
  return { ok: true, banners: [...slides, ...orderedTiles] };
}

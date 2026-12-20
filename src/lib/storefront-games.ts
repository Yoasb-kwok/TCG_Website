import { CATALOG_GAMES, DEFAULT_CATALOG_GAME, type CatalogGameSlug } from "@/lib/games";

/**
 * Card game themes the merchant shows on the storefront.
 * Pinned themes sit on the top bar (at most MAX_PINNED_GAMES). Visible themes
 * that are not pinned go under 商品. Hidden themes stay in admin only.
 */
export interface StorefrontGameTheme {
  slug: string;
  label: string;
  subtitle: string;
  /** Site path the theme opens. Empty means /products?game=<slug>. */
  href: string;
  visible: boolean;
  pinned: boolean;
  /** Product-type shelves (單卡, 封盒 …) as a dropdown under the theme. */
  showTypeLinks: boolean;
}

export const MAX_PINNED_GAMES = 3;
export const MAX_GAME_THEMES = 50;
export const PINNED_LIMIT_MESSAGE = `導覽列最多置頂 ${MAX_PINNED_GAMES} 個遊戲，請先取消其他遊戲的置頂。`;

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** TRTCG's starting list: 寶可夢 on the top bar, every other built-in line hidden. */
export function defaultStorefrontGames(): StorefrontGameTheme[] {
  return (
    Object.entries(CATALOG_GAMES) as [CatalogGameSlug, (typeof CATALOG_GAMES)[CatalogGameSlug]][]
  ).map(([slug, game]) => {
    const pokemon = slug === DEFAULT_CATALOG_GAME;
    return {
      slug,
      label: pokemon ? "寶可夢" : game.label,
      subtitle: pokemon ? game.label : "secondary" in game ? game.secondary : "",
      href: "",
      visible: pokemon,
      pinned: pokemon,
      showTypeLinks: pokemon,
    };
  });
}

export function gameThemeHref(game: Pick<StorefrontGameTheme, "slug" | "href">): string {
  return game.href || `/products?game=${encodeURIComponent(game.slug)}`;
}

export function normalizeGameSlug(value: string): string {
  return value.trim().toLowerCase();
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function safeHref(value: string): boolean {
  return value === "" || (value.startsWith("/") && !value.startsWith("//") && !/\s/.test(value));
}

export type ParsedStorefrontGames =
  | { ok: true; games: StorefrontGameTheme[] }
  | { ok: false; error: string };

/** Admin save. Every rule is also checked in the admin form before it posts. */
export function parseStorefrontGames(input: unknown): ParsedStorefrontGames {
  if (!Array.isArray(input)) return { ok: false, error: "遊戲主題資料格式不正確" };
  if (input.length > MAX_GAME_THEMES) {
    return { ok: false, error: `最多只可建立 ${MAX_GAME_THEMES} 個遊戲主題` };
  }

  const games: StorefrontGameTheme[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const label = text(row.label);
    const slug = normalizeGameSlug(text(row.slug));
    const subtitle = text(row.subtitle);
    const href = text(row.href);
    if (!label) return { ok: false, error: "請輸入遊戲名稱" };
    if (label.length > 40) return { ok: false, error: `「${label}」名稱太長（最多 40 字）` };
    if (subtitle.length > 60) return { ok: false, error: `「${label}」副標題太長（最多 60 字）` };
    if (!SLUG_PATTERN.test(slug)) {
      return {
        ok: false,
        error: `「${label}」的代碼只可用英文小寫、數字及「-」，最多 40 字，例如 one-piece`,
      };
    }
    if (seen.has(slug)) return { ok: false, error: `代碼「${slug}」重複，每個遊戲主題的代碼必須不同` };
    if (!safeHref(href)) {
      return { ok: false, error: `「${label}」的連結必須是站內路徑，以 / 開頭，例如 /products?search=ONE+PIECE` };
    }
    const visible = row.visible === true;
    const pinned = row.pinned === true;
    if (pinned && !visible) {
      return { ok: false, error: `「${label}」已隱藏，不能置頂到導覽列` };
    }
    seen.add(slug);
    games.push({ slug, label, subtitle, href, visible, pinned, showTypeLinks: row.showTypeLinks === true });
  }

  if (games.filter((game) => game.pinned).length > MAX_PINNED_GAMES) {
    return { ok: false, error: PINNED_LIMIT_MESSAGE };
  }
  return { ok: true, games };
}

/** Stored JSON that no longer passes the admin rules falls back to the starting list. */
export function storedStorefrontGames(raw: unknown): StorefrontGameTheme[] {
  const list = raw && typeof raw === "object" && "games" in raw ? (raw as { games: unknown }).games : raw;
  const parsed = parseStorefrontGames(list);
  return parsed.ok ? parsed.games : defaultStorefrontGames();
}

export function pinnedGameThemes(games: readonly StorefrontGameTheme[]): StorefrontGameTheme[] {
  return games.filter((game) => game.visible && game.pinned).slice(0, MAX_PINNED_GAMES);
}

/** Visible themes that are not on the top bar. They are listed under 商品. */
export function shopGameThemes(games: readonly StorefrontGameTheme[]): StorefrontGameTheme[] {
  const pinned = new Set(pinnedGameThemes(games).map((game) => game.slug));
  return games.filter((game) => game.visible && !pinned.has(game.slug));
}

export function visibleGameThemes(games: readonly StorefrontGameTheme[]): StorefrontGameTheme[] {
  return games.filter((game) => game.visible);
}

export function findGameTheme(
  games: readonly StorefrontGameTheme[],
  slug: string | null | undefined,
): StorefrontGameTheme | null {
  const key = slug ? normalizeGameSlug(slug) : "";
  if (!key) return null;
  return games.find((game) => game.slug === key) ?? null;
}

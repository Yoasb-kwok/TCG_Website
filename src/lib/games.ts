/**
 * Built-in game slugs. Which ones the storefront shows, and where, is the
 * merchant's 遊戲主題 setting (src/lib/storefront-games.ts); this list is its
 * starting point. Pokémon is the live catalog. Other lines open as 敬請期待
 * and stay unsupported, so the catalog query does not invent products for
 * them. No game query is the full shoppable catalog (全部商品).
 */

export const DEFAULT_CATALOG_GAME = "pokemon";

export const CATALOG_GAMES = {
  pokemon: { label: "Pokémon TCG", supported: true },
  "one-piece": { label: "海賊王 ONE PIECE", supported: false },
  "dragon-ball": { label: "龍珠 Dragon Ball", supported: false },
  league: { label: "英雄聯盟", supported: false, secondary: "符文戰場 Riftbound" },
  gundam: { label: "高達卡牌遊戲 Gundam Card Game", supported: false },
  lorcana: { label: "Disney Lorcana TCG", supported: false },
  hololive: { label: "Hololive OCG", supported: false },
  "union-arena": { label: "UNION ARENA", supported: false },
  "weiss-schwarz": { label: "Weiß Schwarz", supported: false },
  ultraman: { label: "Ultraman Card Game", supported: false },
  digimon: { label: "數碼暴龍 DIGIMON", supported: false },
  gyc: { label: "五等分の花嫁 GYC", supported: false },
  cyberpunk: { label: "Cyberpunk", supported: false },
} as const;

export type CatalogGameSlug = keyof typeof CATALOG_GAMES;

export interface CatalogGame {
  slug: string;
  label: string;
  supported: boolean;
  secondary?: string;
}

export function catalogGame(slug: string | null | undefined): CatalogGame | null {
  const key = slug?.trim().toLowerCase();
  if (!key) return null;
  const known = CATALOG_GAMES[key as CatalogGameSlug];
  if (known) {
    return {
      slug: key,
      label: known.label,
      supported: known.supported,
      ...("secondary" in known ? { secondary: known.secondary } : {}),
    };
  }
  return { slug: key, label: slug?.trim() || key, supported: false };
}

/** No game query means the full catalog. Unknown or unsupported slugs do not. */
export function isSupportedCatalogGame(slug: string | null | undefined): boolean {
  const game = catalogGame(slug);
  if (!game) return true;
  return game.supported;
}

/** Named lines that are listed in the menu but have no catalog of their own. */
export function isComingSoonGame(slug: string | null | undefined): boolean {
  const game = catalogGame(slug);
  if (!game || game.supported) return false;
  return Object.prototype.hasOwnProperty.call(CATALOG_GAMES, game.slug);
}

export function productMatchesGame(
  productGame: string | null | undefined,
  filter: string | null | undefined,
): boolean {
  const requested = filter?.trim().toLowerCase();
  if (!requested) return true;
  const actual = productGame?.trim().toLowerCase() || DEFAULT_CATALOG_GAME;
  return actual === requested;
}

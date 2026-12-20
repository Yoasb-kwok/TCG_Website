/**
 * Storefront game slugs.
 * Pokémon is the live catalog. Other named lines appear in the menu as
 * 敬請期待 and stay unsupported, so the catalog query does not invent products
 * for them. No game query is the full shoppable catalog (全部商品).
 *
 * `hidden: true` keeps a line out of every storefront menu, and its
 * /products?game= page sends shoppers to Pokémon. Boss asked for the
 * non-Pokémon lines to be hidden; delete the flag to list one again.
 */

export const DEFAULT_CATALOG_GAME = "pokemon";

export const CATALOG_GAMES = {
  pokemon: { label: "Pokémon TCG", supported: true },
  "one-piece": { label: "海賊王 ONE PIECE", supported: false, hidden: true },
  "dragon-ball": { label: "龍珠 Dragon Ball", supported: false, hidden: true },
  league: { label: "英雄聯盟", supported: false, secondary: "符文戰場 Riftbound", hidden: true },
  gundam: { label: "高達卡牌遊戲 Gundam Card Game", supported: false, hidden: true },
  lorcana: { label: "Disney Lorcana TCG", supported: false, hidden: true },
  hololive: { label: "Hololive OCG", supported: false, hidden: true },
  "union-arena": { label: "UNION ARENA", supported: false, hidden: true },
  "weiss-schwarz": { label: "Weiß Schwarz", supported: false, hidden: true },
  ultraman: { label: "Ultraman Card Game", supported: false, hidden: true },
  digimon: { label: "數碼暴龍 DIGIMON", supported: false, hidden: true },
  gyc: { label: "五等分の花嫁 GYC", supported: false, hidden: true },
  cyberpunk: { label: "Cyberpunk", supported: false, hidden: true },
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

/** Named lines kept in code and admin taxonomy but left off the storefront. */
export function isHiddenCatalogGame(slug: string | null | undefined): boolean {
  const key = slug?.trim().toLowerCase();
  if (!key || !Object.prototype.hasOwnProperty.call(CATALOG_GAMES, key)) return false;
  const known = CATALOG_GAMES[key as CatalogGameSlug];
  return "hidden" in known && known.hidden === true;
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

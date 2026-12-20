import { PRODUCT_TYPES } from "@/lib/constants";
import {
  CATALOG_GAMES,
  DEFAULT_CATALOG_GAME,
  isHiddenCatalogGame,
  type CatalogGameSlug,
} from "@/lib/games";
import { isHiddenStorefrontProductType } from "@/lib/storefront-categories";
import {
  isStorefrontOptionHidden,
  type StorefrontVisibilityRow,
} from "@/lib/storefront-visibility";

export const ALL_PRODUCTS_LABEL = "全部商品";
export const ALL_PRODUCTS_HREF = "/products";
export const COMING_SOON_LABEL = "敬請期待";

export interface StorefrontGameLine {
  slug: CatalogGameSlug;
  label: string;
  secondary?: string;
  status: "live" | "soon";
  href: string;
}

export interface PokemonTypeLink {
  type: string;
  label: string;
  href: string;
}

/** Top-level game lines. Pokémon is live; every other line is navigation only. */
export const STOREFRONT_GAME_LINES: readonly StorefrontGameLine[] = (
  Object.entries(CATALOG_GAMES) as [CatalogGameSlug, (typeof CATALOG_GAMES)[CatalogGameSlug]][]
).map(([slug, game]) => ({
  slug,
  label: game.label,
  ...("secondary" in game ? { secondary: game.secondary } : {}),
  status: game.supported ? "live" : "soon",
  href: `/products?game=${slug}`,
}));

/**
 * Shoppable Pokémon shelves. These are the current product types, not a
 * series tree. Accessories stay on this list. Snacks stay in the catalog
 * and admin, and are omitted from the header menu and the products list.
 */
export const POKEMON_TYPE_LINKS: readonly PokemonTypeLink[] = PRODUCT_TYPES.filter(
  (type) => !isHiddenStorefrontProductType(type.value, type.label),
).map((type) => ({
  type: type.value,
  label: type.label,
  href: `/products?game=${DEFAULT_CATALOG_GAME}&type=${type.value}`,
}));

/**
 * Lines flagged `hidden` in CATALOG_GAMES never show. The rest stay listed
 * until an admin marks that slug inactive.
 */
export function visibleStorefrontGameLines(
  games?: StorefrontVisibilityRow[] | null,
): StorefrontGameLine[] {
  return STOREFRONT_GAME_LINES.filter(
    (line) => !isHiddenCatalogGame(line.slug) && !isStorefrontOptionHidden(games, line.slug),
  );
}

/** Pokémon shelves stay listed until an admin marks that product type inactive. */
export function visiblePokemonTypeLinks(
  productTypes?: StorefrontVisibilityRow[] | null,
): PokemonTypeLink[] {
  return POKEMON_TYPE_LINKS.filter((link) => !isStorefrontOptionHidden(productTypes, link.type));
}

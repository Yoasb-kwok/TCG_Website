import { PRODUCT_TYPES } from "@/lib/constants";
import { DEFAULT_CATALOG_GAME } from "@/lib/games";
import { isHiddenStorefrontProductType } from "@/lib/storefront-categories";
import {
  isStorefrontOptionHidden,
  type StorefrontVisibilityRow,
} from "@/lib/storefront-visibility";

export const ALL_PRODUCTS_LABEL = "全部商品";
export const ALL_PRODUCTS_HREF = "/products";
export const COMING_SOON_LABEL = "敬請期待";

export interface GameTypeLink {
  type: string;
  label: string;
  href: string;
}

/**
 * Shoppable shelves under a game theme. These are the current product types,
 * not a series tree. Accessories stay on this list. Snacks stay in the catalog
 * and admin, and are omitted from the header menu and the products list.
 * Each shelf stays listed until an admin marks that product type inactive.
 */
export function gameTypeLinks(
  slug: string,
  productTypes?: StorefrontVisibilityRow[] | null,
): GameTypeLink[] {
  return PRODUCT_TYPES.filter(
    (type) =>
      !isHiddenStorefrontProductType(type.value, type.label) &&
      !isStorefrontOptionHidden(productTypes, type.value),
  ).map((type) => ({
    type: type.value,
    label: type.label,
    href: `/products?game=${encodeURIComponent(slug)}&type=${type.value}`,
  }));
}

export const POKEMON_TYPE_LINKS: readonly GameTypeLink[] = gameTypeLinks(DEFAULT_CATALOG_GAME);

export function visiblePokemonTypeLinks(
  productTypes?: StorefrontVisibilityRow[] | null,
): GameTypeLink[] {
  return gameTypeLinks(DEFAULT_CATALOG_GAME, productTypes);
}

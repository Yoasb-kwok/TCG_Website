import { LATEST_LISTING_HREF } from "@/lib/constants";
import { EVENT_NEWS_HREF, EVENT_NEWS_LABEL } from "@/lib/event-news";
import { isSupportedCatalogGame } from "@/lib/games";
import { ALL_PRODUCTS_HREF, ALL_PRODUCTS_LABEL, gameTypeLinks } from "@/lib/storefront-game-lines";
import {
  defaultStorefrontGames,
  gameThemeHref,
  pinnedGameThemes,
  shopGameThemes,
  type StorefrontGameTheme,
} from "@/lib/storefront-games";
import type { StorefrontVisibilityRow } from "@/lib/storefront-visibility";

export interface HeaderNavLink {
  label: string;
  href: string;
}

export interface HeaderNavItem {
  id: string;
  label: string;
  href?: string;
  /** Game theme slug this column opens. */
  game?: string;
  /** Existing catalog line with no products. The products page already shows 敬請期待. */
  comingSoon?: boolean;
  children?: readonly HeaderNavLink[];
}

/** Columns after the pinned game themes and 商品. POS still uses NAV_ITEMS. */
export const HEADER_NAV_TAIL: readonly HeaderNavItem[] = [
  { id: "latest", label: "最新預訂", href: LATEST_LISTING_HREF },
  { id: "membership", label: "會員計劃", href: "/membership" },
  { id: "events", label: EVENT_NEWS_LABEL, href: EVENT_NEWS_HREF },
  {
    id: "services",
    label: "卡牌服務",
    children: [
      { label: "單卡回收", href: "/recycle" },
      { label: "店賽報名", href: "/tournaments" },
      { label: "關於我們", href: "/about" },
      { label: "送貨方式", href: "/shipping" },
      { label: "付款方式", href: "/payment" },
    ],
  },
];

function gameNavItem(
  game: StorefrontGameTheme,
  productTypes?: StorefrontVisibilityRow[] | null,
): HeaderNavItem {
  const children = game.showTypeLinks
    ? gameTypeLinks(game.slug, productTypes).map((link) => ({ label: link.label, href: link.href }))
    : [];
  return {
    id: `game-${game.slug}`,
    label: game.label,
    href: gameThemeHref(game),
    game: game.slug,
    ...(isSupportedCatalogGame(game.slug) ? {} : { comingSoon: true }),
    ...(children.length > 0 ? { children } : {}),
  };
}

/**
 * Pinned game themes, then 商品, then the fixed columns. Visible themes that
 * are not pinned become 商品's dropdown; with none, 商品 is a plain link.
 */
export function visibleHeaderNav(input?: {
  games?: readonly StorefrontGameTheme[] | null;
  productTypes?: StorefrontVisibilityRow[] | null;
}): HeaderNavItem[] {
  const games = input?.games ?? defaultStorefrontGames();
  const shop = shopGameThemes(games);
  const products: HeaderNavItem = {
    id: "products",
    label: "商品",
    href: ALL_PRODUCTS_HREF,
    ...(shop.length > 0
      ? {
          children: [
            { label: ALL_PRODUCTS_LABEL, href: ALL_PRODUCTS_HREF },
            ...shop.map((game) => ({ label: game.label, href: gameThemeHref(game) })),
          ],
        }
      : {}),
  };
  return [
    ...pinnedGameThemes(games).map((game) => gameNavItem(game, input?.productTypes)),
    products,
    ...HEADER_NAV_TAIL,
  ];
}

export function headerNavItemCurrent(
  item: HeaderNavItem,
  input: { pathname: string; game: string; latest: boolean },
): boolean {
  if (item.game) return input.pathname === "/products" && input.game === item.game;
  if (item.id === "latest") return input.latest && input.pathname === "/products";
  if (item.id === "products") {
    if (input.pathname !== "/products" || input.latest) return false;
    if (!input.game) return true;
    return (item.children ?? []).some((child) => child.href === `/products?game=${input.game}`);
  }
  if (item.id === "membership") return input.pathname === "/membership";
  if (item.children) return item.children.some((child) => child.href === input.pathname);
  return item.href === input.pathname;
}

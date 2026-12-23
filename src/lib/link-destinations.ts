import { LATEST_LISTING_HREF, PRODUCT_TYPES } from "@/lib/constants";
import { EVENT_NEWS_HREF, EVENT_NEWS_LABEL } from "@/lib/event-news";
import { isHiddenStorefrontProductType } from "@/lib/storefront-categories";
import { ALL_PRODUCTS_HREF, ALL_PRODUCTS_LABEL, gameTypeLinks } from "@/lib/storefront-game-lines";
import type { StorefrontGameTheme } from "@/lib/storefront-games";

/**
 * Storefront pages a merchant can send a banner, card or menu item to,
 * so admin forms offer a dropdown instead of a raw path.
 */
export interface LinkDestination {
  href: string;
  label: string;
}

export interface LinkDestinationGroup {
  label: string;
  options: LinkDestination[];
}

type GameSource = Pick<StorefrontGameTheme, "slug" | "label" | "visible" | "showTypeLinks">;

const STOREFRONT_TYPES = PRODUCT_TYPES.filter((type) => !isHiddenStorefrontProductType(type.value, type.label));

export function gameProductsHref(slug: string): string {
  return `/products?game=${encodeURIComponent(slug)}`;
}

export function linkDestinationGroups(games: readonly GameSource[] = []): LinkDestinationGroup[] {
  const visibleGames = games.filter((game) => game.visible);
  const groups: LinkDestinationGroup[] = [
    {
      label: "常用頁面",
      options: [
        { href: "/", label: "首頁" },
        { href: ALL_PRODUCTS_HREF, label: ALL_PRODUCTS_LABEL },
        { href: LATEST_LISTING_HREF, label: "最新預訂" },
      ],
    },
    {
      label: "商品分類",
      options: STOREFRONT_TYPES.map((type) => ({ href: `/products?type=${type.value}`, label: type.label })),
    },
  ];
  if (visibleGames.length > 0) {
    groups.push({
      label: "遊戲商品頁",
      options: visibleGames.flatMap((game) => [
        { href: gameProductsHref(game.slug), label: game.label },
        ...(game.showTypeLinks
          ? gameTypeLinks(game.slug).map((link) => ({ href: link.href, label: `${game.label} · ${link.label}` }))
          : []),
      ]),
    });
  }
  groups.push({
    label: "店舖資訊",
    options: [
      { href: "/recycle", label: "單卡回收" },
      { href: "/tournaments", label: "店賽報名" },
      { href: EVENT_NEWS_HREF, label: EVENT_NEWS_LABEL },
      { href: "/membership", label: "會員計劃" },
      { href: "/about", label: "關於我們" },
      { href: "/shipping", label: "送貨方式" },
      { href: "/payment", label: "付款方式" },
    ],
  });
  return groups;
}

/** Same page regardless of query order or a trailing slash; null when not a site path. */
export function sitePathKey(href: string): string | null {
  const value = href.trim();
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  try {
    const url = new URL(value, "http://site.local");
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
    const params = [...url.searchParams.entries()].sort(([a, av], [b, bv]) =>
      a === b ? av.localeCompare(bv) : a.localeCompare(b),
    );
    const query = new URLSearchParams(params).toString();
    return query ? `${path}?${query}` : path;
  } catch {
    return null;
  }
}

export function findLinkDestination(
  href: string,
  groups: readonly LinkDestinationGroup[],
): LinkDestination | null {
  const key = sitePathKey(href);
  if (!key) return null;
  for (const group of groups) {
    const match = group.options.find((option) => sitePathKey(option.href) === key);
    if (match) return match;
  }
  return null;
}

export function isExternalHref(href: string): boolean {
  try {
    const url = new URL(href.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Plain-language name for a saved link that is not one of the dropdown
 * choices, e.g. 「海賊王 · 單卡」 for a hidden game's shelf. Null when unknown.
 */
export function describeSitePath(href: string, games: readonly Pick<GameSource, "slug" | "label">[] = []): string | null {
  const key = sitePathKey(href);
  if (!key) return null;
  const url = new URL(key, "http://site.local");
  if (url.pathname !== "/products") return null;
  const game = url.searchParams.get("game");
  const type = url.searchParams.get("type");
  const known = [...url.searchParams.keys()].every((name) => name === "game" || name === "type");
  if (!known || (!game && !type)) return null;
  const gameLabel = game ? games.find((row) => row.slug === game)?.label : null;
  const typeLabel = type ? PRODUCT_TYPES.find((row) => row.value === type)?.label : null;
  if ((game && !gameLabel) || (type && !typeLabel)) return null;
  return [gameLabel, typeLabel].filter(Boolean).join(" · ");
}

/** Friendly text for an admin list: preset name, external host, or the raw path. */
export function linkDestinationLabel(
  href: string,
  games: readonly GameSource[] = [],
): string {
  const value = href.trim();
  if (!value) return "不設連結";
  const preset = findLinkDestination(value, linkDestinationGroups(games));
  if (preset) return preset.label;
  const described = describeSitePath(value, games);
  if (described) return described;
  if (isExternalHref(value)) return `外部網址：${new URL(value).host}`;
  return `自訂連結：${value}`;
}

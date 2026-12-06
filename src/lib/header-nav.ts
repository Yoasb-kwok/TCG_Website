import { LATEST_LISTING_HREF } from "@/lib/constants";
import { POKEMON_TYPE_LINKS } from "@/lib/storefront-game-lines";

export const HEADER_POKEMON_HREF = "/products?game=pokemon";
export const HEADER_RIFTBOUND_HREF = "/products?game=league";

export interface HeaderNavLink {
  label: string;
  href: string;
}

export interface HeaderNavItem {
  id: string;
  label: string;
  href?: string;
  /** Existing catalog line with no products. The products page already shows 敬請期待. */
  comingSoon?: boolean;
  children?: readonly HeaderNavLink[];
}

/** Storefront header only. POS still uses NAV_ITEMS. */
export const HEADER_NAV: readonly HeaderNavItem[] = [
  {
    id: "pokemon",
    label: "寶可夢",
    href: HEADER_POKEMON_HREF,
    children: POKEMON_TYPE_LINKS.map((link) => ({ label: link.label, href: link.href })),
  },
  {
    id: "riftbound",
    label: "符文戰場",
    href: HEADER_RIFTBOUND_HREF,
    comingSoon: true,
  },
  { id: "products", label: "商品", href: "/products" },
  { id: "latest", label: "最新預訂", href: LATEST_LISTING_HREF },
  { id: "membership", label: "會員計劃", href: "/membership" },
  {
    id: "services",
    label: "卡牌服務",
    children: [
      { label: "單卡回收", href: "/recycle" },
      { label: "關於我們", href: "/about" },
      { label: "送貨方式", href: "/shipping" },
      { label: "付款方式", href: "/payment" },
    ],
  },
];

export function headerNavItemCurrent(
  item: HeaderNavItem,
  input: { pathname: string; game: string; latest: boolean },
): boolean {
  if (item.id === "pokemon") return input.pathname === "/products" && input.game === "pokemon";
  if (item.id === "riftbound") return input.pathname === "/products" && input.game === "league";
  if (item.id === "latest") return input.latest && input.pathname === "/products";
  if (item.id === "products") {
    return input.pathname === "/products" && !input.game && !input.latest;
  }
  if (item.id === "membership") return input.pathname === "/membership";
  if (item.children) return item.children.some((child) => child.href === input.pathname);
  return item.href === input.pathname;
}

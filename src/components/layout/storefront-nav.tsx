"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";
import { useStorefrontGames } from "@/providers/storefront-games-provider";
import {
  headerNavItemCurrent,
  visibleHeaderNav,
  type HeaderNavItem,
} from "@/lib/header-nav";
import { COMING_SOON_LABEL } from "@/lib/storefront-game-lines";
import { cn } from "@/lib/utils";

const linkClass =
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md text-[16px] font-medium leading-[1.45] text-white transition hover:text-trtcg-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trtcg-gold";

export function StorefrontDesktopNav({
  pathname,
  game,
  latest,
}: {
  pathname: string;
  game: string;
  latest: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { grouped } = usePublicTaxonomy();
  const games = useStorefrontGames();
  const items = visibleHeaderNav({ games, productTypes: grouped.PRODUCT_TYPE });

  function cancelClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }

  function scheduleClose() {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpenId(null), 150);
  }

  useEffect(() => () => cancelClose(), []);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] items-center justify-center gap-8 px-4 py-3 sm:px-6 xl:px-0">
      {items.map((item) => (
        <DesktopItem
          key={item.id}
          item={item}
          current={headerNavItemCurrent(item, { pathname, game, latest })}
          open={openId === item.id}
          onOpen={() => {
            cancelClose();
            setOpenId(item.id);
          }}
          onScheduleClose={scheduleClose}
          onCancelClose={cancelClose}
          onClose={() => setOpenId(null)}
        />
      ))}
    </div>
  );
}

function DesktopItem({
  item,
  current,
  open,
  onOpen,
  onScheduleClose,
  onCancelClose,
  onClose,
}: {
  item: HeaderNavItem;
  current: boolean;
  open: boolean;
  onOpen: () => void;
  onScheduleClose: () => void;
  onCancelClose: () => void;
  onClose: () => void;
}) {
  const children = item.children ?? [];
  const menuId = `storefront-nav-${item.id}`;

  if (children.length === 0) {
    return (
      <Link
        href={item.href ?? "/products"}
        className={cn(linkClass, current && "text-trtcg-gold")}
        aria-current={current ? "page" : undefined}
        aria-label={item.comingSoon ? `${item.label}，${COMING_SOON_LABEL}` : undefined}
        onMouseEnter={onScheduleClose}
      >
        {item.label}
      </Link>
    );
  }

  return (
    <div className="relative" onMouseEnter={onOpen} onMouseLeave={onScheduleClose}>
      <span className="inline-flex items-center gap-0.5">
        {item.href ? (
          <Link
            href={item.href}
            className={cn(linkClass, current && "text-trtcg-gold")}
            aria-current={current ? "page" : undefined}
            onClick={onClose}
          >
            {item.label}
          </Link>
        ) : (
          <button
            type="button"
            className={cn(linkClass, current && "text-trtcg-gold")}
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => (open ? onClose() : onOpen())}
          >
            {item.label}
          </button>
        )}
        <button
          type="button"
          className="rounded-md p-1 text-white hover:text-trtcg-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trtcg-gold"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={open ? `收合${item.label}` : `展開${item.label}`}
          onClick={() => (open ? onClose() : onOpen())}
        >
          <ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} aria-hidden="true" />
        </button>
      </span>
      {open ? (
        <div
          id={menuId}
          className="absolute top-full left-1/2 z-40 mt-2 min-w-44 -translate-x-1/2 rounded-md border border-[#e6dfd2] bg-[#f7f5ef] py-2 text-[#0a0a09] shadow-trtcg-card"
          onMouseEnter={onCancelClose}
          onMouseLeave={onScheduleClose}
        >
          {children.map((child) => (
            <Link
              key={child.href}
              href={child.href}
              className="block px-4 py-2 text-sm whitespace-nowrap text-[#0a0a09] hover:bg-black/5 hover:text-trtcg-header"
              onClick={onClose}
            >
              {child.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function StorefrontMobileNav({
  pathname,
  game,
  latest,
  onNavigate,
}: {
  pathname: string;
  game: string;
  latest: boolean;
  onNavigate: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const { grouped } = usePublicTaxonomy();
  const games = useStorefrontGames();
  const items = visibleHeaderNav({ games, productTypes: grouped.PRODUCT_TYPE });

  return (
    <div>
      {items.map((item) => {
        const current = headerNavItemCurrent(item, { pathname, game, latest });
        const children = item.children ?? [];
        if (children.length === 0) {
          return (
            <Link
              key={item.id}
              href={item.href ?? "/products"}
              className={cn(
                "block py-2 text-sm transition hover:text-trtcg-gold",
                current ? "text-trtcg-gold" : "text-white/80",
              )}
              aria-current={current ? "page" : undefined}
              aria-label={item.comingSoon ? `${item.label}，${COMING_SOON_LABEL}` : undefined}
              onClick={onNavigate}
            >
              {item.label}
            </Link>
          );
        }
        const open = openId === item.id;
        const panelId = `storefront-nav-mobile-${item.id}`;
        return (
          <div key={item.id}>
            <div className="flex items-center justify-between">
              {item.href ? (
                <Link
                  href={item.href}
                  className={cn(
                    "flex-1 py-2 text-sm transition hover:text-trtcg-gold",
                    current ? "text-trtcg-gold" : "text-white/80",
                  )}
                  aria-current={current ? "page" : undefined}
                  onClick={onNavigate}
                >
                  {item.label}
                </Link>
              ) : (
                <button
                  type="button"
                  className={cn(
                    "flex-1 py-2 text-left text-sm transition hover:text-trtcg-gold",
                    current ? "text-trtcg-gold" : "text-white/80",
                  )}
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => setOpenId(open ? null : item.id)}
                >
                  {item.label}
                </button>
              )}
              <button
                type="button"
                className="p-2 text-white/80 hover:text-trtcg-gold"
                aria-expanded={open}
                aria-controls={panelId}
                aria-label={open ? `收合${item.label}` : `展開${item.label}`}
                onClick={() => setOpenId(open ? null : item.id)}
              >
                <ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} aria-hidden="true" />
              </button>
            </div>
            {open ? (
              <div id={panelId} className="mb-2 rounded-md bg-[#f7f5ef] py-1">
                {children.map((child) => (
                  <Link
                    key={child.href}
                    href={child.href}
                    className="block px-4 py-2 text-sm text-[#0a0a09] hover:bg-black/5"
                    onClick={onNavigate}
                  >
                    {child.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

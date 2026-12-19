"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import styles from "@/components/pos/pos-sell.module.css";
import { BrandMark } from "@/components/layout/brand-mark";
import { NAV_ITEMS, SITE_BRAND } from "@/lib/constants";
import type { SiteBrand } from "@/lib/site-brand";
import { demoPosPath } from "@/lib/demo-paths";
import { DEMO_SHOP } from "@/lib/demo-shop";
import { POS_TABS, type PosTabId } from "@/lib/staff-nav";
import { cn } from "@/lib/utils";

export function PosShell({
  current,
  children,
  storefrontNav = false,
  demo = false,
  sell = false,
}: {
  current: PosTabId;
  children: React.ReactNode;
  /** 收卡沿用網店導覽，包括付款方式旁的單卡回收。 */
  storefrontNav?: boolean;
  /** Public demo register. Tabs stay under /pos/demo and skip auth. */
  demo?: boolean;
  /** Sell desk only. Hover, press, and tab scale stay off the other cashiers. */
  sell?: boolean;
}) {
  const { data: session } = useSession();
  const email = demo ? "示範收銀" : (session?.user?.email ?? "admin@trtcg.hk");
  const [brand, setBrand] = useState<SiteBrand>({ name: SITE_BRAND, logoUrl: "" });
  const tabsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = tabsRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [current]);

  useEffect(() => {
    if (demo) return;
    let cancelled = false;
    void fetch("/api/site-brand")
      .then((res) => res.json())
      .then((data: { brand?: SiteBrand }) => {
        if (!cancelled && data.brand?.name) setBrand(data.brand);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [demo]);

  return (
    <div
      className={cn(
        "pos-soft relative flex min-h-0 flex-col",
        demo ? "h-full" : "h-dvh",
        sell && styles.root,
      )}
      style={{ fontFamily: "var(--font-sans), sans-serif" }}
    >
      <div className="pos-wallpaper" aria-hidden />
      <header className="relative z-10 flex min-h-[96px] shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 bg-[#090909] px-4 py-4 lg:px-16">
        <div className="flex items-center gap-3 text-white">
          {demo ? (
            <span className="text-[22px] font-bold tracking-tight">{DEMO_SHOP.name}</span>
          ) : (
            <BrandMark name={brand.name} logoUrl={brand.logoUrl} size="pos" />
          )}
        </div>
        <nav
          ref={tabsRef}
          className={cn(
            "relative flex items-center gap-2 max-md:w-full max-md:overflow-x-auto max-md:[scrollbar-width:none] md:flex-wrap",
            sell && styles.tabs,
          )}
          aria-label="收銀"
        >
          {POS_TABS.map((item) => {
            const active = current === item.id;
            return (
              <Link
                key={item.id}
                href={demo ? demoPosPath(item.href) : item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center whitespace-nowrap rounded-[12px] px-3.5 py-[9px] text-[15px] text-white",
                  active ? "bg-[#e84e9e] font-bold" : "font-normal hover:bg-white/10",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-3">
          <Link href={demo ? "/admin/demo" : "/admin"} className="text-[14px] font-bold text-white hover:text-white/80">
            商家後台
          </Link>
          <span className="inline-flex items-center rounded-[12px] border border-[#ded6cb] bg-white px-3.5 py-2 text-[14px] text-[#171514]">
            {email}
          </span>
        </div>
      </header>
      {storefrontNav && (
        <nav
          aria-label="網店導覽"
          className="relative z-10 flex flex-wrap gap-x-4 gap-y-1 border-b border-[#ded6cb] px-4 py-2 lg:px-16"
        >
          {NAV_ITEMS.map((item) => (
            <Link key={item.href} href={item.href} className="text-[14px] font-bold text-[#706c68] hover:text-[#171514]">
              {item.label}
            </Link>
          ))}
        </nav>
      )}
      <div className="relative z-10 min-h-0 flex-1">{children}</div>
    </div>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useCallback, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { LayoutDashboard, LogOut, User, Menu, X } from "lucide-react";
import { SiteSearchInline, SiteSearchToggle } from "@/components/layout/site-search";
import { LocaleCurrencyMenu } from "@/components/layout/locale-currency-menu";
import { StorefrontDesktopNav, StorefrontMobileNav } from "@/components/layout/storefront-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { CartSheet } from "@/components/cart/cart-sheet";
import { SocialLinks } from "@/components/layout/social-links";
import { storefrontIconButton } from "@/components/home/home-layout";
import { BrandMark } from "@/components/layout/brand-mark";
import { useCart } from "@/providers/cart-provider";
import type { SiteBrand } from "@/lib/site-brand";
import type { ResolvedSocialLink } from "@/lib/social";
import { cn } from "@/lib/utils";

export function SiteHeader({
  socialLinks,
  brand,
}: {
  socialLinks: ResolvedSocialLink[];
  brand: SiteBrand;
}) {
  return (
    <Suspense fallback={<SiteHeaderView socialLinks={socialLinks} brand={brand} latest={false} game="" />}>
      <SiteHeaderQuery socialLinks={socialLinks} brand={brand} />
    </Suspense>
  );
}

function SiteHeaderQuery({
  socialLinks,
  brand,
}: {
  socialLinks: ResolvedSocialLink[];
  brand: SiteBrand;
}) {
  const searchParams = useSearchParams();
  return (
    <SiteHeaderView
      socialLinks={socialLinks}
      brand={brand}
      latest={searchParams.get("listing") === "latest"}
      game={searchParams.get("game")?.trim().toLowerCase() ?? ""}
    />
  );
}

function SiteHeaderView({
  socialLinks,
  brand,
  latest,
  game,
}: {
  socialLinks: ResolvedSocialLink[];
  brand: SiteBrand;
  latest: boolean;
  game: string;
}) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const { itemCount, isOpen, setIsOpen } = useCart();
  const cartLabel = itemCount > 0 ? `購物車，${itemCount} 件商品` : "購物車";
  const instagram = socialLinks.find((link) => link.id === "instagram") ?? null;
  const whatsapp = socialLinks.find((link) => link.id === "whatsapp") ?? null;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const isAdmin = session?.user?.role === "ADMIN";
  if (pathname !== menuPath) {
    setMenuPath(pathname);
    setMobileOpen(false);
    setSearchOpen(false);
  }

  function closeMenus() {
    setMobileOpen(false);
  }

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    setMobileOpen(false);
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
  }, []);

  const iconButton = storefrontIconButton;

  function renderSocialIcons() {
    return (
      <>
        <HeaderSocialIcon
          href={instagram?.href ?? null}
          label={instagram?.accessibleName ?? "Instagram"}
          className={iconButton}
        >
          <InstagramGlyph />
        </HeaderSocialIcon>
        <HeaderSocialIcon
          href={whatsapp?.href ?? null}
          label={whatsapp?.accessibleName ?? "WhatsApp 聯絡"}
          className={iconButton}
        >
          <WhatsAppGlyph />
        </HeaderSocialIcon>
      </>
    );
  }

  return (
    <header className="storefront-bar sticky top-0 z-50 text-white">
      <div className="relative mx-auto grid w-full max-w-[1280px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-3 pt-[14px] pb-[2px] sm:px-6 xl:px-0">
        <div className="flex w-full min-w-0 items-center gap-1.5 justify-self-start xl:gap-[22px]">
          <div className="flex items-center gap-1.5 xl:hidden">{renderSocialIcons()}</div>
          {searchOpen ? (
            <SiteSearchInline
              onClose={closeSearch}
              className={cn(
                // 窄螢幕：搜尋框留在頁首第一列，從右側圖示位置向左展開，不另開下一列。
                "max-[959px]:absolute max-[959px]:inset-y-0 max-[959px]:left-3 max-[959px]:right-[4rem] max-[959px]:z-30 max-[959px]:bg-[#0F2439]",
                "sm:max-[959px]:left-6 sm:max-[959px]:right-[5.75rem]",
                // 寬度夠停在標誌右側時，只佔圖示那一側，不蓋住置中標誌。
                "min-[960px]:max-xl:absolute min-[960px]:max-xl:top-1/2 min-[960px]:max-xl:right-[5.75rem] min-[960px]:max-xl:z-30 min-[960px]:max-xl:w-[min(22rem,calc(50%-5.75rem-88px))] min-[960px]:max-xl:-translate-y-1/2",
                // 桌面：取代左上角圖示，在同一格向右展開。
                "xl:w-full xl:max-w-[22rem]",
              )}
            />
          ) : (
            <div className="hidden xl:block">
              <SiteSearchToggle appearance="ink" expanded={false} onToggle={openSearch} />
            </div>
          )}
        </div>
        <Link href="/" className="flex items-end justify-center px-2">
          <BrandMark name={brand.name} logoUrl={brand.logoUrl} />
        </Link>

        <div className="flex w-full min-w-0 items-center justify-end gap-1.5 justify-self-end text-white xl:gap-[22px]">
          <div className="hidden items-center gap-[22px] xl:flex">
            <UserMenu tone="onDark" />
            <LocaleCurrencyMenu tone="onDark" />
            {renderSocialIcons()}
          </div>
          {!searchOpen && (
            <div className="xl:hidden">
              <SiteSearchToggle appearance="ink" expanded={false} onToggle={openSearch} />
            </div>
          )}
          <button
            type="button"
            className={cn(iconButton, "relative")}
            aria-label={cartLabel}
            aria-expanded={isOpen}
            aria-controls="storefront-cart"
            onClick={() => setIsOpen(true)}
          >
            <Image src="/brand/home/icon-bag.svg" alt="" width={22} height={22} unoptimized />
            {itemCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-2 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-trtcg-gold px-1 text-[10px] font-medium text-trtcg-header"
              >
                {itemCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className={cn(iconButton, "xl:hidden")}
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "關閉選單" : "開啟選單"}
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <nav aria-label="商店" className="hidden border-t border-white/15 xl:block">
        <StorefrontDesktopNav pathname={pathname} game={game} latest={latest} />
      </nav>

      {mobileOpen && (
        <div className="storefront-bar border-t border-white/15 px-4 py-4 text-white xl:hidden">
          {session?.user ? (
            <>
              <p className="mb-2 truncate py-2 text-sm text-white">
                {session.user.name ?? session.user.email}
              </p>
              <Link href="/account/preorders" className="mb-2 block py-2 text-sm text-white/80 hover:text-white" onClick={closeMenus}>
                我的預購
              </Link>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="mb-2 flex items-center gap-2 py-2 text-sm text-pink-400 hover:text-pink-300"
                  onClick={closeMenus}
                >
                  <LayoutDashboard className="h-4 w-4" />
                  商家後台
                </Link>
              )}
              <button
                type="button"
                className="mb-2 flex w-full items-center gap-2 py-2 text-sm text-white/80 hover:text-white"
                onClick={() => {
                  closeMenus();
                  signOut({ callbackUrl: "/login" });
                }}
              >
                <LogOut className="h-4 w-4" />
                登出
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="mb-2 flex items-center gap-2 py-2 text-sm text-white/80 hover:text-white"
              onClick={closeMenus}
            >
              <User className="h-4 w-4" />
              登入 / 註冊
            </Link>
          )}
          <StorefrontMobileNav pathname={pathname} game={game} latest={latest} onNavigate={closeMenus} />
          {socialLinks.length > 0 && (
            <div className="mt-3 border-t border-white/15 pt-3">
              <p className="mb-1 text-xs font-semibold text-white">社交媒體</p>
              <SocialLinks links={socialLinks} variant="header" />
            </div>
          )}
        </div>
      )}

      <CartSheet />
    </header>
  );
}

function HeaderSocialIcon({
  href,
  label,
  className,
  children,
}: {
  href: string | null;
  label: string;
  className: string;
  children: ReactNode;
}) {
  if (!href) {
    return (
      <a href="#" aria-label={label} className={className} onClick={(event) => event.preventDefault()}>
        {children}
      </a>
    );
  }

  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={className}>
      {children}
    </a>
  );
}

function InstagramGlyph() {
  return (
    <svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true" fill="none">
      <rect x="3.2" y="3.2" width="15.6" height="15.6" rx="4.4" stroke="currentColor" strokeWidth="1.375" />
      <circle cx="11" cy="11" r="3.6" stroke="currentColor" strokeWidth="1.375" />
      <circle cx="16.1" cy="5.9" r="0.8" fill="currentColor" />
    </svg>
  );
}

function WhatsAppGlyph() {
  return (
    <svg viewBox="0 0 25 25" width="22" height="22" aria-hidden="true" fill="none">
      <path
        d="M21.3542 12.2917C21.356 13.8417 20.9509 15.3651 20.1794 16.7094C19.4078 18.0538 18.2969 19.1721 16.9576 19.9525C15.6183 20.7328 14.0977 21.1479 12.5477 21.1563C10.9976 21.1646 9.4726 20.7659 8.125 20L3.125 21.3542L4.47917 16.4583C3.92941 15.2734 3.64864 13.9816 3.65696 12.6754C3.66529 11.3692 3.96251 10.081 4.52733 8.90326C5.09214 7.72547 5.91055 6.68724 6.92388 5.86301C7.9372 5.03877 9.12035 4.44895 10.3885 4.13583C11.6566 3.82271 12.9783 3.79405 14.2588 4.05191C15.5393 4.30976 16.7469 4.84775 17.795 5.62728C18.8431 6.40682 19.7058 7.4086 20.3211 8.5608C20.9364 9.71299 21.2892 10.9871 21.3542 12.2917Z"
        stroke="currentColor"
        strokeWidth="1.5625"
        strokeLinejoin="round"
      />
      <path
        d="M8.4375 7.70833L10 7.29167L11.1458 9.6875L10.2083 10.8333C10.9339 11.9612 11.893 12.9203 13.0208 13.6458L14.1667 12.7083L16.5625 13.8542L16.1458 15.4167C15.8333 16.7708 14.0625 16.7708 12.2917 15.8333C10.4981 14.7887 9.02192 13.2766 8.02083 11.4583C7.08333 9.6875 7.08333 8.02083 8.4375 7.70833Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  );
}

"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { StorefrontWallpaper } from "@/components/home/home-textures";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { isDemoShellPath } from "@/lib/demo-paths";
import type { ResolvedSocialLink } from "@/lib/social";
import type { SiteBrand } from "@/lib/site-brand";
import { cn } from "@/lib/utils";

function WhatsAppButton({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed right-4 bottom-6 z-40 flex size-12 items-center justify-center rounded-full bg-trtcg-lime shadow-trtcg-card transition hover:bg-trtcg-lime/80"
      aria-label="WhatsApp 聯絡"
    >
      <Image src="/brand/home/icon-whatsapp.svg" alt="" width={25} height={25} unoptimized />
    </a>
  );
}

export function StorefrontFrame({
  children,
  whatsappHref,
  socialLinks,
  brand,
}: {
  children: React.ReactNode;
  whatsappHref: string | null;
  socialLinks: ResolvedSocialLink[];
  brand: SiteBrand;
}) {
  const pathname = usePathname();
  const locked = pathname === "/tournaments/live" || pathname.startsWith("/pos");
  const demoShell = isDemoShellPath(pathname);
  const merchant = pathname.startsWith("/admin");
  const catalogPath = pathname === "/products" || pathname.startsWith("/products/");
  const surface = !locked && !demoShell && !merchant;

  if (locked || demoShell) {
    return (
      <div className={locked ? "min-h-dvh flex-1 lg:h-dvh lg:overflow-hidden" : "flex min-h-full flex-1 flex-col"}>
        {children}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative flex min-h-full flex-1 flex-col",
        surface && "storefront-canvas isolate",
      )}
    >
      {surface ? <StorefrontWallpaper /> : null}
      <SiteHeader socialLinks={socialLinks} brand={brand} />
      <main className={cn("relative z-[1]", pathname === "/cart" ? "shrink-0" : "flex-1")}>{children}</main>
      <div
        className={cn(
          "relative z-[1]",
          surface && "mx-auto w-full max-w-[1280px] px-4 sm:px-6 xl:px-0",
          (pathname === "/" || catalogPath) && "pt-8 pb-12",
          pathname === "/cart" && "pb-[48px]",
          surface && pathname !== "/" && !catalogPath && pathname !== "/cart" && "pb-12",
        )}
      >
        <SiteFooter socialLinks={socialLinks} brand={brand} inset={surface} />
      </div>
      {whatsappHref ? <WhatsAppButton href={whatsappHref} /> : null}
    </div>
  );
}

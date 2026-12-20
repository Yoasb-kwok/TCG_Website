import type { Metadata } from "next";
import { cookies } from "next/headers";
import { DM_Sans, Playfair_Display } from "next/font/google";
import { StorefrontFrame } from "@/components/layout/storefront-frame";
import { AuthSessionProvider } from "@/providers/session-provider";
import { CartProvider } from "@/providers/cart-provider";
import { ThemeProvider } from "@/providers/theme-provider";
import { SITE_BRAND, SITE_TAGLINE } from "@/lib/constants";
import { getSiteBrand } from "@/lib/site-brand";
import { getStorefrontGames } from "@/lib/storefront-games-store";
import { StorefrontGamesProvider } from "@/providers/storefront-games-provider";
import { resolveSocialLinks } from "@/lib/social";
import { resolveWhatsAppHref } from "@/lib/whatsapp";
import {
  resolveThemeClass,
  THEME_COOKIE,
  type ThemePreference,
} from "@/lib/theme-preference";
import "./globals.css";
import "../../public/fonts/gensen-rounded/gensen.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-dm",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  style: "italic",
  weight: "400",
  variable: "--font-playfair",
});

export const metadata: Metadata = {
  title: {
    default: SITE_BRAND,
    template: `%s | ${SITE_BRAND}`,
  },
  description: `${SITE_TAGLINE} — 單卡買賣、封盒現貨、店賽報名。門市自取。`,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const pref = cookieStore.get(THEME_COOKIE)?.value;
  const resolved = resolveThemeClass(pref, "dark");
  const themePreference: ThemePreference =
    pref === "light" || pref === "dark" || pref === "system" ? pref : "dark";
  const whatsappHref = resolveWhatsAppHref();
  const [brand, games] = await Promise.all([getSiteBrand(), getStorefrontGames()]);

  return (
    <html
      lang="zh-HK"
      className={`font-gensen ${dmSans.variable} ${playfair.variable} ${resolved} h-full`}
      suppressHydrationWarning
    >
      <link
        rel="preload"
        href="/fonts/gensen-rounded/r-latin.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        href="/fonts/gensen-rounded/r-cjk-common-11.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        href="/fonts/gensen-rounded/m-cjk-common-11.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground antialiased">
        <ThemeProvider
          defaultTheme={themePreference}
          initialResolved={resolved}
          enableSystem
        >
          <AuthSessionProvider>
            <CartProvider>
              <StorefrontGamesProvider games={games}>
                <StorefrontFrame
                  whatsappHref={whatsappHref}
                  socialLinks={resolveSocialLinks({ whatsappHref })}
                  brand={brand}
                >
                  {children}
                </StorefrontFrame>
              </StorefrontGamesProvider>
            </CartProvider>
          </AuthSessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

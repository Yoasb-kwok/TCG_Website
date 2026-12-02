import { SITE_BRAND } from "@/lib/constants";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

/** Existing MenuBanner row. The menu banner itself stays on id "default". */
export const SITE_BRAND_ROW_ID = "site-brand";

export interface SiteBrand {
  name: string;
  logoUrl: string;
}

export function displayBrandName(name: string | null | undefined): string {
  const trimmed = name?.trim() ?? "";
  return trimmed.slice(0, 40) || SITE_BRAND;
}

export function sanitizeBrandLogo(url: string): string {
  const value = url.trim();
  if (!value) return "";
  if (value.startsWith("data:image/") && !value.includes(" ") && value.length < 2_200_000) {
    return value;
  }
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("..")) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return value;
  } catch {
    return "";
  }
  return "";
}

export async function getSiteBrand(): Promise<SiteBrand> {
  const fallback: SiteBrand = { name: SITE_BRAND, logoUrl: "" };
  if (!isDatabaseConfigured()) return fallback;
  try {
    const row = await getPrisma().menuBanner.findUnique({ where: { id: SITE_BRAND_ROW_ID } });
    if (!row) return fallback;
    return {
      name: displayBrandName(row.title),
      logoUrl: sanitizeBrandLogo(row.imageUrl),
    };
  } catch {
    return fallback;
  }
}

export async function saveSiteBrand(input: { name: string; logoUrl: string }): Promise<SiteBrand> {
  const name = input.name.trim().slice(0, 40);
  const logoUrl = sanitizeBrandLogo(input.logoUrl);
  const row = await getPrisma().menuBanner.upsert({
    where: { id: SITE_BRAND_ROW_ID },
    create: {
      id: SITE_BRAND_ROW_ID,
      title: name,
      imageUrl: logoUrl,
      href: "/",
      active: true,
    },
    update: { title: name, imageUrl: logoUrl, href: "/", active: true },
  });
  return {
    name: displayBrandName(row.title),
    logoUrl: sanitizeBrandLogo(row.imageUrl),
  };
}

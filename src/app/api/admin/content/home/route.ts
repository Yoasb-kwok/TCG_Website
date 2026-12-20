import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { parseHomeBannersInput } from "@/lib/home-banner-input";
import { encodeBannerLayout } from "@/lib/home-hero";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { getDefaultHomeBanners, homeBannerFromRow } from "@/lib/site-content";

export async function GET() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  const defaultBanners = getDefaultHomeBanners();

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ banners: defaultBanners, bannersUsingDefaults: true, fallback: true });
  }

  const banners = await getPrisma().homeBanner.findMany({
    orderBy: [{ sortIndex: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({
    banners: banners.length ? banners.map(homeBannerFromRow) : defaultBanners,
    bannersUsingDefaults: banners.length === 0,
    fallback: banners.length === 0,
  });
}

export async function PUT(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  let body: { banners?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "請求格式錯誤" }, { status: 400 });
  }

  const parsed = parseHomeBannersInput(body.banners);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const banners = parsed.banners;

  const prisma = getPrisma();
  await prisma.$transaction(async (tx) => {
    await tx.homeBanner.deleteMany();
    await tx.homeBanner.createMany({
      data: banners.map((banner, index) => ({
        title: banner.title,
        subtitle: banner.subtitle,
        imageUrl: banner.image,
        href: banner.href,
        gradient: encodeBannerLayout(banner),
        active: banner.active,
        sortIndex: index,
      })),
    });
  });

  revalidatePath("/");
  revalidatePath("/about");

  return NextResponse.json({ ok: true });
}

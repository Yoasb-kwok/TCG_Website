import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { getDefaultHomeBanners } from "@/lib/site-content";

interface HomeBannerInput {
  title: string;
  subtitle: string;
  image: string;
  href: string;
  gradient: string;
  active: boolean;
}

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
    banners: banners.length
      ? banners.map((item) => ({
          id: item.id,
          title: item.title,
          subtitle: item.subtitle,
          image: item.imageUrl,
          href: item.href,
          gradient: item.gradient,
          active: item.active,
          sortIndex: item.sortIndex,
        }))
      : defaultBanners,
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

  const body = (await request.json()) as { banners?: HomeBannerInput[] };

  const banners = Array.isArray(body.banners) ? body.banners : [];

  for (const banner of banners) {
    if (!banner.title?.trim() || !banner.image?.trim()) {
      return NextResponse.json({ error: "Banner 欄位不完整（標題、圖片為必填）" }, { status: 400 });
    }
  }

  const prisma = getPrisma();
  await prisma.$transaction(async (tx) => {
    await tx.homeBanner.deleteMany();

    if (banners.length) {
      await tx.homeBanner.createMany({
        data: banners.map((banner, index) => ({
          title: banner.title.trim(),
          subtitle: banner.subtitle?.trim() ?? "",
          imageUrl: banner.image.trim(),
          href: banner.href?.trim() || "/",
          gradient: banner.gradient?.trim() ?? "",
          active: Boolean(banner.active),
          sortIndex: index,
        })),
      });
    }
  });

  revalidatePath("/");
  revalidatePath("/about");

  return NextResponse.json({ ok: true });
}

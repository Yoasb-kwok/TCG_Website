import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { DEMO_PRODUCTS } from "@/lib/demo-products";
import { parseHomeBannersInput } from "@/lib/home-banner-input";
import { encodeBannerLayout } from "@/lib/home-hero";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { getDefaultHomeBanners, homeBannerFromRow, loadPopularProducts } from "@/lib/site-content";

export async function GET() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  const defaultBanners = getDefaultHomeBanners();

  if (!isDatabaseConfigured()) {
    const popular = await loadPopularProducts();
    return NextResponse.json({
      banners: defaultBanners,
      featuredProductIds: [],
      featuredProducts: [],
      featuredAuto: true,
      featuredPreview: DEMO_PRODUCTS.slice(0, 4),
      popularProducts: popular.summaries,
      fallback: true,
    });
  }

  const prisma = getPrisma();
  const [banners, featured] = await Promise.all([
    prisma.homeBanner.findMany({ orderBy: [{ sortIndex: "asc" }, { createdAt: "asc" }] }),
    prisma.homeFeaturedProduct.findMany({
      orderBy: { sortIndex: "asc" },
      include: {
        product: {
          include: {
            images: { orderBy: { sortOrder: "asc" } },
            variants: { orderBy: { price: "asc" } },
          },
        },
      },
    }),
  ]);

  const featuredAuto = featured.length === 0;
  let featuredPreview: typeof featured extends { product: infer P }[] ? P[] : never =
    featured.map((row) => row.product);

  if (featuredAuto) {
    const autoProducts = await prisma.product.findMany({
      orderBy: { createdAt: "desc" },
      take: 4,
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: { orderBy: { price: "asc" } },
      },
    });
    featuredPreview = autoProducts.length
      ? autoProducts
      : (DEMO_PRODUCTS.slice(0, 4) as typeof featuredPreview);
  }

  const popular = await loadPopularProducts();

  return NextResponse.json({
    banners: banners.length ? banners.map(homeBannerFromRow) : defaultBanners,
    featuredProductIds: featured.map((row) => row.productId),
    featuredProducts: featured.map((row) => row.product),
    featuredAuto,
    featuredPreview,
    bannersUsingDefaults: banners.length === 0,
    popularProducts: popular.summaries,
    fallback: banners.length === 0,
  });
}

export async function PUT(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  let body: { banners?: unknown; featuredProductIds?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "請求格式錯誤" }, { status: 400 });
  }

  const parsedBanners = parseHomeBannersInput(body.banners);
  if (!parsedBanners.ok) {
    return NextResponse.json({ error: parsedBanners.error }, { status: 400 });
  }
  const banners = parsedBanners.banners;

  // The banner editor saves on its own; leave featured picks alone unless they are sent.
  const updateFeatured = Array.isArray(body.featuredProductIds);
  const featuredProductIds = Array.isArray(body.featuredProductIds)
    ? body.featuredProductIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];

  if (featuredProductIds.length > 8) {
    return NextResponse.json({ error: "熱門商品最多 8 筆" }, { status: 400 });
  }

  const prisma = getPrisma();
  if (featuredProductIds.length) {
    const existingCount = await prisma.product.count({
      where: { id: { in: featuredProductIds } },
    });
    if (existingCount !== featuredProductIds.length) {
      return NextResponse.json({ error: "熱門商品含不存在的商品 ID" }, { status: 400 });
    }
  }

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

    if (!updateFeatured) return;
    await tx.homeFeaturedProduct.deleteMany();
    if (featuredProductIds.length) {
      await tx.homeFeaturedProduct.createMany({
        data: featuredProductIds.map((productId, index) => ({
          productId,
          sortIndex: index,
        })),
      });
    }
  });

  revalidatePath("/");
  revalidatePath("/about");

  return NextResponse.json({ ok: true });
}

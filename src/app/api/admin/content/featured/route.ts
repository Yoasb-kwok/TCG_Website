import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { HOME_FEATURED_LIMIT, isFeaturedEligibleType } from "@/lib/popular-products";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { productSearchOr } from "@/lib/product-search";
import { loadFeaturedExcludedTypes, loadHomeFeatured } from "@/lib/site-content";
import { productTypeLabel, type TaxonomyLabel } from "@/lib/storefront-categories";

interface FeaturedProductRow {
  id: string;
  name: string;
  type: string;
  setCode?: string | null;
  cardNumber?: string | null;
  images: { url: string }[];
  variants: { stock: number; price: number }[];
}

function summarize(product: FeaturedProductRow, typeLabels: TaxonomyLabel[]) {
  return {
    id: product.id,
    name: product.name,
    type: product.type,
    typeLabel: productTypeLabel(product.type, typeLabels),
    setCode: product.setCode ?? null,
    cardNumber: product.cardNumber ?? null,
    imageUrl: product.images[0]?.url ?? null,
    stock: product.variants.reduce((sum, variant) => sum + Math.max(0, variant.stock), 0),
    price: product.variants.length ? Math.min(...product.variants.map((variant) => variant.price)) : null,
  };
}

const productInclude = {
  images: { take: 1, orderBy: { sortOrder: "asc" as const } },
  variants: { orderBy: { price: "asc" as const } },
};

async function loadTypeLabels(): Promise<TaxonomyLabel[]> {
  try {
    return await getPrisma().taxonomyOption.findMany({
      where: { kind: "PRODUCT_TYPE" },
      select: { value: true, label: true },
    });
  } catch {
    return [];
  }
}

/**
 * Without `search`: the saved picks plus what the homepage shows now.
 * With `search`: pickable products (every type except 飲品／零食).
 */
export async function GET(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  const search = request.nextUrl.searchParams.get("search")?.trim() ?? "";

  if (!isDatabaseConfigured()) {
    if (search) return NextResponse.json({ products: [] });
    const preview = await loadHomeFeatured();
    return NextResponse.json({
      picks: [],
      preview: preview.map((row) => ({
        ...summarize(row.product as unknown as FeaturedProductRow, []),
        source: row.source,
        purchaseCount: row.purchaseCount,
      })),
      limit: HOME_FEATURED_LIMIT,
      fallback: true,
    });
  }

  const prisma = getPrisma();
  const [excluded, typeLabels] = await Promise.all([loadFeaturedExcludedTypes(), loadTypeLabels()]);

  if (search) {
    const or = productSearchOr(search);
    const products = await prisma.product.findMany({
      where: {
        type: { notIn: excluded },
        ...(or.length ? { OR: or } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: productInclude,
    });
    return NextResponse.json({ products: products.map((product) => summarize(product, typeLabels)) });
  }

  const [rows, preview] = await Promise.all([
    prisma.homeFeaturedProduct.findMany({
      orderBy: { sortIndex: "asc" },
      include: { product: { include: productInclude } },
    }),
    loadHomeFeatured(),
  ]);

  return NextResponse.json({
    picks: rows
      .filter((row) => isFeaturedEligibleType(row.product.type, excluded))
      .map((row) => summarize(row.product, typeLabels)),
    preview: preview.map((row) => ({
      ...summarize(row.product as unknown as FeaturedProductRow, typeLabels),
      source: row.source,
      purchaseCount: row.purchaseCount,
    })),
    limit: HOME_FEATURED_LIMIT,
  });
}

export async function PUT(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as { productIds?: unknown };
  if (!Array.isArray(body.productIds)) {
    return NextResponse.json({ error: "缺少熱門商品名單" }, { status: 400 });
  }
  const productIds = body.productIds
    .filter((id): id is string => typeof id === "string")
    .map((id) => id.trim())
    .filter(Boolean);

  if (new Set(productIds).size !== productIds.length) {
    return NextResponse.json({ error: "熱門商品不可重複" }, { status: 400 });
  }
  if (productIds.length > HOME_FEATURED_LIMIT) {
    return NextResponse.json({ error: `熱門商品最多 ${HOME_FEATURED_LIMIT} 件` }, { status: 400 });
  }

  const prisma = getPrisma();
  if (productIds.length) {
    const [excluded, products] = await Promise.all([
      loadFeaturedExcludedTypes(),
      prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, type: true },
      }),
    ]);
    if (products.length !== productIds.length) {
      return NextResponse.json({ error: "熱門商品含不存在的商品" }, { status: 400 });
    }
    const blocked = products.find((product) => !isFeaturedEligibleType(product.type, excluded));
    if (blocked) {
      return NextResponse.json(
        { error: `「${blocked.name}」屬於飲品／零食，不可設為熱門商品` },
        { status: 400 },
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.homeFeaturedProduct.deleteMany();
    if (productIds.length) {
      await tx.homeFeaturedProduct.createMany({
        data: productIds.map((productId, index) => ({ productId, sortIndex: index })),
      });
    }
  });

  revalidatePath("/");

  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { normalizeCardCategory } from "@/lib/card-category";
import { catalogBuybackPayload } from "@/lib/buyback-catalog";
import { requireAdmin } from "@/lib/auth-server";
import {
  createManualAccessory,
  createManualSealed,
  createManualSingle,
  describeProductWriteError,
} from "@/lib/admin-products";
import { productListOrderBy } from "@/lib/product-list-order";
import { rankProductIdsByRarity } from "@/lib/rarity-order";
import { productSearchOr } from "@/lib/product-search";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import type { ProductSort, ProductType } from "@/lib/types";

export async function GET(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const { searchParams } = request.nextUrl;
  const type = searchParams.get("type") as ProductType | null;
  const search = searchParams.get("search") ?? undefined;
  const page = Number(searchParams.get("page") ?? "1");
  const requestedSize = Number(searchParams.get("pageSize") ?? "30");
  const pageSize = Number.isFinite(requestedSize)
    ? Math.min(100, Math.max(1, Math.floor(requestedSize)))
    : 30;
  const sort = (searchParams.get("sort") as ProductSort | null) ?? "newest";
  const setCodes = searchParams.getAll("setCode").filter(Boolean);
  const rarityTiers = searchParams.getAll("rarityTier").filter(Boolean);

  const where: Record<string, unknown> = {};
  if (type) where.type = type;
  if (setCodes.length) where.setCode = { in: setCodes };
  if (rarityTiers.length) where.rarityTier = { in: rarityTiers };
  if (search) {
    const or = productSearchOr(search);
    if (or.length > 0) where.OR = or;
  }

  const orderBy = productListOrderBy(sort);

  const prisma = getPrisma();
  const productInclude = {
    variants: { orderBy: { price: "asc" as const } },
    images: { take: 1, orderBy: { sortOrder: "asc" as const } },
  };
  if (sort === "rarityTier") {
    const ranked = await prisma.product.findMany({
      where,
      select: { id: true, rarity: true, rarityTier: true, createdAt: true },
    });
    const ids = rankProductIdsByRarity(ranked).slice((page - 1) * pageSize, page * pageSize);
    const rows =
      ids.length === 0
        ? []
        : await prisma.product.findMany({
            where: { id: { in: ids } },
            include: productInclude,
          });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return NextResponse.json({
      products: ids.flatMap((id) => {
        const row = byId.get(id);
        return row ? [row] : [];
      }),
      total: ranked.length,
      page,
      totalPages: Math.ceil(ranked.length / pageSize),
    });
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);

  return NextResponse.json({
    products,
    total,
    page,
    totalPages: Math.ceil(total / pageSize),
  });
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const body = await request.json();
  const offer = catalogBuybackPayload(
    body?.buybackPrice,
    body?.targetBuybackQty,
    body?.needsBuyback,
  );
  if (!offer.ok) {
    return NextResponse.json({ error: offer.error }, { status: 400 });
  }

  try {
    if (body.kind === "single") {
      if (!body.name || !body.setCode || !body.rarityTier || !body.imageUrl) {
        return NextResponse.json({ error: "缺少必填欄位" }, { status: 400 });
      }
      const product = await createManualSingle({
        name: body.name,
        setCode: body.setCode,
        cardNumber: body.cardNumber,
        rarityTier: body.rarityTier,
        cardCategory: normalizeCardCategory(body.cardCategory),
        pokemonType: body.pokemonType,
        price: Number.isFinite(Number(body.price)) ? Number(body.price) : 0,
        stock: Number.isFinite(Number(body.stock)) ? Number(body.stock) : 0,
        description: body.description,
        imageUrl: body.imageUrl,
        isFoil: body.isFoil,
        barcode: body.barcode,
        buybackPrice: offer.buybackPrice,
        targetBuybackQty: offer.targetBuybackQty,
        needsBuyback: offer.needsBuyback,
      });
      return NextResponse.json({ product });
    }

    if (body.kind === "sealed") {
      if (!body.name || !body.imageUrl) {
        return NextResponse.json({ error: "缺少商品名稱或圖片" }, { status: 400 });
      }
      const product = await createManualSealed({
        name: body.name,
        type: body.type ?? "BOOSTER_PACK",
        setCode: body.setCode,
        price: Number.isFinite(Number(body.price)) ? Number(body.price) : 0,
        stock: Number.isFinite(Number(body.stock)) ? Number(body.stock) : 0,
        description: body.description,
        imageUrl: body.imageUrl,
        barcode: body.barcode,
        buybackPrice: offer.buybackPrice,
        targetBuybackQty: offer.targetBuybackQty,
        needsBuyback: offer.needsBuyback,
      });
      return NextResponse.json({ product });
    }

    if (body.kind === "accessory") {
      const product = await createManualAccessory({
        name: body.name,
        description: body.description,
        price: Number.isFinite(Number(body.price)) ? Number(body.price) : 0,
        stock: Number.isFinite(Number(body.stock)) ? Number(body.stock) : 0,
        imageUrl: body.imageUrl,
        barcode: body.barcode,
        buybackPrice: offer.buybackPrice,
        targetBuybackQty: offer.targetBuybackQty,
        needsBuyback: offer.needsBuyback,
        type: body.type,
        setCode: body.setCode,
      });
      return NextResponse.json({ product });
    }

    return NextResponse.json(
      { error: "請使用 kind: single | sealed | accessory" },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json({ error: describeProductWriteError(err, "建立失敗") }, { status: 400 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { normalizeCardCategory } from "@/lib/card-category";
import { catalogBuybackPatch } from "@/lib/buyback-catalog";
import { requireAdmin } from "@/lib/auth-server";
import {
  describeProductWriteError,
  setVariantBarcode,
  updateManualAccessory,
  updateManualSealed,
  updateManualSingle,
} from "@/lib/admin-products";
import { accessoryTypeSetFromBody } from "@/lib/catalog-fields";
import {
  isAccessoryProductType,
  isCardPackProductType,
  isSingleProductType,
} from "@/lib/product-type-display";
import { persistNeedsBuyback, readNeedsBuyback } from "@/lib/needs-buyback";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const { id } = await params;
  const product = await getPrisma().product.findUnique({
    where: { id },
    include: {
      variants: { orderBy: { price: "asc" } },
      images: { orderBy: { sortOrder: "asc" } },
    },
  });

  if (!product) {
    return NextResponse.json({ error: "找不到商品" }, { status: 404 });
  }

  return NextResponse.json({ product });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const { id } = await params;
  const body = (await request.json()) as {
    variantId?: string;
    price?: number;
    stock?: number;
    name?: string;
    setCode?: string | null;
    cardNumber?: string;
    rarityTier?: string;
    cardCategory?: string | null;
    pokemonType?: string;
    description?: string;
    isFoil?: boolean;
    imageUrl?: string;
    type?: string;
    barcode?: string | null;
    buybackPrice?: number | null;
    targetBuybackQty?: number | null;
    needsBuyback?: boolean | null | "";
  };

  const offer = catalogBuybackPatch(body);
  if (!offer.ok) {
    return NextResponse.json({ error: offer.error }, { status: 400 });
  }

  const prisma = getPrisma();
  const existing = await prisma.product.findUnique({
    where: { id },
    include: { variants: { take: 1 }, images: { take: 1 } },
  });

  if (!existing) {
    return NextResponse.json({ error: "找不到商品" }, { status: 404 });
  }

  const variantId = body.variantId ?? existing.variants[0]?.id;
  if (!variantId) {
    return NextResponse.json({ error: "商品缺少規格資料" }, { status: 400 });
  }

  const needsBuyback = readNeedsBuyback(body.needsBuyback);
  if (needsBuyback === "invalid") {
    return NextResponse.json({ error: "是否需回收必須是布林值" }, { status: 400 });
  }

  try {
    if (isSingleProductType(existing.type)) {
      if (!body.name?.trim() || !body.setCode || !body.rarityTier) {
        return NextResponse.json(
          { error: "請填寫卡牌名稱、系列與稀有度" },
          { status: 400 },
        );
      }
      if (body.price == null || body.stock == null) {
        return NextResponse.json({ error: "請填寫售價與庫存" }, { status: 400 });
      }
      const product = await updateManualSingle(id, variantId, {
        name: body.name.trim(),
        setCode: body.setCode,
        cardNumber: body.cardNumber,
        rarityTier: body.rarityTier,
        ...("cardCategory" in body
          ? { cardCategory: normalizeCardCategory(body.cardCategory) }
          : {}),
        pokemonType: body.pokemonType,
        price: body.price,
        stock: body.stock,
        description: body.description,
        imageUrl: body.imageUrl,
        isFoil: body.isFoil,
        barcode: body.barcode,
        ...offer.data,
      });
      const needsBuybackPersisted =
        needsBuyback === "omit" ? undefined : await persistNeedsBuyback(variantId, needsBuyback);
      return NextResponse.json({ product, needsBuybackPersisted });
    }

    if (isCardPackProductType(existing.type)) {
      if (!body.name?.trim() || body.price == null || body.stock == null) {
        return NextResponse.json(
          { error: "請填寫商品名稱、售價與庫存" },
          { status: 400 },
        );
      }
      const product = await updateManualSealed(id, variantId, {
        name: body.name.trim(),
        type: body.type ?? existing.type,
        setCode: body.setCode,
        price: body.price,
        stock: body.stock,
        description: body.description,
        imageUrl: body.imageUrl,
        barcode: body.barcode,
        ...offer.data,
      });
      const needsBuybackPersisted =
        needsBuyback === "omit" ? undefined : await persistNeedsBuyback(variantId, needsBuyback);
      return NextResponse.json({ product, needsBuybackPersisted });
    }

    if (isAccessoryProductType(existing.type)) {
      if (!body.name?.trim() || body.price == null || body.stock == null) {
        return NextResponse.json(
          { error: "請填寫商品名稱、售價與庫存" },
          { status: 400 },
        );
      }
      const product = await updateManualAccessory(id, variantId, {
        name: body.name.trim(),
        description: body.description,
        price: body.price,
        stock: body.stock,
        imageUrl: body.imageUrl,
        barcode: body.barcode,
        ...offer.data,
        ...accessoryTypeSetFromBody(body),
      });
      const needsBuybackPersisted =
        needsBuyback === "omit" ? undefined : await persistNeedsBuyback(variantId, needsBuyback);
      return NextResponse.json({ product, needsBuybackPersisted });
    }

    if (body.name) {
      await prisma.product.update({ where: { id }, data: { name: body.name } });
    }
    if (
      body.variantId &&
      (body.price != null || body.stock != null || Object.keys(offer.data).length > 0)
    ) {
      await prisma.productVariant.update({
        where: { id: variantId },
        data: {
          ...(body.price != null ? { price: body.price } : {}),
          ...(body.stock != null ? { stock: body.stock } : {}),
          ...offer.data,
        },
      });
    }
    if (body.barcode !== undefined) {
      await setVariantBarcode(variantId, body.barcode);
    }

    const product = await prisma.product.findUnique({
      where: { id },
      include: { variants: true, images: true },
    });
    const needsBuybackPersisted =
      needsBuyback === "omit" ? undefined : await persistNeedsBuyback(variantId, needsBuyback);
    return NextResponse.json({ product, needsBuybackPersisted });
  } catch (err) {
    return NextResponse.json({ error: describeProductWriteError(err, "更新失敗") }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const { id } = await params;
  await getPrisma().product.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

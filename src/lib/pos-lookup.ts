import { DEMO_PRODUCTS } from "@/lib/demo-products";
import { isMissingInventoryTable } from "@/lib/inventory/store";
import {
  choosePosScan,
  matchPosBarcodeOrSku,
  matchPosScan,
  posScanOr,
  type PosScanMatch,
} from "@/lib/pos-scan";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { enrichProduct } from "@/lib/products";
import type { ProductWithVariants } from "@/lib/types";

export type PosLookupMatch = PosScanMatch<ProductWithVariants>;

function demoMatch(raw: string): PosLookupMatch | null {
  return matchPosScan(DEMO_PRODUCTS.map(enrichProduct), raw);
}

function mapPosProduct(product: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  type: string;
  cardSet: string | null;
  cardNumber: string | null;
  rarity: string | null;
  setCode: string | null;
  rarityTier: string | null;
  cardCategory: string | null;
  pokemonType: string | null;
  language: string;
  externalCardId: string | null;
  variants: {
    id: string;
    condition: string;
    isFoil: boolean;
    price: number;
    stock: number;
    buybackPrice: number | null;
    targetBuybackQty: number | null;
    needsBuyback: boolean;
    sku: string;
    barcode: string | null;
  }[];
  images: { id: string; url: string; alt: string | null }[];
}): ProductWithVariants {
  return enrichProduct({
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      type: product.type,
      cardSet: product.cardSet,
      cardNumber: product.cardNumber,
      rarity: product.rarity,
      setCode: product.setCode,
      rarityTier: product.rarityTier,
      cardCategory: product.cardCategory,
      pokemonType: product.pokemonType,
      language: product.language,
      externalCardId: product.externalCardId,
      variants: product.variants.map((variant) => ({
        id: variant.id,
        condition: variant.condition,
        isFoil: variant.isFoil,
        price: variant.price,
        stock: variant.stock,
        buybackPrice: variant.buybackPrice,
        targetBuybackQty: variant.targetBuybackQty,
        needsBuyback: variant.needsBuyback,
        sku: variant.sku,
        barcode: variant.barcode,
      })),
      images: product.images.map((image) => ({
        id: image.id,
        url: image.url,
        alt: image.alt,
      })),
    });
}

async function lookupLotCode(query: string): Promise<PosLookupMatch | null> {
  try {
    const lot = await getPrisma().inventoryLot.findFirst({
      where: { lotCode: { equals: query, mode: "insensitive" } },
      include: {
        variant: {
          include: {
            product: {
              include: {
                variants: { orderBy: { price: "asc" } },
                images: { orderBy: { sortOrder: "asc" } },
              },
            },
          },
        },
      },
    });
    if (!lot) return null;
    return {
      product: mapPosProduct(lot.variant.product),
      variantId: lot.variantId,
      matchedBy: "lotCode",
    };
  } catch (error) {
    if (isMissingInventoryTable(error)) return null;
    throw error;
  }
}

export async function lookupPosScan(raw: string): Promise<PosLookupMatch | null> {
  const query = raw.trim();
  if (!query) return null;
  if (!isDatabaseConfigured()) return demoMatch(query);

  const prisma = getPrisma();
  const products = await prisma.product.findMany({
    where: { OR: posScanOr(query) },
    include: {
      variants: { orderBy: { price: "asc" } },
      images: { orderBy: { sortOrder: "asc" } },
    },
  });
  const mapped = products.map((product) => mapPosProduct(product));
  const barcodeOrSku = matchPosBarcodeOrSku(mapped, query);
  const lot = barcodeOrSku ? null : await lookupLotCode(query);
  const card = barcodeOrSku || lot ? null : matchPosScan(mapped, query);
  return choosePosScan({ barcodeOrSku, lot, card });
}

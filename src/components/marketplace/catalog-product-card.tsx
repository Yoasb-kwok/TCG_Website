"use client";

import Image from "next/image";
import Link from "next/link";
import { SafeProductImage } from "@/components/catalog/safe-product-image";
import { FoundationButton } from "@/components/foundations/button";
import { homeCardShadow } from "@/components/home/home-layout";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";
import { cardCategoryDisplayLabel, catalogTypeLine } from "@/lib/card-category";
import { formatPrice } from "@/lib/format";
import { cartDraftFromProduct, purchasableVariant } from "@/lib/phase2/storefront-copy";
import { getProductTypeDisplayLabel } from "@/lib/product-type-display";
import { singleCardDisplayName, storedSingleTypeLabel } from "@/lib/single-display-name";
import type { ProductVariant, ProductWithVariants } from "@/lib/types";
import { useCart } from "@/providers/cart-provider";

function typeLine(
  product: ProductWithVariants,
  labelFor: (kind: "PRODUCT_TYPE" | "CARD_CATEGORY", value: string) => string,
): string {
  const label = getProductTypeDisplayLabel(product.type, labelFor);
  const category = product.cardCategory?.trim()
    ? cardCategoryDisplayLabel(product.cardCategory, labelFor("CARD_CATEGORY", product.cardCategory))
    : null;
  return catalogTypeLine(label, product.cardSet, category);
}

function CatalogAddButton({
  product,
  sellable,
  className,
}: {
  product: ProductWithVariants;
  sellable: ProductVariant | null;
  className?: string;
}) {
  const { addItem } = useCart();

  return (
    <FoundationButton
      type="button"
      variant={sellable ? "primary" : "disabled"}
      disabled={!sellable}
      onClick={() => {
        if (!sellable) return;
        addItem(cartDraftFromProduct(product, sellable));
      }}
      className={className}
    >
      {sellable ? "加入" : "缺貨"}
    </FoundationButton>
  );
}

export function CatalogProductCard({
  product,
  compact = false,
}: {
  product: ProductWithVariants;
  /** Singles grid: shorter tiles, card-shaped art, no lavender panel around the card. */
  compact?: boolean;
}) {
  const { labelFor } = usePublicTaxonomy();
  const priced = product.variants.filter((variant) => variant.price > 0);
  const pool = priced.length > 0 ? priced : product.variants;
  const cheapest = pool.length
    ? pool.reduce((min, variant) => (variant.price < min.price ? variant : min))
    : null;
  const sellable = purchasableVariant(product.variants);
  const imageUrl = product.images[0]?.url;
  const href = `/products/${product.slug}`;
  const rarity = product.rarity?.trim() ?? "";
  const details = [product.cardNumber, product.pokemonType].filter(Boolean);
  const displayName = singleCardDisplayName(product, storedSingleTypeLabel(product, labelFor));
  const priceLabel = cheapest && cheapest.price > 0 ? formatPrice(cheapest.price) : "未定價";

  if (compact) {
    return (
      <article className={`group mx-auto flex w-full max-w-[168px] flex-col overflow-hidden rounded-[12px] border border-[rgba(111,89,199,0.66)] bg-[rgba(255,255,255,0.96)] ${homeCardShadow} transition duration-300 hover:-translate-y-1 hover:border-white/60 hover:shadow-[0_0_20px_rgba(255,194,64,0.26),0_0_34px_rgba(89,184,255,0.42),0_24px_40px_rgba(0,0,0,0.34)]`}>
        <div className="relative aspect-[63/88] w-full overflow-hidden bg-[rgba(230,223,255,0.88)]">
          <Link href={href} className="absolute inset-0 z-[1] block">
            <SafeProductImage
              src={imageUrl}
              alt={product.images[0]?.alt || displayName}
              fill
              sizes="(max-width: 640px) 42vw, 168px"
              className="object-contain"
            />
          </Link>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[-20%] left-[-70%] h-[140%] w-10 rotate-[18deg] opacity-0 mix-blend-color-dodge transition-all duration-500 group-hover:left-[80%] group-hover:opacity-80"
            style={{
              backgroundImage:
                "linear-gradient(90deg, rgba(255, 89, 97, 0) 0%, rgba(255, 89, 97, 0.9) 18%, rgba(255, 235, 64, 0.95) 36%, rgba(89, 255, 199, 0.95) 54%, rgba(89, 168, 255, 0.95) 72%, rgba(209, 97, 255, 0.9) 88%, rgba(255, 89, 97, 0) 100%)",
            }}
          />
          <Image
            src="/brand/home/effect-sparkles.svg"
            alt=""
            fill
            unoptimized
            className="pointer-events-none object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          />
        </div>
        <div className="flex flex-col gap-[2px] px-2 py-[6px]">
          {rarity ? (
            <p className="truncate text-[12px] leading-[16px] text-trtcg-muted">{rarity}</p>
          ) : null}
          <h3 className="line-clamp-2 min-h-[32px] text-[13px] font-medium leading-[16px] text-trtcg-ink">
            <Link href={href}>{displayName}</Link>
          </h3>
          <p className="truncate text-[12px] leading-[16px] text-trtcg-muted">{typeLine(product, labelFor)}</p>
          <p className="flex min-h-[16px] min-w-0 gap-1.5 text-[12px] leading-[16px] text-trtcg-muted">
            {details.map((detail) => (
              <span key={detail} className="truncate">
                {detail}
              </span>
            ))}
          </p>
          <div className="mt-1 flex items-center justify-between gap-1">
            <p className="min-w-0 truncate text-[14px] font-medium leading-[16px] text-trtcg-ink">{priceLabel}</p>
            <CatalogAddButton
              product={product}
              sellable={sellable}
              className="h-[32px] w-auto shrink-0 rounded-[8px] px-2 py-0 text-[12px] leading-none"
            />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className={`group flex flex-col overflow-hidden rounded-[12px] border border-[rgba(111,89,199,0.66)] bg-[rgba(255,255,255,0.96)] ${homeCardShadow} transition duration-300 hover:-translate-y-1 hover:border-white/60 hover:shadow-[0_0_20px_rgba(255,194,64,0.26),0_0_34px_rgba(89,184,255,0.42),0_24px_40px_rgba(0,0,0,0.34)]`}>
      <div className="relative flex h-[300px] items-center justify-center overflow-hidden rounded-[10px] border border-[rgba(111,89,199,0.28)] bg-[rgba(230,223,255,0.88)]">
        <Link href={href} className="relative z-[1] block h-[252px] w-[222px]">
          <SafeProductImage
            src={imageUrl}
            alt={product.images[0]?.alt || displayName}
            width={222}
            height={252}
            className="h-[252px] w-[222px] object-contain"
          />
        </Link>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[-40px] left-[-140px] h-[430px] w-[96px] rotate-[18deg] opacity-0 mix-blend-color-dodge transition-all duration-500 group-hover:left-[150px] group-hover:opacity-80"
          style={{
            backgroundImage:
              "linear-gradient(90deg, rgba(255, 89, 97, 0) 0%, rgba(255, 89, 97, 0.9) 18%, rgba(255, 235, 64, 0.95) 36%, rgba(89, 255, 199, 0.95) 54%, rgba(89, 168, 255, 0.95) 72%, rgba(209, 97, 255, 0.9) 88%, rgba(255, 89, 97, 0) 100%)",
          }}
        />
        <Image
          src="/brand/home/effect-sparkles.svg"
          alt=""
          width={302}
          height={300}
          unoptimized
          className="pointer-events-none absolute top-[-1px] left-[-1px] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />
      </div>
      <div className="flex min-h-[280px] flex-col justify-between gap-3 p-5">
        <div className="flex flex-col gap-3">
          {rarity ? (
            <p className="text-[13px] leading-[1.6] text-trtcg-muted">{rarity}</p>
          ) : null}
          <h3 className="line-clamp-2 min-h-[49px] text-[17px] font-medium leading-[1.45] text-trtcg-ink">
            <Link href={href}>{displayName}</Link>
          </h3>
          <p className="text-[13px] leading-[1.6] text-trtcg-muted">{typeLine(product, labelFor)}</p>
          <p className="flex min-h-[21px] gap-3 text-[13px] leading-[1.6] text-trtcg-muted">
            {details.map((detail) => (
              <span key={detail}>{detail}</span>
            ))}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[24px] font-medium leading-[1.2] text-trtcg-ink">{priceLabel}</p>
          <CatalogAddButton product={product} sellable={sellable} className="w-[72px] px-0" />
        </div>
      </div>
    </article>
  );
}

export function CatalogProductRow({ product }: { product: ProductWithVariants }) {
  const { labelFor } = usePublicTaxonomy();
  const priced = product.variants.filter((variant) => variant.price > 0);
  const pool = priced.length > 0 ? priced : product.variants;
  const cheapest = pool.length
    ? pool.reduce((min, variant) => (variant.price < min.price ? variant : min))
    : null;
  const sellable = purchasableVariant(product.variants);
  const imageUrl = product.images[0]?.url;
  const href = `/products/${product.slug}`;
  const displayName = singleCardDisplayName(product, storedSingleTypeLabel(product, labelFor));
  const meta = [typeLine(product, labelFor), product.cardNumber, product.rarity].filter(Boolean).join(" · ");

  return (
    <article className="flex items-center gap-3 rounded-[12px] border border-[rgba(111,89,199,0.4)] bg-[rgba(255,255,255,0.96)] px-3 py-2">
      <Link href={href} className="relative h-16 w-12 shrink-0">
        <SafeProductImage
          src={imageUrl}
          alt={product.images[0]?.alt || displayName}
          fill
          sizes="48px"
          className="object-contain"
        />
      </Link>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-[15px] font-medium leading-[1.45] text-trtcg-ink">
          <Link href={href}>{displayName}</Link>
        </h3>
        <p className="truncate text-[13px] leading-[1.6] text-trtcg-muted">{meta}</p>
      </div>
      <p className="shrink-0 text-[16px] font-medium text-trtcg-ink">
        {cheapest && cheapest.price > 0 ? formatPrice(cheapest.price) : "未定價"}
      </p>
      <CatalogAddButton product={product} sellable={sellable} className="w-[72px] shrink-0 px-0" />
    </article>
  );
}

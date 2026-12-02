import { calculateShipping, type ShippingMethod, storefrontCheckoutManagedPayments } from "../checkout";
import { hkdToCents, centsToHkd } from "./money";
import { depositAndBalance, preorderDepositRate } from "./preorder";
import { summarizeSpend, type SpendLine } from "./points";

export type CheckoutPaymentMethod = "STRIPE" | "TRANSFER";

export function resolvePaymentMethod(
  value: unknown,
): { ok: true; method: CheckoutPaymentMethod } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") return { ok: true, method: "STRIPE" };
  const normalized = String(value).trim().toUpperCase();
  if (normalized === "STRIPE") return { ok: true, method: "STRIPE" };
  if (normalized === "TRANSFER" || normalized === "FPS" || normalized === "BANK") {
    return { ok: true, method: "TRANSFER" };
  }
  return { ok: false, error: "請選擇付款方式" };
}

export function resolveProxyFee(
  value: unknown,
): { ok: true; proxyFee: number } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") return { ok: true, proxyFee: 0 };
  const amount = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: "代購手續費不正確" };
  return { ok: true, proxyFee: centsToHkd(hkdToCents(amount)) };
}

export type QuoteLine = {
  variantId: string;
  name: string;
  condition: string;
  isFoil: boolean;
  imageUrl?: string;
  unitPrice: number;
  quantity: number;
  stock: number;
  designatedSale: boolean;
  isPreorder: boolean;
};

export type CheckoutQuote = {
  kind: "STANDARD" | "PREORDER";
  paymentMethod: CheckoutPaymentMethod;
  lines: QuoteLine[];
  merchandiseHkd: number;
  shippingFeeHkd: number;
  proxyFeeHkd: number;
  designatedSaleHkd: number;
  eligibleHkd: number;
  depositRate: number;
  depositHkd: number;
  balanceHkd: number;
  chargeNowHkd: number;
  chargeNowCents: number;
  /** Set only after quoteRedemption. Absent means no points were applied. */
  pointsRedeemed?: number;
  pointsRedeemedHkd?: number;
  /** Transfer standard orders reserve stock at creation. Stripe reserves on payment. */
  reserveStock: boolean;
  /** Present only for a Stripe charge. Transfer never creates a Checkout Session. */
  stripeManagedPayments: { enabled: false } | null;
};

export function quoteCheckout(input: {
  lines: QuoteLine[];
  shippingMethod: ShippingMethod;
  paymentMethod: CheckoutPaymentMethod;
  proxyFee: number;
  depositRate?: number;
}): { ok: true; quote: CheckoutQuote } | { ok: false; error: string } {
  if (input.lines.length === 0) return { ok: false, error: "購物車是空的" };

  for (const line of input.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      return { ok: false, error: "商品數量不正確" };
    }
    if (!(line.unitPrice > 0)) return { ok: false, error: `${line.name} 未定價` };
  }

  const preorderLines = input.lines.filter((line) => line.isPreorder);
  if (preorderLines.length > 0 && preorderLines.length !== input.lines.length) {
    return { ok: false, error: "預購商品請分開結帳" };
  }
  const kind = preorderLines.length > 0 ? "PREORDER" : "STANDARD";
  if (kind === "PREORDER") {
    const variantIds = new Set(input.lines.map((line) => line.variantId));
    if (variantIds.size !== 1) return { ok: false, error: "每一張預購訂單只可以包含同一規格" };
  }

  if (kind === "STANDARD") {
    for (const line of input.lines) {
      if (line.stock < line.quantity) {
        return { ok: false, error: `${line.name} 庫存不足（剩餘 ${line.stock}）` };
      }
    }
  }

  const spendLines: SpendLine[] = input.lines.map((line) => ({
    unitPrice: line.unitPrice,
    quantity: line.quantity,
    designatedSale: line.designatedSale,
  }));
  const spend = summarizeSpend({
    lines: spendLines,
    shippingFee: 0,
    proxyFee: input.proxyFee,
  });
  const shippingFee = calculateShipping(spend.merchandiseHkd, input.shippingMethod);
  const shippingCents = hkdToCents(shippingFee);
  const proxyCents = hkdToCents(input.proxyFee);
  const merchandiseCents = hkdToCents(spend.merchandiseHkd);

  let depositHkd = 0;
  let balanceHkd = 0;
  let depositRate = 0;
  let chargeNowCents = merchandiseCents + shippingCents + proxyCents;
  if (kind === "PREORDER") {
    depositRate = input.depositRate ?? preorderDepositRate();
    const split = depositAndBalance({
      merchandiseCents,
      shippingCents,
      proxyCents,
      rate: depositRate,
    });
    depositHkd = split.depositHkd;
    balanceHkd = split.balanceHkd;
    chargeNowCents = split.depositCents;
  }

  return {
    ok: true,
    quote: {
      kind,
      paymentMethod: input.paymentMethod,
      lines: input.lines,
      merchandiseHkd: spend.merchandiseHkd,
      shippingFeeHkd: centsToHkd(shippingCents),
      proxyFeeHkd: spend.proxyFeeHkd,
      designatedSaleHkd: spend.designatedSaleHkd,
      eligibleHkd: spend.eligibleHkd,
      depositRate,
      depositHkd,
      balanceHkd,
      chargeNowHkd: centsToHkd(chargeNowCents),
      chargeNowCents,
      reserveStock: kind === "STANDARD" && input.paymentMethod === "TRANSFER",
      stripeManagedPayments:
        input.paymentMethod === "STRIPE" ? storefrontCheckoutManagedPayments() : null,
    },
  };
}

/** Lowers the amount due by HK$1 per point. Does not change eligible merchandise. */
export function applyRedemptionToQuote(
  quote: CheckoutQuote,
  redeemed: { points: number; hkd: number },
): CheckoutQuote {
  if (!(redeemed.hkd > 0) || !(redeemed.points > 0)) {
    return { ...quote, pointsRedeemed: 0, pointsRedeemedHkd: 0 };
  }
  const cents = Math.min(quote.chargeNowCents, hkdToCents(redeemed.hkd));
  const chargeNowCents = quote.chargeNowCents - cents;
  return {
    ...quote,
    chargeNowCents,
    chargeNowHkd: centsToHkd(chargeNowCents),
    pointsRedeemed: redeemed.points,
    pointsRedeemedHkd: centsToHkd(cents),
  };
}

export function stripeLineItems(quote: CheckoutQuote): {
  quantity: number;
  price_data: {
    currency: "hkd";
    product_data: { name: string; images?: string[] };
    unit_amount: number;
  };
}[] {
  if ((quote.pointsRedeemedHkd ?? 0) > 0 && quote.kind === "STANDARD") {
    return [
      {
        quantity: 1,
        price_data: {
          currency: "hkd",
          product_data: {
            name: `本次應付（已用 ${quote.pointsRedeemed} 分抵 HK$${quote.pointsRedeemedHkd}）`,
          },
          unit_amount: quote.chargeNowCents,
        },
      },
    ];
  }

  if (quote.kind === "PREORDER") {
    const percent = Math.round(quote.depositRate * 100);
    return [
      {
        quantity: 1,
        price_data: {
          currency: "hkd",
          product_data: { name: `預購訂金（暫時 ${percent}%）` },
          unit_amount: quote.chargeNowCents,
        },
      },
    ];
  }

  const items = quote.lines.map((line) => {
    const foil = line.isFoil ? " · 閃卡" : "";
    return {
      quantity: line.quantity,
      price_data: {
        currency: "hkd" as const,
        product_data: {
          name: `${line.name} (${line.condition}${foil})`,
          images: line.imageUrl ? [line.imageUrl] : undefined,
        },
        unit_amount: hkdToCents(line.unitPrice),
      },
    };
  });
  if (quote.shippingFeeHkd > 0) {
    items.push({
      quantity: 1,
      price_data: {
        currency: "hkd",
        product_data: { name: "本地運費（順豐）", images: undefined },
        unit_amount: hkdToCents(quote.shippingFeeHkd),
      },
    });
  }
  if (quote.proxyFeeHkd > 0) {
    items.push({
      quantity: 1,
      price_data: {
        currency: "hkd",
        product_data: { name: "代購手續費", images: undefined },
        unit_amount: hkdToCents(quote.proxyFeeHkd),
      },
    });
  }
  return items;
}

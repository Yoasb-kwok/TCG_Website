import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { resolveShippingMethod, storefrontCheckoutSessionParams, toAbsoluteImageUrl } from "@/lib/checkout";
import {
  applyRedemptionToQuote,
  quoteCheckout,
  resolvePaymentMethod,
  resolveProxyFee,
  stripeLineItems,
  type QuoteLine,
} from "@/lib/phase2/checkout-quote";
import { customerRedemptionGate } from "@/lib/phase2/points";
import { preorderDepositRate } from "@/lib/phase2/preorder";
import { createStorefrontOrder, previewRedemption } from "@/lib/phase2/store";
import {
  TRANSFER_PROOF_MAX_BYTES,
  TRANSFER_PROOF_TYPES,
  transferPaymentExpiresAt,
  transferPayeeFromProcess,
} from "@/lib/phase2/transfer";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

interface CheckoutItem {
  variantId: string;
  quantity: number;
}

export async function GET() {
  return NextResponse.json({
    ready: isStripeConfigured(),
    paymentMethods: ["STRIPE", "TRANSFER"],
    message: isStripeConfigured()
      ? undefined
      : "請在 .env 設定有效的 STRIPE_SECRET_KEY（Stripe Dashboard → Developers → API keys）",
  });
}

async function loadLines(items: CheckoutItem[], appUrl: string): Promise<QuoteLine[]> {
  if (!isDatabaseConfigured()) {
    const { DEMO_PRODUCTS } = await import("@/lib/demo-products");
    const lines: QuoteLine[] = [];
    for (const item of items) {
      let found = false;
      for (const product of DEMO_PRODUCTS) {
        const variant = product.variants.find((entry) => entry.id === item.variantId);
        if (!variant) continue;
        found = true;
        lines.push({
          variantId: variant.id,
          name: product.name,
          condition: variant.condition,
          isFoil: variant.isFoil,
          imageUrl: toAbsoluteImageUrl(product.images[0]?.url, appUrl),
          unitPrice: variant.price,
          quantity: item.quantity,
          stock: variant.stock,
          designatedSale: false,
          isPreorder: false,
        });
        break;
      }
      if (!found) throw new Error(`找不到商品 ${item.variantId}`);
    }
    return lines;
  }

  const variants = await getPrisma().productVariant.findMany({
    where: { id: { in: items.map((item) => item.variantId) } },
    include: { product: { include: { images: { orderBy: { sortOrder: "asc" }, take: 1 } } } },
  });
  if (variants.length !== items.length) {
    const found = new Set(variants.map((variant) => variant.id));
    const missing = items.filter((item) => !found.has(item.variantId));
    throw new Error(`找不到商品，請重新加入購物車（${missing[0]?.variantId}）`);
  }
  return items.map((item) => {
    const variant = variants.find((entry) => entry.id === item.variantId)!;
    return {
      variantId: variant.id,
      name: variant.product.name,
      condition: variant.condition,
      isFoil: variant.isFoil,
      imageUrl: toAbsoluteImageUrl(variant.product.images[0]?.url, appUrl),
      unitPrice: variant.price,
      quantity: item.quantity,
      stock: variant.stock,
      designatedSale: variant.designatedSale,
      isPreorder: variant.isPreorder,
    };
  });
}

export async function POST(request: NextRequest) {
  let body: {
    items?: CheckoutItem[];
    email?: string;
    pickup?: boolean;
    shippingMethod?: string;
    paymentMethod?: unknown;
    proxyFee?: unknown;
    pointsToRedeem?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }

  const gate = customerRedemptionGate(body.pointsToRedeem);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const email = body.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "請輸入有效電郵" }, { status: 400 });
  }
  if (!body.items?.length) {
    return NextResponse.json({ error: "購物車是空的" }, { status: 400 });
  }

  const shipping = resolveShippingMethod({
    shippingMethod: body.shippingMethod,
    pickup: body.pickup,
  });
  if (!shipping.ok) return NextResponse.json({ error: shipping.error }, { status: 400 });

  const payment = resolvePaymentMethod(body.paymentMethod);
  if (!payment.ok) return NextResponse.json({ error: payment.error }, { status: 400 });

  const proxy = resolveProxyFee(body.proxyFee);
  if (!proxy.ok) return NextResponse.json({ error: proxy.error }, { status: 400 });

  if (payment.method === "STRIPE" && !isStripeConfigured()) {
    return NextResponse.json(
      { error: "Stripe 尚未設定。請在 .env 加入有效的 STRIPE_SECRET_KEY，並重啟 dev server。" },
      { status: 503 },
    );
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const session = await auth();

  try {
    const lines = await loadLines(body.items, appUrl);
    const quoted = quoteCheckout({
      lines,
      shippingMethod: shipping.method,
      paymentMethod: payment.method,
      proxyFee: proxy.proxyFee,
      depositRate: preorderDepositRate(process.env.PREORDER_DEPOSIT_RATE),
    });
    if (!quoted.ok) return NextResponse.json({ error: quoted.error }, { status: 400 });
    let quote = quoted.quote;

    if ((payment.method === "TRANSFER" || quote.kind === "PREORDER") && !session?.user?.id) {
      return NextResponse.json(
        { error: payment.method === "TRANSFER" ? "轉帳付款請先登入" : "預購請先登入" },
        { status: 401 },
      );
    }
    if ((payment.method === "TRANSFER" || quote.kind === "PREORDER") && !isDatabaseConfigured()) {
      return NextResponse.json({ error: "此付款方式需要資料庫" }, { status: 503 });
    }

    const now = new Date();
    const chargeBeforeHkd = quote.chargeNowHkd;
    let redeem: { points: number; chargeBeforeHkd: number } | null = null;
    if (gate.points > 0) {
      if (!session?.user?.id) {
        return NextResponse.json({ error: "請先登入才可以抵扣積分" }, { status: 401 });
      }
      if (!isDatabaseConfigured()) {
        return NextResponse.json({ error: "積分抵扣需要資料庫" }, { status: 503 });
      }
      const preview = await previewRedemption(getPrisma(), {
        userId: session.user.id,
        points: gate.points,
        chargeHkd: chargeBeforeHkd,
        now,
      });
      if (!preview.ok) return NextResponse.json({ error: preview.error }, { status: 400 });
      quote = applyRedemptionToQuote(quote, { points: preview.points, hkd: preview.hkd });
      redeem = { points: gate.points, chargeBeforeHkd };
    }

    if (payment.method === "STRIPE" && redeem) {
      const created = await createStorefrontOrder(getPrisma(), {
        userId: session?.user?.id ?? null,
        email,
        shippingMethod: shipping.method,
        quote,
        stripeSessionId: null,
        now,
        redeem,
      });
      const stripe = getStripe();
      const checkoutSession = await stripe.checkout.sessions.create(
        storefrontCheckoutSessionParams({
          email,
          lineItems: stripeLineItems(quote),
          appUrl,
          metadata: {
            pickup: shipping.method === "PICKUP" ? "1" : "0",
            shippingMethod: shipping.method,
            paymentMethod: "STRIPE",
            kind: quote.kind,
            orderId: created.orderId,
            variantIds: body.items.map((item) => item.variantId).join(","),
            quantities: body.items.map((item) => item.quantity).join(","),
          },
        }),
      );
      await getPrisma().order.update({
        where: { id: created.orderId },
        data: { stripeSessionId: checkoutSession.id },
      });
      await getPrisma().orderPayment.update({
        where: { id: created.paymentId },
        data: { stripeSessionId: checkoutSession.id },
      });
      if (!checkoutSession.url) throw new Error("無法建立 Stripe 結帳連結");
      return NextResponse.json({
        url: checkoutSession.url,
        paymentMethod: "STRIPE",
        kind: quote.kind,
        orderId: created.orderId,
        chargeNowHkd: quote.chargeNowHkd,
        balanceHkd: quote.balanceHkd,
        pointsRedeemed: quote.pointsRedeemed ?? 0,
        pointsRedeemedHkd: quote.pointsRedeemedHkd ?? 0,
      });
    }

    if (payment.method === "STRIPE") {
      const stripe = getStripe();
      const checkoutSession = await stripe.checkout.sessions.create(
        storefrontCheckoutSessionParams({
          email,
          lineItems: stripeLineItems(quote),
          appUrl,
          metadata: {
            pickup: shipping.method === "PICKUP" ? "1" : "0",
            shippingMethod: shipping.method,
            paymentMethod: "STRIPE",
            kind: quote.kind,
            variantIds: body.items.map((item) => item.variantId).join(","),
            quantities: body.items.map((item) => item.quantity).join(","),
          },
        }),
      );
      let orderId: string | null = null;
      if (isDatabaseConfigured()) {
        const created = await createStorefrontOrder(getPrisma(), {
          userId: session?.user?.id ?? null,
          email,
          shippingMethod: shipping.method,
          quote,
          stripeSessionId: checkoutSession.id,
          now,
        });
        orderId = created.orderId;
      }
      if (!checkoutSession.url) throw new Error("無法建立 Stripe 結帳連結");
      return NextResponse.json({
        url: checkoutSession.url,
        paymentMethod: "STRIPE",
        kind: quote.kind,
        orderId,
        chargeNowHkd: quote.chargeNowHkd,
        balanceHkd: quote.balanceHkd,
      });
    }

    const created = await createStorefrontOrder(getPrisma(), {
      userId: session?.user?.id ?? null,
      email,
      shippingMethod: shipping.method,
      quote,
      stripeSessionId: null,
      now,
      redeem,
    });
    return NextResponse.json({
      paymentMethod: "TRANSFER",
      kind: quote.kind,
      orderId: created.orderId,
      paymentId: created.paymentId,
      status: "PENDING",
      amountDue: quote.chargeNowHkd,
      currency: "hkd",
      chargeNowHkd: quote.chargeNowHkd,
      balanceHkd: quote.balanceHkd,
      payee: transferPayeeFromProcess(),
      proof: {
        required: true,
        uploadPath: "/api/checkout/transfer-proof",
        contentTypes: TRANSFER_PROOF_TYPES,
        maxBytes: TRANSFER_PROOF_MAX_BYTES,
      },
      expiresAt: transferPaymentExpiresAt(created.createdAt).toISOString(),
      cancelIfUnpaidAfterHours: 24,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "結帳失敗";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

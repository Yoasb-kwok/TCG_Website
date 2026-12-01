import { NextRequest, NextResponse } from "next/server";
import { isShippingMethod } from "@/lib/checkout";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

export async function GET(request: NextRequest) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe 尚未設定" }, { status: 503 });
  }

  const sessionId = request.nextUrl.searchParams.get("session_id");
  if (!sessionId) {
    return NextResponse.json({ error: "缺少 session_id" }, { status: 400 });
  }

  try {
    const stripe = getStripe();
    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);

    const paid =
      checkoutSession.payment_status === "paid" ||
      checkoutSession.status === "complete";

    let order: {
      id: string;
      email: string;
      totalAmount: number;
      status: string;
      shippingMethod: string | null;
      kind: string;
      paymentMethod: string;
      preorderPhase: string | null;
      depositAmount: number;
      balanceAmount: number;
      items: { name: string; quantity: number; unitPrice: number; designatedSale: boolean }[];
    } | null = null;

    if (isDatabaseConfigured()) {
      const prisma = getPrisma();
      const direct = await prisma.order.findUnique({
        where: { stripeSessionId: sessionId },
        include: {
          items: {
            include: {
              variant: { include: { product: { select: { name: true } } } },
            },
          },
        },
      });
      const payment = direct
        ? null
        : await prisma.orderPayment.findUnique({
            where: { stripeSessionId: sessionId },
            select: { orderId: true },
          });
      const row = direct
        ? direct
        : payment
          ? await prisma.order.findUnique({
              where: { id: payment.orderId },
              include: {
                items: {
                  include: {
                    variant: { include: { product: { select: { name: true } } } },
                  },
                },
              },
            })
          : null;

      if (row) {
        order = {
          id: row.id,
          email: row.email,
          totalAmount: row.totalAmount,
          status: row.status,
          shippingMethod: row.shippingMethod,
          kind: row.kind,
          paymentMethod: row.paymentMethod,
          preorderPhase: row.preorderPhase,
          depositAmount: row.depositAmount,
          balanceAmount: row.balanceAmount,
          items: row.items.map((item) => ({
            name: item.variant.product.name,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            designatedSale: item.designatedSale,
          })),
        };
      }
    }

    const metadataMethod = checkoutSession.metadata?.shippingMethod;
    const shippingMethod =
      order?.shippingMethod ?? (isShippingMethod(metadataMethod) ? metadataMethod : null);

    return NextResponse.json({
      paid,
      email:
        checkoutSession.customer_email ??
        checkoutSession.customer_details?.email ??
        order?.email,
      amountTotal: checkoutSession.amount_total
        ? checkoutSession.amount_total / 100
        : order?.totalAmount,
      currency: checkoutSession.currency ?? "hkd",
      shippingMethod,
      order,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "無法讀取付款狀態";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

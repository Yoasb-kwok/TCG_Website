import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-server";
import { storefrontCheckoutSessionParams } from "@/lib/checkout";
import { resolvePaymentMethod } from "@/lib/phase2/checkout-quote";
import { createBalancePayment } from "@/lib/phase2/store";
import {
  TRANSFER_PROOF_MAX_BYTES,
  TRANSFER_PROOF_TYPES,
  transferPayeeFromProcess,
} from "@/lib/phase2/transfer";
import { hkdToCents } from "@/lib/phase2/money";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireUser();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  let body: { paymentMethod?: unknown; email?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }
  const payment = resolvePaymentMethod(body.paymentMethod);
  if (!payment.ok) return NextResponse.json({ error: payment.error }, { status: 400 });
  const { id } = await params;
  const prisma = getPrisma();
  const now = new Date();

  if (payment.method === "STRIPE" && !isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe 尚未設定" }, { status: 503 });
  }

  const created = await createBalancePayment(prisma, {
    orderId: id,
    userId: authCheck.session.user.id,
    method: payment.method,
    stripeSessionId: null,
    now,
  });
  if (!created.ok) return NextResponse.json(created, { status: created.status });

  if (payment.method === "TRANSFER") {
    return NextResponse.json({
      paymentMethod: "TRANSFER",
      paymentId: created.payment.id,
      amountDue: created.amount,
      currency: "hkd",
      payee: transferPayeeFromProcess(),
      proof: {
        required: true,
        uploadPath: "/api/checkout/transfer-proof",
        contentTypes: TRANSFER_PROOF_TYPES,
        maxBytes: TRANSFER_PROOF_MAX_BYTES,
      },
      cancelIfUnpaidAfterHours: null,
      balanceWindowDays: 14,
    });
  }

  const email = authCheck.session.user.email ?? (typeof body.email === "string" ? body.email : "");
  if (!email) {
    await prisma.orderPayment.delete({ where: { id: created.payment.id } });
    return NextResponse.json({ error: "缺少電郵" }, { status: 400 });
  }
  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const session = await getStripe().checkout.sessions.create(
      storefrontCheckoutSessionParams({
        email,
        appUrl,
        metadata: { kind: "PREORDER", purpose: "BALANCE", orderId: id },
        lineItems: [
          {
            quantity: 1,
            price_data: {
              currency: "hkd",
              product_data: { name: "預購尾款" },
              unit_amount: hkdToCents(created.amount),
            },
          },
        ],
      }),
    );
    await prisma.orderPayment.update({
      where: { id: created.payment.id },
      data: { stripeSessionId: session.id },
    });
    if (!session.url) throw new Error("無法建立 Stripe 結帳連結");
    return NextResponse.json({
      paymentMethod: "STRIPE",
      paymentId: created.payment.id,
      url: session.url,
      amountDue: created.amount,
      currency: "hkd",
    });
  } catch (error) {
    await prisma.orderPayment.delete({ where: { id: created.payment.id } }).catch(() => undefined);
    const message = error instanceof Error ? error.message : "結帳失敗";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

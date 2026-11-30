"use client";

import {
  TRANSFER_SESSION_KEY,
  buildCheckoutBody,
  parseTransferCheckout,
  type CheckoutPaymentChoice,
} from "@/lib/phase2/storefront-copy";

export async function submitStorefrontCheckout(input: {
  email: string;
  shippingMethod: string;
  paymentMethod: CheckoutPaymentChoice;
  items: { variantId: string; quantity: number }[];
}): Promise<{ ok: true; redirect: string } | { ok: false; error: string }> {
  const res = await fetch("/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildCheckoutBody(input)),
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok) return { ok: false, error: data.error ?? "結帳失敗" };
  if (input.paymentMethod === "STRIPE") {
    if (!data.url) return { ok: false, error: data.error ?? "無法取得 Stripe 結帳連結" };
    sessionStorage.setItem("tcg-checkout-pending", "1");
    return { ok: true, redirect: data.url };
  }
  const view = parseTransferCheckout(data);
  if (!view) return { ok: false, error: "轉帳資料不完整，未顯示收款戶口。" };
  sessionStorage.setItem(TRANSFER_SESSION_KEY, JSON.stringify(view));
  return { ok: true, redirect: "/checkout/transfer" };
}

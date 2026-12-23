"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { PaymentChoice } from "@/components/checkout/payment-choice";
import { submitStorefrontCheckout } from "@/components/checkout/place-order";
import { FoundationButton } from "@/components/foundations/button";
import { FoundationField } from "@/components/foundations/field";
import { homeContainer } from "@/components/home/home-layout";
import {
  calculateShipping,
  SHIPPING_METHOD_LABELS,
  type ShippingMethod,
} from "@/lib/checkout";
import { customerPrefill } from "@/lib/customer-prefill";
import { formatPrice, formatStaffMoney } from "@/lib/format";
import {
  EARN_RULE_COPY,
  PREORDER_RULES_COPY,
  cartQuantityCap,
  checkoutBlockReason,
  inspectCart,
  preorderDepositPreview,
  variantAvailabilityLabel,
  type CheckoutPaymentChoice,
} from "@/lib/phase2/storefront-copy";
import { cartLineShowsCondition } from "@/lib/product-condition";
import { useCart } from "@/providers/cart-provider";
import { Trash2 } from "lucide-react";

const PAGE_SHIPPING: ShippingMethod[] = ["PICKUP", "PREPAID", "COD"];

export function CartPageView() {
  const { items, itemCount, subtotal, updateQuantity, removeItem, clearCart } = useCart();
  const { data: session } = useSession();
  const [email, setEmail] = useState<string | null>(null);
  const emailValue = email ?? customerPrefill(session?.user).email ?? "";
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>("PICKUP");
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentChoice>("STRIPE");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stripeReady, setStripeReady] = useState<boolean | null>(null);
  const [stripeMessage, setStripeMessage] = useState<string | null>(null);
  const signedIn = Boolean(session?.user);

  useEffect(() => {
    void fetch("/api/checkout")
      .then((res) => res.json())
      .then((data: { ready?: boolean; message?: string }) => {
        setStripeReady(Boolean(data.ready));
        setStripeMessage(data.message ?? null);
      })
      .catch(() => {
        setStripeReady(false);
        setStripeMessage("無法連接結帳服務");
      });
  }, []);

  const shippingFee = useMemo(
    () => calculateShipping(subtotal, shippingMethod),
    [subtotal, shippingMethod],
  );
  const total = subtotal + shippingFee;
  const cartShape = useMemo(() => inspectCart(items), [items]);
  const deposit = useMemo(
    () =>
      cartShape.ok && cartShape.kind === "PREORDER"
        ? preorderDepositPreview({ merchandiseHkd: subtotal, shippingHkd: shippingFee })
        : null,
    [cartShape, shippingFee, subtotal],
  );
  const blockReason = checkoutBlockReason({
    signedIn,
    paymentMethod,
    cart: cartShape,
    email: emailValue,
    stripeReady: stripeReady === true,
    itemCount,
  });
  const shippingLabel =
    shippingMethod === "PICKUP"
      ? "門市自取 · 免費"
      : shippingMethod === "COD"
        ? "速遞到付"
        : shippingFee === 0
          ? "免運費"
          : formatPrice(shippingFee);

  const checkout = async () => {
    if (blockReason) {
      setError(blockReason);
      return;
    }
    setLoading(true);
    setError(null);
    const result = await submitStorefrontCheckout({
      email: emailValue,
      shippingMethod,
      paymentMethod,
      items: items.map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
    });
    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      return;
    }
    if (paymentMethod === "TRANSFER") clearCart();
    window.location.href = result.redirect;
  };

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <h1 className="text-[40px] font-medium leading-[1.3]">購物車 ({itemCount})</h1>
      {itemCount === 0 ? (
        <div className="flex w-full flex-col items-center gap-8 rounded-[24px] bg-trtcg-surface p-16 shadow-trtcg-card">
          <Image src="/brand/home/icon-bag-empty.svg" alt="" width={48} height={48} unoptimized />
          <p className="text-[28px] font-medium leading-[1.4]">購物車是空的</p>
          <FoundationButton variant="primary" className="w-[180px]" render={<Link href="/products" />}>
            商品
          </FoundationButton>
        </div>
      ) : (
        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(280px,464px)] xl:gap-[40px]">
          <div className="flex flex-col gap-7 rounded-[24px] bg-trtcg-surface p-6 sm:p-8">
            <ul className="flex flex-col gap-8">
              {items.map((item) => (
                <li key={item.variantId} className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                  <div className="relative h-[168px] w-[120px] shrink-0 overflow-hidden">
                    {item.imageUrl ? (
                      <Image
                        src={item.imageUrl}
                        alt=""
                        fill
                        className="object-contain"
                        sizes="120px"
                        unoptimized
                      />
                    ) : null}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-4">
                    <p className="text-[28px] font-medium leading-[1.4]">{item.name}</p>
                    {cartLineShowsCondition(item) ? (
                      <p className="text-[13px] leading-[1.6] text-trtcg-muted">
                        {item.condition}
                        {item.isFoil ? " · 閃卡" : ""}
                      </p>
                    ) : null}
                    <p className="text-[24px] font-medium leading-[1.2]">{formatPrice(item.price)}</p>
                    {item.isPreorder || item.designatedSale ? (
                      <p className="text-[13px] leading-[1.6] text-trtcg-muted">{variantAvailabilityLabel(item)}</p>
                    ) : null}
                    <div className="flex items-center gap-5">
                      <FoundationButton
                        type="button"
                        variant="secondary"
                        className="w-[50px] px-0"
                        aria-label={`減少 ${item.name}`}
                        onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                      >
                        −
                      </FoundationButton>
                      <span className="min-w-4 text-center text-[16px] leading-[1.65]">{item.quantity}</span>
                      <FoundationButton
                        type="button"
                        variant={item.quantity >= cartQuantityCap(item) ? "disabled" : "secondary"}
                        className="w-[50px] px-0"
                        aria-label={`增加 ${item.name}`}
                        onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                      >
                        +
                      </FoundationButton>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`移除 ${item.name}`}
                    onClick={() => removeItem(item.variantId)}
                    className="inline-flex size-12 shrink-0 items-center justify-center self-end rounded-[12px] border border-trtcg-line bg-white text-trtcg-ink transition hover:border-trtcg-gold hover:bg-trtcg-quiet sm:self-center"
                  >
                    <Trash2 className="size-5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <FoundationButton type="button" variant="quiet" className="w-[180px]" onClick={clearCart}>
              清空購物車
            </FoundationButton>
          </div>

          <aside className="flex flex-col gap-6 rounded-[12px] border border-trtcg-gold/90 bg-white/98 p-6 shadow-trtcg-card sm:p-8">
            <div className="flex items-center justify-between gap-4 text-[14px]">
              <span>小計</span>
              <span className="text-[18px] font-medium">{formatPrice(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-4 text-[14px]">
              <span>運費</span>
              <span className="text-[16px]">{shippingLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[14px]">{deposit ? "商品加運費" : "應付總額"}</span>
              <span className="text-[24px] font-medium">{formatPrice(total)}</span>
            </div>
            {deposit ? (
              <div className="flex flex-col gap-2 text-[14px]">
                <div className="flex items-center justify-between gap-4">
                  <span>今次訂金（暫時 50%）</span>
                  <span className="font-medium">{formatStaffMoney(deposit.depositHkd)}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>尾款（含運費）</span>
                  <span>{formatStaffMoney(deposit.balanceHkd)}</span>
                </div>
              </div>
            ) : null}
            <div className="h-px bg-trtcg-gold/55" />
            <fieldset className="flex flex-col gap-4">
              <legend className="text-[14px] font-medium">送貨方式</legend>
              {PAGE_SHIPPING.map((method) => (
                <label key={method} className="flex items-center gap-3 text-[16px]">
                  <input
                    type="radio"
                    name="cart-shipping"
                    value={method}
                    checked={shippingMethod === method}
                    onChange={() => setShippingMethod(method)}
                    className="size-4 accent-trtcg-header"
                  />
                  {SHIPPING_METHOD_LABELS[method]}
                </label>
              ))}
            </fieldset>
            <FoundationField
              label="電郵（收訂單確認）"
              type="email"
              value={emailValue}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              className="max-w-none"
            />
            <PaymentChoice name="cart-payment" value={paymentMethod} onChange={setPaymentMethod} />
            {cartShape.ok && cartShape.kind === "PREORDER" ? (
              <ul className="flex flex-col gap-1 text-[13px] leading-[1.6] text-trtcg-muted">
                {PREORDER_RULES_COPY.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}
            <ul className="flex flex-col gap-1 text-[13px] leading-[1.6] text-trtcg-muted">
              {EARN_RULE_COPY.slice(0, 5).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {paymentMethod === "STRIPE" && stripeReady === false && (
              <p className="rounded-[10px] border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
                {stripeMessage ?? "Stripe 尚未設定。"}
              </p>
            )}
            {!signedIn && (paymentMethod === "TRANSFER" || (cartShape.ok && cartShape.kind === "PREORDER")) ? (
              <p className="text-[14px]">
                <Link href="/login?callbackUrl=%2Fcart" className="underline underline-offset-4">
                  請先登入
                </Link>
                {paymentMethod === "TRANSFER" ? "才可以用轉帳付款。" : "才可以預購。"}
              </p>
            ) : null}
            {(error || (blockReason && blockReason !== "請輸入電郵" && blockReason !== "Stripe 尚未設定")) && (
              <p className="text-[14px] text-red-600">{error ?? blockReason}</p>
            )}
            <FoundationButton
              type="button"
              variant={loading || blockReason ? "disabled" : "primary"}
              onClick={() => void checkout()}
              className="w-full"
            >
              {loading
                ? "處理中…"
                : deposit
                  ? paymentMethod === "TRANSFER"
                    ? "以轉帳支付訂金"
                    : "以 Stripe 支付訂金"
                  : paymentMethod === "TRANSFER"
                    ? "以轉帳下單"
                    : "以 Stripe 結帳"}
            </FoundationButton>
            <p className="text-[13px] leading-[1.6] text-trtcg-muted">
              未選付款方式時，結帳會當作 Stripe。這裡會送出你選的方式。會員積分現時暫停，不會送出積分抵扣。
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}

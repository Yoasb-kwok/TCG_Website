"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { PaymentChoice } from "@/components/checkout/payment-choice";
import { submitStorefrontCheckout } from "@/components/checkout/place-order";
import { CreditCard, Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import {
  calculateShipping,
  FREE_SHIPPING_THRESHOLD,
  SHIPPING_METHOD_LABELS,
  SHIPPING_METHODS,
  SHIPPING_FEE,
  type ShippingMethod,
} from "@/lib/checkout";
import { demoCtaClass } from "@/components/demo/demo-look";
import { customerPrefill } from "@/lib/customer-prefill";
import { DEMO_STORE_PATH } from "@/lib/demo-paths";
import { formatPrice } from "@/lib/format";
import {
  cartQuantityCap,
  checkoutBlockReason,
  inspectCart,
  type CheckoutPaymentChoice,
} from "@/lib/phase2/storefront-copy";
import { cartLineShowsCondition } from "@/lib/product-condition";
import { cn } from "@/lib/utils";
import { useCart } from "@/providers/cart-provider";

export function CartSheet({ demo = false }: { demo?: boolean }) {
  const {
    items,
    subtotal,
    isOpen,
    setIsOpen,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();
  const { data: session } = useSession();
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? customerPrefill(session?.user).email ?? "";
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>("PREPAID");
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentChoice>("STRIPE");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedIn = Boolean(session?.user);
  const [stripeReady, setStripeReady] = useState<boolean | null>(null);
  const [stripeMessage, setStripeMessage] = useState<string | null>(null);

  useEffect(() => {
    if (demo) return;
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
  }, [demo]);

  const shippingFee = useMemo(
    () => calculateShipping(subtotal, shippingMethod),
    [subtotal, shippingMethod],
  );
  const total = subtotal + shippingFee;

  const cartShape = inspectCart(items);
  const blockReason = checkoutBlockReason({
    signedIn,
    paymentMethod,
    cart: cartShape,
    email,
    stripeReady: stripeReady === true,
    itemCount: items.length,
  });

  const handleCheckout = async () => {
    if (blockReason) {
      setError(blockReason);
      return;
    }
    setLoading(true);
    setError(null);
    const result = await submitStorefrontCheckout({
      email,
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
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetContent
        id="storefront-cart"
        className="flex w-full flex-col rounded-l-[24px] border-l border-trtcg-gold/50 bg-trtcg-paper text-trtcg-ink sm:max-w-md"
      >
        <SheetHeader>
          <SheetTitle className="text-[22px] font-medium text-trtcg-ink">購物車 ({items.length})</SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto py-4">
          {items.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">購物車是空的</p>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li key={item.variantId} className="flex gap-3 rounded-[16px] bg-white p-3 shadow-trtcg-card">
                  <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-[10px] bg-trtcg-lavender">
                    {item.imageUrl && (
                      <Image
                        src={item.imageUrl}
                        alt={item.name}
                        fill
                        className="object-contain p-1"
                        unoptimized
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium">{item.name}</p>
                      <button
                        type="button"
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] border border-trtcg-line text-trtcg-ink transition hover:border-trtcg-gold hover:bg-trtcg-quiet"
                        aria-label={`移除 ${item.name}`}
                        onClick={() => removeItem(item.variantId)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {cartLineShowsCondition(item) ? (
                      <p className="text-xs text-trtcg-muted">
                        {item.condition}
                        {item.isFoil ? " · 閃卡" : ""}
                      </p>
                    ) : null}
                    <p className="text-sm font-semibold">
                      {formatPrice(item.price)}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        className="rounded-[10px] border border-trtcg-secondary-border bg-trtcg-lavender p-1 text-trtcg-header transition hover:bg-trtcg-lavender/80"
                        aria-label={`減少 ${item.name}`}
                        onClick={() =>
                          updateQuantity(item.variantId, item.quantity - 1)
                        }
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center text-sm">{item.quantity}</span>
                      <button
                        type="button"
                        className="rounded-[10px] border border-trtcg-secondary-border bg-trtcg-lavender p-1 text-trtcg-header transition hover:bg-trtcg-lavender/80 disabled:opacity-40"
                        aria-label={`增加 ${item.name}`}
                        onClick={() =>
                          updateQuantity(item.variantId, item.quantity + 1)
                        }
                        disabled={item.quantity >= cartQuantityCap(item)}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-border pt-4">
            <div className="mb-3 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">小計</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">運費</span>
                <span>
                  {shippingMethod === "PICKUP"
                    ? "門市自取 · 免費"
                    : shippingMethod === "COD"
                      ? "速遞到付"
                      : shippingFee === 0
                        ? "免運費"
                        : formatPrice(shippingFee)}
                </span>
              </div>
              {shippingMethod === "PREPAID" && subtotal < FREE_SHIPPING_THRESHOLD && (
                <p className="text-xs text-muted-foreground">
                  未滿 {formatPrice(FREE_SHIPPING_THRESHOLD)} 加收 {formatPrice(SHIPPING_FEE)} 運費；滿額免運
                </p>
              )}
              {shippingMethod === "COD" && (
                <p className="text-xs text-muted-foreground">
                  運費由速遞員收取，不會計入今次結帳。
                </p>
              )}
              <Separator className="my-2" />
              <div className="flex justify-between font-semibold">
                <span>應付總額</span>
                <span>{formatPrice(total)}</span>
              </div>
            </div>

            <fieldset className="mb-4 space-y-2">
              <legend className="mb-2 text-sm font-medium">送貨方式</legend>
              {SHIPPING_METHODS.map((method) => (
                <label key={method} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="shipping-method"
                    value={method}
                    checked={shippingMethod === method}
                    onChange={() => setShippingMethod(method)}
                    className="size-4 accent-trtcg-header"
                  />
                  {SHIPPING_METHOD_LABELS[method]}
                </label>
              ))}
            </fieldset>

            <div className="mb-4 space-y-2">
              <Label htmlFor="checkout-email">電郵（收訂單確認）</Label>
              <Input
                id="checkout-email"
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmailOverride(e.target.value)}
                className="border-border bg-background"
                autoComplete="email"
              />
            </div>

            {!demo && (
              <div className="mb-4">
                <PaymentChoice name="sheet-payment" value={paymentMethod} onChange={setPaymentMethod} />
              </div>
            )}

            {!demo && paymentMethod === "STRIPE" && stripeReady === false && (
              <p className="mb-2 rounded-md border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {stripeMessage ??
                  "Stripe 尚未設定。請在 .env 加入 STRIPE_SECRET_KEY 後重啟 server。"}
              </p>
            )}

            {error && <p className="mb-2 text-sm text-red-400">{error}</p>}

            {demo ? (
              <>
                <Link
                  href={`${DEMO_STORE_PATH}/checkout`}
                  onClick={() => setIsOpen(false)}
                  className={cn(demoCtaClass, "w-full")}
                >
                  <CreditCard className="h-4 w-4" />
                  前往結帳
                </Link>
                <p className="mt-2 text-center text-[11px] text-muted-foreground">
                  示範店結帳不會建立真實訂單。
                </p>
              </>
            ) : (
              <>
                <Button
                  className="w-full gap-2"
                  disabled={loading || Boolean(blockReason)}
                  onClick={() => void handleCheckout()}
                >
                  <CreditCard className="h-4 w-4" />
                  {loading ? "處理中…" : paymentMethod === "TRANSFER" ? "以轉帳下單" : "以 Stripe 結帳"}
                </Button>
                <p className="mt-2 text-center text-[11px] text-muted-foreground">
                  未選付款方式時會當作 Stripe。會員積分現時暫停，不會送出積分抵扣。
                </p>
                <Link href="/cart" onClick={() => setIsOpen(false)} className="mt-2 block text-center text-sm text-trtcg-ink underline-offset-4 hover:underline">
                  查看購物車頁
                </Link>
              </>
            )}
            <Button
              variant="ghost"
              className="mt-2 w-full text-muted-foreground"
              onClick={clearCart}
            >
              清空購物車
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

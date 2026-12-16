import assert from "node:assert/strict";
import test from "node:test";
import { applyRedemptionToQuote, quoteCheckout, resolvePaymentMethod, stripeLineItems } from "./checkout-quote";

const card = {
  variantId: "v1",
  name: "Pikachu",
  condition: "Near Mint (NM)",
  isFoil: false,
  unitPrice: 400,
  quantity: 1,
  stock: 2,
  designatedSale: false,
  isPreorder: false,
};

test("omitted payment method stays on Stripe and still disables managed payments", () => {
  assert.deepEqual(resolvePaymentMethod(undefined), { ok: true, method: "STRIPE" });
  assert.deepEqual(resolvePaymentMethod("fps"), { ok: true, method: "TRANSFER" });
  assert.equal(resolvePaymentMethod("ALIPAY").ok, false);
  const quoted = quoteCheckout({
    lines: [card],
    shippingMethod: "PREPAID",
    paymentMethod: "STRIPE",
    proxyFee: 0,
  });
  assert.equal(quoted.ok, true);
  if (!quoted.ok) return;
  assert.equal(quoted.quote.chargeNowHkd, 430);
  assert.equal(quoted.quote.eligibleHkd, 400);
  assert.deepEqual(quoted.quote.stripeManagedPayments, { enabled: false });
  const lines = stripeLineItems(quoted.quote);
  assert.equal(lines[0]?.price_data.unit_amount, 40000);
  assert.equal(lines[1]?.price_data.product_data.name, "本地運費（順豐）");
  assert.equal(lines[1]?.price_data.unit_amount, 3000);
});

test("FPS or bank transfer does not create a Stripe charge", () => {
  const quoted = quoteCheckout({
    lines: [card],
    shippingMethod: "PICKUP",
    paymentMethod: "TRANSFER",
    proxyFee: 20,
  });
  assert.equal(quoted.ok, true);
  if (!quoted.ok) return;
  assert.equal(quoted.quote.stripeManagedPayments, null);
  assert.equal(quoted.quote.reserveStock, true);
  assert.equal(quoted.quote.chargeNowHkd, 420);
  assert.equal(quoted.quote.eligibleHkd, 400);
  assert.equal(quoted.quote.proxyFeeHkd, 20);
});

test("a designated-sale line is charged but excluded from eligible spend", () => {
  const quoted = quoteCheckout({
    lines: [{ ...card, unitPrice: 80, designatedSale: true }],
    shippingMethod: "PICKUP",
    paymentMethod: "STRIPE",
    proxyFee: 0,
  });
  assert.equal(quoted.ok, true);
  if (!quoted.ok) return;
  assert.equal(quoted.quote.chargeNowHkd, 80);
  assert.equal(quoted.quote.eligibleHkd, 0);
  assert.equal(quoted.quote.designatedSaleHkd, 80);
});

test("pre-order carts cannot mix with in-stock lines or a second variant", () => {
  const mixed = quoteCheckout({
    lines: [card, { ...card, variantId: "v2", isPreorder: true, stock: 0 }],
    shippingMethod: "PICKUP",
    paymentMethod: "STRIPE",
    proxyFee: 0,
  });
  assert.equal(mixed.ok, false);
  const two = quoteCheckout({
    lines: [
      { ...card, isPreorder: true, stock: 0 },
      { ...card, variantId: "v2", isPreorder: true, stock: 0 },
    ],
    shippingMethod: "PICKUP",
    paymentMethod: "TRANSFER",
    proxyFee: 0,
  });
  assert.equal(two.ok, false);
});

test("a point discount is HK$1 each and does not call Stripe", () => {
  const quoted = quoteCheckout({
    lines: [card],
    shippingMethod: "PREPAID",
    paymentMethod: "STRIPE",
    proxyFee: 0,
  });
  assert.equal(quoted.ok, true);
  if (!quoted.ok) return;
  const next = applyRedemptionToQuote(quoted.quote, { points: 30, hkd: 30 });
  assert.equal(next.chargeNowHkd, 400);
  assert.equal(next.eligibleHkd, 400);
  assert.equal(next.pointsRedeemedHkd, 30);
  const lines = stripeLineItems(next);
  assert.equal(lines.length, 1);
  assert.equal(lines[0]?.price_data.unit_amount, next.chargeNowCents);
  assert.equal(lines.reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0), next.chargeNowCents);
});

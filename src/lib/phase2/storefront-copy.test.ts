import assert from "node:assert/strict";
import test from "node:test";
import { CUSTOMER_SERVICE_EMAIL_PLACEHOLDER, STORE_WHATSAPP_DISPLAY } from "./preorder";
import {
  EARN_RULE_COPY,
  POINTS_CLOSED_COPY,
  PREORDER_RULES_COPY,
  TRANSFER_RULES_COPY,
  buildCheckoutBody,
  cartQuantityCap,
  checkoutBlockReason,
  formatExpiryDate,
  inspectCart,
  parseTransferCheckout,
  phaseLabel,
  preorderDepositPreview,
  productIsOutOfStock,
  purchasableVariant,
} from "./storefront-copy";

const payee = {
  fpsId: "（待 Boss 提供 FPS ID）",
  fpsPayeeName: "（待 Boss 提供收款人名稱）",
  bankAccountName: "（待 Boss 提供戶口名稱）",
  bankName: "（待 Boss 提供銀行）",
  bankAccountNumber: "（待 Boss 提供戶口號碼）",
  placeholder: true,
};

test("keeps the decided earn, transfer, and pre-order sentences", () => {
  const earn = EARN_RULE_COPY.join("\n");
  const closed = POINTS_CLOSED_COPY.join("\n");
  assert.match(closed, /現時暫停/);
  assert.match(closed, /不會顯示餘額/);
  assert.match(earn, /每滿 HK\$100 獲得 1 分/);
  assert.equal(/每滿 HK\$10 獲得 1 分/.test(earn), false);
  assert.match(earn, /訂單完成/);
  assert.match(earn, /運費、代購手續費及指定特價品/);
  assert.match(earn, /訪客/);
  assert.match(earn, /1 分可抵港幣 1 元/);
  assert.match(earn, /暫停期間結帳不能抵扣/);
  assert.match(earn, /12 月 31 日/);
  assert.match(earn, /金卡、黑卡、鑽石卡/);
  assert.match(earn, /未設定齊全之前不會套用任何會員卡/);
  assert.equal(earn.includes("會員折扣"), false);

  const transfer = TRANSFER_RULES_COPY.join("\n");
  assert.match(transfer, /24 小時仍未入帳會取消/);
  assert.match(transfer, /上傳憑證不會延長/);
  assert.match(transfer, /尾款轉帳不受這 24 小時限制/);

  const preorder = PREORDER_RULES_COPY.join("\n");
  assert.match(preorder, /50%/);
  assert.match(preorder, /14 日/);
  assert.match(preorder, /30 日/);
  assert.equal(STORE_WHATSAPP_DISPLAY, "852 6609 4893");
  assert.equal(CUSTOMER_SERVICE_EMAIL_PLACEHOLDER, "（待 Boss 提供客服電郵）");
});

test("checkout body sends the chosen method and never redeems points", () => {
  const body = buildCheckoutBody({
    email: " member@example.com ",
    shippingMethod: "PICKUP",
    paymentMethod: "TRANSFER",
    items: [{ variantId: "v1", quantity: 2 }],
  });
  assert.equal(body.email, "member@example.com");
  assert.equal(body.paymentMethod, "TRANSFER");
  assert.equal("pointsToRedeem" in body, false);
  assert.deepEqual(Object.keys(body).sort(), ["email", "items", "paymentMethod", "shippingMethod"]);
});

test("blocks guests from transfer and pre-order, and leaves Stripe as the ready path", () => {
  const standard = inspectCart([{ variantId: "v1" }]);
  assert.equal(
    checkoutBlockReason({
      signedIn: false,
      paymentMethod: "STRIPE",
      cart: standard,
      email: "guest@example.com",
      stripeReady: true,
      itemCount: 1,
    }),
    null,
  );
  assert.equal(
    checkoutBlockReason({
      signedIn: false,
      paymentMethod: "TRANSFER",
      cart: standard,
      email: "guest@example.com",
      stripeReady: true,
      itemCount: 1,
    }),
    "轉帳付款請先登入",
  );
  const preorder = inspectCart([{ variantId: "v1", isPreorder: true }]);
  assert.equal(
    checkoutBlockReason({
      signedIn: false,
      paymentMethod: "STRIPE",
      cart: preorder,
      email: "guest@example.com",
      stripeReady: true,
      itemCount: 1,
    }),
    "預購請先登入",
  );
});

test("rejects a mixed cart and a pre-order cart with two variants", () => {
  assert.equal(inspectCart([{ variantId: "a" }, { variantId: "b", isPreorder: true }]).ok, false);
  assert.equal(
    inspectCart([
      { variantId: "a", isPreorder: true },
      { variantId: "b", isPreorder: true },
    ]).ok,
    false,
  );
  assert.deepEqual(inspectCart([{ variantId: "a", isPreorder: true }, { variantId: "a", isPreorder: true }]), {
    ok: true,
    kind: "PREORDER",
  });
});

test("listing is out of stock only when nothing can be added", () => {
  const priced = { price: 80, stock: 0, isPreorder: false };
  assert.equal(productIsOutOfStock([priced]), true);
  assert.equal(purchasableVariant([priced]), null);

  const mixed = [priced, { price: 40, stock: 2, isPreorder: false }];
  assert.equal(productIsOutOfStock(mixed), false);
  assert.equal(purchasableVariant(mixed)?.stock, 2);

  const preorderOnly = [{ price: 120, stock: 0, isPreorder: true }];
  assert.equal(productIsOutOfStock(preorderOnly), false);
  assert.equal(purchasableVariant(preorderOnly)?.isPreorder, true);

  assert.equal(productIsOutOfStock([{ price: 0, stock: 4, isPreorder: false }]), true);
});

test("pre-order quantity ignores zero stock and deposit keeps shipping on the balance", () => {
  assert.equal(cartQuantityCap({ stock: 0, isPreorder: true }), 99);
  assert.equal(cartQuantityCap({ stock: 2 }), 2);
  const preview = preorderDepositPreview({ merchandiseHkd: 200, shippingHkd: 30 });
  assert.equal(preview.depositHkd, 100);
  assert.equal(preview.balanceHkd, 130);
  assert.equal(preview.rate, 0.5);
});

test("renders payee strings exactly and rejects a payload that omits them", () => {
  const view = parseTransferCheckout({
    paymentMethod: "TRANSFER",
    orderId: "order-1",
    paymentId: "pay-1",
    amountDue: 400,
    currency: "hkd",
    payee,
    proof: {
      uploadPath: "/api/checkout/transfer-proof",
      contentTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
      maxBytes: 5242880,
    },
    expiresAt: "2026-12-01T00:00:00.000Z",
    cancelIfUnpaidAfterHours: 24,
  });
  assert.equal(view?.payee.fpsId, "（待 Boss 提供 FPS ID）");
  assert.equal(view?.payee.placeholder, true);
  assert.equal(view?.cancelIfUnpaidAfterHours, 24);

  const balance = parseTransferCheckout(
    {
      paymentMethod: "TRANSFER",
      paymentId: "pay-2",
      amountDue: 130,
      currency: "hkd",
      payee,
      proof: {
        uploadPath: "/api/checkout/transfer-proof",
        contentTypes: ["image/png"],
        maxBytes: 5242880,
      },
      cancelIfUnpaidAfterHours: null,
      balanceWindowDays: 14,
    },
    "order-9",
  );
  assert.equal(balance?.orderId, "order-9");
  assert.equal(balance?.cancelIfUnpaidAfterHours, null);
  assert.equal(parseTransferCheckout({ ...payee, paymentMethod: "TRANSFER" }), null);
});

test("labels phases and the year-end date without shifting the calendar day", () => {
  assert.equal(phaseLabel("ARRIVED"), "已到貨，14 日內可付尾款");
  assert.equal(phaseLabel("FORFEITED"), "訂金已沒收");
  assert.equal(formatExpiryDate("2026-12-31"), "2026年12月31日");
});

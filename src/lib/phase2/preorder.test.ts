import assert from "node:assert/strict";
import test from "node:test";
import { quoteCheckout } from "./checkout-quote";
import {
  allocateByPaymentTime,
  BALANCE_WINDOW_MS,
  buildArrivalNotice,
  canPayPreorderBalance,
  CUSTOMER_SERVICE_EMAIL_PLACEHOLDER,
  depositAndBalance,
  FORFEIT_WINDOW_MS,
  preorderDepositRate,
  shouldForfeitDeposit,
  shouldMarkBalanceOverdue,
  STORE_WHATSAPP_DISPLAY,
  TEMPORARY_PREORDER_DEPOSIT_RATE,
} from "./preorder";

test("the temporary pre-order deposit is 50% and is configurable", () => {
  assert.equal(TEMPORARY_PREORDER_DEPOSIT_RATE, 0.5);
  assert.equal(preorderDepositRate(undefined), 0.5);
  assert.equal(preorderDepositRate(""), 0.5);
  assert.equal(preorderDepositRate("nope"), 0.5);
  assert.equal(preorderDepositRate("0"), 0.5);
  assert.equal(preorderDepositRate("0.3"), 0.3);
  const even = depositAndBalance({ merchandiseCents: 10000, shippingCents: 3000, proxyCents: 500, rate: 0.5 });
  assert.equal(even.depositHkd, 50);
  assert.equal(even.balanceHkd, 85);
  const odd = depositAndBalance({ merchandiseCents: 9900, shippingCents: 0, proxyCents: 0, rate: 0.5 });
  assert.equal(odd.depositHkd, 49.5);
  assert.equal(odd.balanceHkd, 49.5);
});

test("checkout charges the deposit now and keeps shipping on the balance", () => {
  const quoted = quoteCheckout({
    paymentMethod: "STRIPE",
    shippingMethod: "PREPAID",
    proxyFee: 0,
    depositRate: 0.5,
    lines: [
      {
        variantId: "v1",
        name: "Booster",
        condition: "Sealed",
        isFoil: false,
        unitPrice: 100,
        quantity: 2,
        stock: 0,
        designatedSale: false,
        isPreorder: true,
      },
    ],
  });
  assert.equal(quoted.ok, true);
  if (!quoted.ok) return;
  assert.equal(quoted.quote.kind, "PREORDER");
  assert.equal(quoted.quote.merchandiseHkd, 200);
  assert.equal(quoted.quote.chargeNowHkd, 100);
  assert.equal(quoted.quote.depositHkd, 100);
  assert.equal(quoted.quote.shippingFeeHkd, 30);
  assert.equal(quoted.quote.balanceHkd, 130);
  assert.deepEqual(quoted.quote.stripeManagedPayments, { enabled: false });
  assert.equal(quoted.quote.reserveStock, false);
});

test("allocation follows completed deposit time and refunds everyone from the first order that does not fit", () => {
  const plan = allocateByPaymentTime({
    availableQuantity: 3,
    orders: [
      { id: "late-small", quantity: 1, depositPaidAt: "2026-11-02T00:00:00.000Z", depositAmountHkd: 20, phase: "DEPOSIT_PAID" },
      { id: "early", quantity: 2, depositPaidAt: "2026-11-01T00:00:00.000Z", depositAmountHkd: 50, phase: "DEPOSIT_PAID" },
      { id: "middle-too-big", quantity: 2, depositPaidAt: "2026-11-01T06:00:00.000Z", depositAmountHkd: 80, phase: "DEPOSIT_PAID" },
      { id: "waiting", quantity: 1, depositPaidAt: "2026-11-01T01:00:00.000Z", depositAmountHkd: 10, phase: "DEPOSIT_UNPAID" },
    ],
  });
  assert.deepEqual(plan.allocatedIds, ["early"]);
  assert.deepEqual(plan.unallocated, [
    { id: "middle-too-big", refundHkd: 80 },
    { id: "late-small", refundHkd: 20 },
  ]);
  assert.equal(plan.unallocated.every((refund) => refund.refundHkd > 0), true);
});

test("equal payment times break ties by id, and a full allocation refunds nobody", () => {
  const plan = allocateByPaymentTime({
    availableQuantity: 2,
    orders: [
      { id: "b", quantity: 1, depositPaidAt: "2026-11-01T00:00:00.000Z", depositAmountHkd: 10, phase: "DEPOSIT_PAID" },
      { id: "a", quantity: 1, depositPaidAt: "2026-11-01T00:00:00.000Z", depositAmountHkd: 10, phase: "DEPOSIT_PAID" },
    ],
  });
  assert.deepEqual(plan.allocatedIds, ["a", "b"]);
  assert.deepEqual(plan.unallocated, []);
});

test("the balance can be paid for 14 days, then goes overdue without forfeiting yet", () => {
  const arrival = new Date("2026-11-01T00:00:00.000Z");
  const due = new Date(arrival.getTime() + BALANCE_WINDOW_MS);
  const order = { phase: "ARRIVED", balanceDueAt: due, balancePaidAt: null, lastContactAt: null, forfeitDueAt: new Date(arrival.getTime() + FORFEIT_WINDOW_MS) };
  assert.equal(canPayPreorderBalance(order, new Date(due.getTime() - 1)).ok, true);
  assert.equal(canPayPreorderBalance(order, due).ok, false);
  assert.equal(shouldMarkBalanceOverdue(order, due), true);
  assert.equal(shouldForfeitDeposit(order, due), false);
  assert.equal(shouldForfeitDeposit(order, new Date(order.forfeitDueAt.getTime() - 1)), false);
});

test("30 days with no contact forfeits the deposit, and contact or payment prevents it", () => {
  const arrival = new Date("2026-11-01T00:00:00.000Z");
  const forfeitDueAt = new Date(arrival.getTime() + FORFEIT_WINDOW_MS);
  const base = {
    phase: "BALANCE_OVERDUE" as const,
    balancePaidAt: null,
    lastContactAt: null,
    forfeitDueAt,
  };
  assert.equal(shouldForfeitDeposit(base, forfeitDueAt), true);
  assert.equal(shouldForfeitDeposit({ ...base, lastContactAt: new Date("2026-11-20T00:00:00.000Z") }, forfeitDueAt), false);
  assert.equal(shouldForfeitDeposit({ ...base, balancePaidAt: new Date("2026-11-10T00:00:00.000Z") }, forfeitDueAt), false);
  assert.equal(FORFEIT_WINDOW_MS / BALANCE_WINDOW_MS > 2, true);
});

test("arrival notice uses the store WhatsApp and a placeholder customer-service email", () => {
  const notice = buildArrivalNotice({
    orderId: "order-9",
    balanceDueAt: new Date("2026-11-15T04:00:00.000Z"),
    whatsappEnv: "",
    customerServiceEmail: "",
  });
  assert.equal(notice.whatsappDisplay, STORE_WHATSAPP_DISPLAY);
  assert.equal(notice.whatsappDisplay, "852 6609 4893");
  assert.equal(notice.whatsappHref, "https://wa.me/85266094893");
  assert.equal(notice.customerServiceEmail, CUSTOMER_SERVICE_EMAIL_PLACEHOLDER);
  assert.match(notice.body, /852 6609 4893/);
  assert.match(notice.body, /待 Boss 提供客服電郵/);
  assert.match(notice.body, /14 日/);
  assert.match(notice.body, /30 日/);
});

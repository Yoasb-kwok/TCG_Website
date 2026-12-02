import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { planStrictOutbound, trackedRemaining, type FifoLot } from "@/lib/inventory/fifo";
import {
  applyCancel,
  applyDeposit,
  applyReady,
  applySettle,
  applySpecialOrderUpdate,
  buildSpecialOrder,
  outstandingHkd,
  parseCancelBody,
  parseCreateBody,
  parseDepositBody,
  presentSpecialOrder,
  quoteSpecialOrder,
  readSpecialOrderDepositRate,
  type CreateDraft,
} from "./rules";

const NOW = new Date("2026-12-02T06:00:00.000Z");
let sequence = 0;

function nextId() {
  sequence += 1;
  return `id-${sequence}`;
}

function draft(overrides: Partial<CreateDraft> = {}): CreateDraft {
  return {
    customerName: "陳大文",
    customerPhone: "91234567",
    pokemonId: "PKM-1",
    email: "",
    userId: null,
    note: "要日版",
    items: [
      {
        variantId: "variant-1",
        name: "特典盒",
        sku: "BOX-1",
        quantity: 1,
        unitPrice: 200,
        lineTotalHkd: 200,
      },
    ],
    quote: {
      merchandiseHkd: 200,
      depositRate: null,
      depositHkd: 80,
      balanceHkd: 120,
    },
    ...overrides,
  };
}

function openOrder() {
  return buildSpecialOrder(draft(), { id: "order-1", now: NOW, nextId });
}

test("the special-order module does not borrow the website pre-order deposit rate", () => {
  const source = readFileSync(new URL("./rules.ts", import.meta.url), "utf8");
  assert.equal(source.includes("TEMPORARY_PREORDER_DEPOSIT_RATE"), false);
  assert.equal(source.includes("PREORDER_DEPOSIT_RATE"), false);
  assert.equal(readSpecialOrderDepositRate(undefined), null);
  assert.equal(readSpecialOrderDepositRate(""), null);
  assert.equal(readSpecialOrderDepositRate("0"), null);
  assert.equal(readSpecialOrderDepositRate("nope"), null);
  assert.equal(readSpecialOrderDepositRate("1.1"), null);
  assert.equal(readSpecialOrderDepositRate("1"), 1);
});

test("omitting the deposit does not assume a percentage", () => {
  const parsed = parseCreateBody(
    {
      customerName: "陳大文",
      items: [{ name: "特典盒", quantity: 1, unitPrice: 200 }],
    },
    null,
  );
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.equal(parsed.code, "DEPOSIT_UNSET");
});

test("an explicit deposit amount is stored with no rate, including zero", () => {
  const quoted = quoteSpecialOrder({
    items: [{ lineTotalHkd: 200 }],
    depositHkd: 80,
    configuredRate: null,
  });
  assert.equal(quoted.ok, true);
  if (!quoted.ok) return;
  assert.equal(quoted.quote.depositRate, null);
  assert.equal(quoted.quote.depositHkd, 80);
  assert.equal(quoted.quote.balanceHkd, 120);

  const zero = quoteSpecialOrder({
    items: [{ lineTotalHkd: 200 }],
    depositHkd: 0,
    configuredRate: 0.25,
  });
  assert.equal(zero.ok, true);
  if (!zero.ok) return;
  assert.equal(zero.quote.depositHkd, 0);
  assert.equal(zero.quote.balanceHkd, 200);
  assert.equal(zero.quote.depositRate, null);
});

test("a configured rate is used only when the request omits both the amount and a rate", () => {
  const quoted = quoteSpecialOrder({
    items: [{ lineTotalHkd: 200 }],
    configuredRate: 0.25,
  });
  assert.equal(quoted.ok, true);
  if (!quoted.ok) return;
  assert.equal(quoted.quote.depositRate, 0.25);
  assert.equal(quoted.quote.depositHkd, 50);
  assert.equal(quoted.quote.balanceHkd, 150);
});

test("deposit cannot exceed the merchandise total, and a rate must match the amount", () => {
  const high = quoteSpecialOrder({
    items: [{ lineTotalHkd: 200 }],
    depositHkd: 201,
    configuredRate: null,
  });
  assert.equal(high.ok, false);
  if (high.ok) return;
  assert.equal(high.code, "DEPOSIT_EXCEEDS_TOTAL");

  const mismatch = quoteSpecialOrder({
    items: [{ lineTotalHkd: 200 }],
    depositHkd: 80,
    depositRate: 0.25,
    configuredRate: null,
  });
  assert.equal(mismatch.ok, false);
  if (mismatch.ok) return;
  assert.equal(mismatch.code, "RATE_AMOUNT_MISMATCH");
});

test("happy path records the deposit, then the balance, and does not touch stock unless asked", () => {
  let order = openOrder();
  assert.equal(outstandingHkd(order), 200);
  assert.equal(presentSpecialOrder(order).kind, "POS_SPECIAL_ORDER");
  assert.equal(presentSpecialOrder(order).stockEffect, "NONE");

  const deposited = applyDeposit(order, { amountHkd: 80, method: "CASH", note: "現金訂金" }, NOW, nextId);
  assert.equal(deposited.ok, true);
  if (!deposited.ok) return;
  order = deposited.order;
  assert.equal(order.status, "DEPOSIT_HELD");
  assert.equal(order.depositPaidHkd, 80);
  assert.equal(outstandingHkd(order), 120);
  assert.equal(deposited.stockPlan, null);
  assert.equal(order.payments[0]?.purpose, "DEPOSIT");

  const ready = applyReady(order, {}, NOW);
  assert.equal(ready.ok, true);
  if (!ready.ok) return;
  order = ready.order;
  assert.equal(order.status, "READY");

  const settled = applySettle(
    order,
    { amountHkd: 120, method: "PAYME", allocateStock: false, allowUntracked: false, note: "" },
    NOW,
    nextId,
  );
  assert.equal(settled.ok, true);
  if (!settled.ok) return;
  order = settled.order;
  assert.equal(order.status, "SETTLED");
  assert.equal(order.balancePaidHkd, 120);
  assert.equal(order.allocateStock, false);
  assert.equal(settled.stockPlan, null);
  assert.equal(outstandingHkd(order), 0);
  assert.equal(presentSpecialOrder(order).stockEffect, "NONE");
  assert.equal(order.payments.length, 2);
  assert.equal("note" in presentSpecialOrder(order, "customer"), false);
});

test("settle can skip the ready step, and the wrong balance is rejected without changing status", () => {
  const deposited = applyDeposit(openOrder(), { amountHkd: 80, method: "FPS", note: "" }, NOW, nextId);
  assert.equal(deposited.ok, true);
  if (!deposited.ok) return;
  const wrong = applySettle(
    deposited.order,
    { amountHkd: 100, method: "CARD", allocateStock: false, allowUntracked: false, note: "" },
    NOW,
    nextId,
  );
  assert.equal(wrong.ok, false);
  if (wrong.ok) return;
  assert.equal(wrong.code, "AMOUNT_MISMATCH");
  assert.equal(deposited.order.status, "DEPOSIT_HELD");
});

test("illegal transitions and a second deposit are rejected", () => {
  const again = applyDeposit(
    { ...openOrder(), status: "DEPOSIT_HELD" },
    { amountHkd: 80, method: "CASH", note: "" },
    NOW,
    nextId,
  );
  assert.equal(again.ok, false);
  if (again.ok) return;
  assert.equal(again.code, "INVALID_STATUS");

  const early = applyReady(openOrder(), {}, NOW);
  assert.equal(early.ok, false);
  if (early.ok) return;
  assert.equal(early.code, "INVALID_STATUS");

  const settled = applySettle(
    openOrder(),
    { amountHkd: 120, method: "CASH", allocateStock: false, allowUntracked: false, note: "" },
    NOW,
    nextId,
  );
  assert.equal(settled.ok, false);
  if (settled.ok) return;
  assert.equal(settled.code, "INVALID_STATUS");
});

test("cancel before a deposit needs no refund, and cancel after a deposit requires an explicit amount", () => {
  const openCancel = applyCancel(openOrder(), { note: "打錯單" }, NOW);
  assert.equal(openCancel.ok, true);
  if (!openCancel.ok) return;
  assert.equal(openCancel.order.status, "CANCELLED");
  assert.equal(openCancel.order.depositRefundHkd, 0);

  const deposited = applyDeposit(openOrder(), { amountHkd: 80, method: "CASH", note: "" }, NOW, nextId);
  assert.equal(deposited.ok, true);
  if (!deposited.ok) return;
  const missing = applyCancel(deposited.order, { note: "" }, NOW);
  assert.equal(missing.ok, false);
  if (missing.ok) return;
  assert.equal(missing.code, "REFUND_REQUIRED");
  assert.equal(deposited.order.status, "DEPOSIT_HELD");

  const tooMuch = applyCancel(deposited.order, { depositRefundHkd: 81, note: "" }, NOW);
  assert.equal(tooMuch.ok, false);
  if (tooMuch.ok) return;
  assert.equal(tooMuch.code, "REFUND_EXCEEDS_DEPOSIT");

  const refunded = applyCancel(deposited.order, { depositRefundHkd: 80, note: "全退" }, NOW);
  assert.equal(refunded.ok, true);
  if (!refunded.ok) return;
  assert.equal(refunded.order.depositRefundHkd, 80);
  assert.equal(refunded.stockPlan, null);

  const after = applyCancel(refunded.order, { depositRefundHkd: 0, note: "" }, NOW);
  assert.equal(after.ok, false);
  if (after.ok) return;
  assert.equal(after.code, "INVALID_STATUS");
});

test("items and the deposit can change only while the order is still open", () => {
  const changed = applySpecialOrderUpdate(
    openOrder(),
    {
      hasDepositHkd: true,
      hasDepositRate: false,
      depositHkd: 50,
      items: [
        {
          variantId: "variant-1",
          name: "特典盒",
          sku: "BOX-1",
          quantity: 2,
          unitPrice: 200,
          lineTotalHkd: 400,
        },
      ],
    },
    NOW,
    nextId,
  );
  assert.equal(changed.ok, true);
  if (!changed.ok) return;
  assert.equal(changed.order.depositHkd, 50);
  assert.equal(changed.order.balanceHkd, 350);
  assert.equal(changed.order.depositRate, null);

  const deposited = applyDeposit(openOrder(), { amountHkd: 80, method: "CASH", note: "" }, NOW, nextId);
  assert.equal(deposited.ok, true);
  if (!deposited.ok) return;
  const blocked = applySpecialOrderUpdate(
    deposited.order,
    { hasDepositHkd: true, hasDepositRate: false, depositHkd: 10 },
    NOW,
    nextId,
  );
  assert.equal(blocked.ok, false);
  if (blocked.ok) return;
  assert.equal(blocked.code, "INVALID_STATUS");

  const phone = applySpecialOrderUpdate(
    deposited.order,
    { hasDepositHkd: false, hasDepositRate: false, customerPhone: "61111111" },
    NOW,
    nextId,
  );
  assert.equal(phone.ok, true);
  if (!phone.ok) return;
  assert.equal(phone.order.customerPhone, "61111111");
  assert.equal(phone.order.depositHkd, 80);
});

test("stock is allocated oldest-first only when settle asks for it, and free-text lines cannot deduct stock", () => {
  const deposited = applyDeposit(openOrder(), { amountHkd: 80, method: "CASH", note: "" }, NOW, nextId);
  assert.equal(deposited.ok, true);
  if (!deposited.ok) return;
  const freeText = applySettle(
    {
      ...deposited.order,
      items: deposited.order.items.map((item) => ({ ...item, variantId: null })),
    },
    { amountHkd: 120, method: "CASH", allocateStock: true, allowUntracked: false, note: "" },
    NOW,
    nextId,
  );
  assert.equal(freeText.ok, false);
  if (freeText.ok) return;
  assert.equal(freeText.code, "STOCK_VARIANT_REQUIRED");

  const settled = applySettle(
    deposited.order,
    { amountHkd: 120, method: "CASH", allocateStock: true, allowUntracked: false, note: "" },
    NOW,
    nextId,
  );
  assert.equal(settled.ok, true);
  if (!settled.ok) return;
  assert.deepEqual(settled.stockPlan, [{ variantId: "variant-1", quantity: 1 }]);
  assert.equal(presentSpecialOrder(settled.order).stockEffect, "ALLOCATED");

  const lots: FifoLot[] = [
    { id: "old", receivedAt: "2026-10-01T00:00:00.000Z", quantity: 1, remaining: 1, unitCost: 90 },
    { id: "new", receivedAt: "2026-12-01T00:00:00.000Z", quantity: 4, remaining: 4, unitCost: 100 },
  ];
  const outbound = planStrictOutbound({ stock: 5, lots, quantity: 1, allowUntracked: false });
  assert.equal(outbound.ok, true);
  if (!outbound.ok) return;
  assert.deepEqual(outbound.takes, [{ lotId: "old", quantity: 1 }]);
  assert.equal(outbound.stockAfter, 4);
  assert.equal(trackedRemaining(outbound.lotsAfter), 4);
});

test("create and cancel parsers reject a missing customer and a bad refund", () => {
  const created = parseCreateBody({ items: [{ name: "卡", quantity: 1, unitPrice: 10 }], depositHkd: 0 }, null);
  assert.equal(created.ok, false);
  if (created.ok) return;
  assert.equal(created.code, "CUSTOMER_NAME_REQUIRED");

  const empty = parseCreateBody({ customerName: "陳大文", items: [], depositHkd: 0 }, null);
  assert.equal(empty.ok, false);
  if (empty.ok) return;
  assert.equal(empty.code, "EMPTY_ITEMS");

  const tender = parseDepositBody({ amountHkd: 10, method: "STRIPE" });
  assert.equal(tender.ok, false);
  if (tender.ok) return;
  assert.equal(tender.code, "VALIDATION");

  const refund = parseCancelBody({ depositRefundHkd: -1 });
  assert.equal(refund.ok, false);
  if (refund.ok) return;
  assert.equal(refund.code, "VALIDATION");
});

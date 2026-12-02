import assert from "node:assert/strict";
import test from "node:test";
import {
  planDriftHeal,
  planInbound,
  planPosSaleStock,
  planPosVoidRestore,
  planStrictOutbound,
  sortLotsForFifo,
  trackedRemaining,
  type FifoLot,
} from "./fifo";

function lot(id: string, receivedAt: string, quantity: number, remaining = quantity, unitCost: number | null = 10): FifoLot {
  return { id, receivedAt, quantity, remaining, unitCost };
}

test("outbound takes the oldest receivedAt first, not the order the lots were inserted", () => {
  const lots = [
    lot("new", "2026-12-02T00:00:00.000Z", 5),
    lot("old", "2026-11-01T00:00:00.000Z", 4),
    lot("mid", "2026-11-15T00:00:00.000Z", 4),
  ];
  const plan = planStrictOutbound({ stock: 13, lots, quantity: 6, allowUntracked: false });
  assert.equal(plan.ok, true);
  if (!plan.ok) return;
  assert.deepEqual(plan.takes, [
    { lotId: "old", quantity: 4 },
    { lotId: "mid", quantity: 2 },
  ]);
  assert.equal(plan.untrackedQuantity, 0);
  assert.equal(plan.stockAfter, 7);
  assert.equal(trackedRemaining(plan.lotsAfter), 7);
  assert.equal(lots[0]?.remaining, 5);
});

test("equal received times break the tie by lot id", () => {
  const lots = [lot("b", "2026-11-01T00:00:00.000Z", 1), lot("a", "2026-11-01T00:00:00.000Z", 1)];
  assert.deepEqual(
    sortLotsForFifo(lots).map((item) => item.id),
    ["a", "b"],
  );
  const plan = planStrictOutbound({ stock: 2, lots, quantity: 1, allowUntracked: false });
  assert.equal(plan.ok, true);
  if (!plan.ok) return;
  assert.deepEqual(plan.takes, [{ lotId: "a", quantity: 1 }]);
});

test("empty lots are skipped and a shortfall is refused unless untracked stock is allowed", () => {
  const lots = [lot("gone", "2026-10-01T00:00:00.000Z", 4, 0), lot("left", "2026-12-01T00:00:00.000Z", 2, 1)];
  const refused = planStrictOutbound({ stock: 5, lots, quantity: 3, allowUntracked: false });
  assert.equal(refused.ok, false);
  if (refused.ok) return;
  assert.equal(refused.code, "INSUFFICIENT_LOTS");
  assert.equal(lots[1]?.remaining, 1);

  const allowed = planStrictOutbound({ stock: 5, lots, quantity: 3, allowUntracked: true });
  assert.equal(allowed.ok, true);
  if (!allowed.ok) return;
  assert.deepEqual(allowed.takes, [{ lotId: "left", quantity: 1 }]);
  assert.equal(allowed.untrackedQuantity, 2);
  assert.equal(allowed.stockAfter, 2);
  assert.equal(trackedRemaining(allowed.lotsAfter), 0);
});

test("strict outbound refuses to take more units than ProductVariant.stock", () => {
  const plan = planStrictOutbound({
    stock: 1,
    lots: [],
    quantity: 2,
    allowUntracked: true,
  });
  assert.equal(plan.ok, false);
  if (plan.ok) return;
  assert.equal(plan.code, "INSUFFICIENT_STOCK");
});

test("drift is healed from the oldest lot before the new outbound, without a second stock change", () => {
  const lots = [lot("old", "2026-10-01T00:00:00.000Z", 6), lot("new", "2026-12-01T00:00:00.000Z", 4)];
  assert.equal(trackedRemaining(lots), 10);
  const healed = planDriftHeal(lots, 8);
  assert.deepEqual(healed, [{ lotId: "old", quantity: 2 }]);

  const plan = planStrictOutbound({ stock: 8, lots, quantity: 1, allowUntracked: false });
  assert.equal(plan.ok, true);
  if (!plan.ok) return;
  assert.deepEqual(plan.heal, [{ lotId: "old", quantity: 2 }]);
  assert.deepEqual(plan.takes, [{ lotId: "old", quantity: 1 }]);
  assert.equal(plan.stockAfter, 7);
  assert.equal(trackedRemaining(plan.lotsAfter), 7);
  const old = plan.lotsAfter.find((item) => item.id === "old");
  const newer = plan.lotsAfter.find((item) => item.id === "new");
  assert.equal(old?.remaining, 3);
  assert.equal(newer?.remaining, 4);
});

test("a POS sale still clamps stock at zero and only consumes lots for units that left the shelf", () => {
  const plan = planPosSaleStock({
    stock: 2,
    lots: [lot("only", "2026-11-01T00:00:00.000Z", 2)],
    quantity: 5,
  });
  assert.equal(plan.ok, true);
  if (!plan.ok) return;
  assert.equal(plan.stockAfter, 0);
  assert.deepEqual(plan.takes, [{ lotId: "only", quantity: 2 }]);
  assert.equal(trackedRemaining(plan.lotsAfter), 0);
});

test("voiding a POS sale restores the same lots and adds the sold quantity back to stock", () => {
  const sold = planPosSaleStock({
    stock: 4,
    lots: [lot("old", "2026-10-01T00:00:00.000Z", 1), lot("new", "2026-12-01T00:00:00.000Z", 3)],
    quantity: 2,
  });
  assert.equal(sold.ok, true);
  if (!sold.ok) return;
  const restored = planPosVoidRestore({
    stock: sold.stockAfter,
    lots: sold.lotsAfter,
    restores: sold.takes,
    quantity: 2,
  });
  assert.equal(restored.stockAfter, 4);
  assert.equal(trackedRemaining(restored.lotsAfter), 4);
  assert.equal(restored.lotsAfter.find((item) => item.id === "old")?.remaining, 1);
  assert.equal(restored.lotsAfter.find((item) => item.id === "new")?.remaining, 3);
});

test("inbound lots either increase stock or must fit inside stock that is not yet tracked", () => {
  const opened = planInbound({
    stock: 5,
    lots: [],
    quantity: 3,
    adjustStock: false,
    lot: lot("open", "2026-01-01T00:00:00.000Z", 3, 3, null),
  });
  assert.equal(opened.ok, true);
  if (!opened.ok) return;
  assert.equal(opened.stockAfter, 5);
  assert.equal(trackedRemaining(opened.lotsAfter), 3);
  assert.equal(opened.lotsAfter[0]?.unitCost, null);

  const tooBig = planInbound({
    stock: 5,
    lots: opened.lotsAfter,
    quantity: 3,
    adjustStock: false,
    lot: lot("extra", "2026-02-01T00:00:00.000Z", 3),
  });
  assert.equal(tooBig.ok, false);
  if (tooBig.ok) return;
  assert.equal(tooBig.code, "LOTS_EXCEED_STOCK");

  const received = planInbound({
    stock: 5,
    lots: opened.lotsAfter,
    quantity: 2,
    adjustStock: true,
    lot: lot("receipt", "2026-03-01T00:00:00.000Z", 2, 2, 32),
  });
  assert.equal(received.ok, true);
  if (!received.ok) return;
  assert.equal(received.stockAfter, 7);
  assert.equal(trackedRemaining(received.lotsAfter), 5);
});

test("quantity must be a positive integer", () => {
  for (const quantity of [0, -1, 1.5]) {
    const plan = planStrictOutbound({ stock: 5, lots: [], quantity, allowUntracked: true });
    assert.equal(plan.ok, false);
    if (plan.ok) return;
    assert.equal(plan.code, "QUANTITY_INVALID");
  }
});

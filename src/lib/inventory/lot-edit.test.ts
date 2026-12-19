import assert from "node:assert/strict";
import test from "node:test";
import {
  deleteLotInDb,
  editLotInDb,
  parseLotEdit,
  planLotDelete,
  planLotEdit,
  type LotEditDb,
  type LotEditTx,
  type LotEditValues,
  type LotSourceKind,
} from "./lot-edit";

type Lot = {
  id: string;
  variantId: string;
  receivedAt: Date;
  quantity: number;
  remaining: number;
  unitCost: number | null;
  source: LotSourceKind;
  sourceId: string | null;
  note: string;
  lotCode: string | null;
  createdAt: Date;
};

type State = {
  variants: Map<string, { stock: number }>;
  lots: Map<string, Lot>;
  receipts: Map<string, { id: string; name: string; expenseId: string; quantity: number; unitCost: number; createdAt: Date }>;
  expenses: Map<string, { amount: number; createdAt: Date; note: string }>;
};

function clone(state: State): State {
  return {
    variants: new Map([...state.variants].map(([k, v]) => [k, { ...v }])),
    lots: new Map([...state.lots].map(([k, v]) => [k, { ...v }])),
    receipts: new Map([...state.receipts].map(([k, v]) => [k, { ...v }])),
    expenses: new Map([...state.expenses].map(([k, v]) => [k, { ...v }])),
  };
}

function notFound(): Error {
  return Object.assign(new Error("Record to update not found."), { code: "P2025" });
}

/** 記憶體版本的 Prisma 交易，失敗時整批還原。 */
function fakeDb(initial: State): { db: LotEditDb; state: () => State } {
  let state = initial;
  const tx: LotEditTx = {
    inventoryLot: {
      async findUnique({ where }) {
        const row = state.lots.get(where.id);
        return row ? { ...row } : null;
      },
      async update({ where, data }) {
        const row = state.lots.get(where.id);
        if (!row) throw notFound();
        Object.assign(row, data);
        return { ...row };
      },
      async delete({ where }) {
        if (!state.lots.delete(where.id)) throw notFound();
        return {};
      },
    },
    productVariant: {
      async findUnique({ where }) {
        const row = state.variants.get(where.id);
        return row ? { stock: row.stock } : null;
      },
      async updateMany({ where, data }) {
        const row = state.variants.get(where.id);
        if (!row || (where.stock && row.stock < where.stock.gte)) return { count: 0 };
        const next = data.stock;
        if (typeof next === "number") row.stock = next;
        else if ("increment" in next) row.stock += next.increment;
        else row.stock -= next.decrement;
        return { count: 1 };
      },
    },
    posReceipt: {
      async findUnique({ where }) {
        const row = state.receipts.get(where.id);
        return row ? { ...row } : null;
      },
      async update({ where, data }) {
        const row = state.receipts.get(where.id);
        if (!row) throw notFound();
        Object.assign(row, data);
        return {};
      },
      async delete({ where }) {
        if (!state.receipts.delete(where.id)) throw notFound();
        return {};
      },
    },
    posExpense: {
      async updateMany({ where, data }) {
        const row = state.expenses.get(where.id);
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      async deleteMany({ where }) {
        return { count: state.expenses.delete(where.id) ? 1 : 0 };
      },
    },
  };
  const db: LotEditDb = {
    async $transaction(run) {
      const before = clone(state);
      try {
        return await run(tx as never);
      } catch (error) {
        state = before;
        throw error;
      }
    },
  };
  return { db, state: () => state };
}

const T0 = new Date("2026-12-01T02:00:00.000Z");

function lot(patch: Partial<Lot> & Pick<Lot, "id">): Lot {
  return {
    variantId: "v1",
    receivedAt: T0,
    quantity: 10,
    remaining: 6,
    unitCost: 12,
    source: "ADJUSTMENT",
    sourceId: null,
    note: "",
    lotCode: null,
    createdAt: T0,
    ...patch,
  };
}

function seed(lots: Lot[], stock = 8): State {
  return {
    variants: new Map([["v1", { stock }]]),
    lots: new Map(lots.map((row) => [row.id, row])),
    receipts: new Map([
      ["r1", { id: "r1", name: "皮卡丘", expenseId: "e1", quantity: 10, unitCost: 12, createdAt: T0 }],
      ["r2", { id: "r2", name: "伊布", expenseId: "e2", quantity: 3, unitCost: 5, createdAt: T0 }],
    ]),
    expenses: new Map([
      ["e1", { amount: 120, createdAt: T0, note: "進貨 皮卡丘 × 10" }],
      ["e2", { amount: 15, createdAt: T0, note: "進貨 伊布 × 3" }],
    ]),
  };
}

function values(patch: Partial<LotEditValues> = {}): LotEditValues {
  return { qtyReceived: 10, qtyRemaining: 6, unitCost: 12, receivedAt: T0, note: "", ...patch };
}

test("parseLotEdit accepts integers, empty cost and an ISO time", () => {
  const parsed = parseLotEdit({
    qtyReceived: 5,
    qtyRemaining: "3",
    unitCost: "",
    receivedAt: "2026-12-19T09:30:00+08:00",
    note: "  期初  ",
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.value.qtyRemaining, 3);
  assert.equal(parsed.value.unitCost, null);
  assert.equal(parsed.value.receivedAt.toISOString(), "2026-12-19T01:30:00.000Z");
  assert.equal(parsed.value.note, "期初");
});

test("parseLotEdit rounds cost to cents", () => {
  const parsed = parseLotEdit({ qtyReceived: 1, qtyRemaining: 1, unitCost: 12.345, receivedAt: T0.toISOString() });
  assert.equal(parsed.ok && parsed.value.unitCost, 12.35);
});

test("parseLotEdit refuses bad quantities, cost and time with Chinese messages", () => {
  const base = { qtyReceived: 5, qtyRemaining: 3, unitCost: 1, receivedAt: T0.toISOString() };
  const cases: [Record<string, unknown>, string][] = [
    [{ ...base, qtyRemaining: 6 }, "REMAINING_EXCEEDS_RECEIVED"],
    [{ ...base, qtyReceived: -1 }, "QUANTITY_INVALID"],
    [{ ...base, qtyReceived: 1.5 }, "QUANTITY_INVALID"],
    [{ ...base, qtyRemaining: -2 }, "REMAINING_INVALID"],
    [{ ...base, unitCost: -3 }, "COST_INVALID"],
    [{ ...base, unitCost: "abc" }, "COST_INVALID"],
    [{ ...base, receivedAt: "not a date" }, "RECEIVED_AT_INVALID"],
    [{ ...base, receivedAt: "" }, "RECEIVED_AT_INVALID"],
  ];
  for (const [body, code] of cases) {
    const parsed = parseLotEdit(body);
    assert.equal(parsed.ok, false, code);
    if (parsed.ok) continue;
    assert.equal(parsed.code, code);
    assert.equal(parsed.status, 400);
    assert.match(parsed.error, /[\u4e00-\u9fff]/);
  }
  assert.equal(parseLotEdit(null).ok, false);
});

test("planLotEdit moves stock by the change in remaining", () => {
  const up = planLotEdit({ stock: 8, lot: { quantity: 10, remaining: 6, source: "ADJUSTMENT" }, next: { qtyReceived: 12, qtyRemaining: 9, unitCost: null } });
  assert.deepEqual(up, { ok: true, stockDelta: 3, stockAfter: 11 });
  const down = planLotEdit({ stock: 8, lot: { quantity: 10, remaining: 6, source: "OPENING" }, next: { qtyReceived: 10, qtyRemaining: 2, unitCost: null } });
  assert.deepEqual(down, { ok: true, stockDelta: -4, stockAfter: 4 });
});

test("planLotEdit refuses stock below zero and locked sources", () => {
  const negative = planLotEdit({ stock: 2, lot: { quantity: 10, remaining: 6, source: "ADJUSTMENT" }, next: { qtyReceived: 10, qtyRemaining: 0, unitCost: 1 } });
  assert.equal(negative.ok, false);
  if (!negative.ok) assert.equal(negative.code, "STOCK_NEGATIVE");
  const buyback = planLotEdit({ stock: 5, lot: { quantity: 2, remaining: 2, source: "BUYBACK" }, next: { qtyReceived: 3, qtyRemaining: 2, unitCost: 1 } });
  assert.equal(buyback.ok, false);
  const receipt = planLotEdit({ stock: 5, lot: { quantity: 2, remaining: 2, source: "RECEIPT" }, next: { qtyReceived: 2, qtyRemaining: 2, unitCost: null } });
  assert.equal(receipt.ok, false);
});

test("planLotDelete takes away only what is left, never below zero", () => {
  assert.deepEqual(planLotDelete({ stock: 8, lot: { remaining: 6, source: "RECEIPT" } }), { ok: true, stockDelta: -6, stockAfter: 2 });
  assert.deepEqual(planLotDelete({ stock: 8, lot: { remaining: 0, source: "ADJUSTMENT" } }), { ok: true, stockDelta: 0, stockAfter: 8 });
  assert.deepEqual(planLotDelete({ stock: 3, lot: { remaining: 6, source: "OPENING" } }), { ok: true, stockDelta: -3, stockAfter: 0 });
  assert.equal(planLotDelete({ stock: 3, lot: { remaining: 1, source: "BUYBACK" } }).ok, false);
});

test("editing cost, quantities and time updates the lot and syncs stock", async () => {
  const { db, state } = fakeDb(seed([lot({ id: "l1" })]));
  const when = new Date("2026-12-10T04:30:00.000Z");
  const result = await editLotInDb(db, "l1", values({ qtyReceived: 12, qtyRemaining: 9, unitCost: 15.5, receivedAt: when, note: "補貨" }));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.stockDelta, 3);
  assert.equal(result.stock, 11);
  assert.equal(result.lot.quantity, 12);
  assert.equal(result.lot.remaining, 9);
  assert.equal(result.lot.unitCost, 15.5);
  assert.equal(result.lot.receivedAt, when.toISOString());
  assert.equal(result.lot.note, "補貨");
  assert.equal(state().variants.get("v1")?.stock, 11);
});

test("lowering remaining lowers stock; cost-only edits leave stock alone", async () => {
  const { db, state } = fakeDb(seed([lot({ id: "l1" })]));
  const lower = await editLotInDb(db, "l1", values({ qtyRemaining: 1 }));
  assert.equal(lower.ok && lower.stock, 3);
  const costOnly = await editLotInDb(db, "l1", values({ qtyRemaining: 1, unitCost: null }));
  assert.equal(costOnly.ok && costOnly.stockDelta, 0);
  assert.equal(state().variants.get("v1")?.stock, 3);
  assert.equal(state().lots.get("l1")?.unitCost, null);
});

test("editing refuses a drop below zero stock and leaves everything untouched", async () => {
  const { db, state } = fakeDb(seed([lot({ id: "l1" })], 2));
  const result = await editLotInDb(db, "l1", values({ qtyRemaining: 0 }));
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 400);
  assert.equal(result.code, "STOCK_NEGATIVE");
  assert.equal(state().variants.get("v1")?.stock, 2);
  assert.equal(state().lots.get("l1")?.remaining, 6);
});

test("editing a missing lot returns 404", async () => {
  const { db } = fakeDb(seed([]));
  const result = await editLotInDb(db, "nope", values());
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 404);
});

test("editing a receipt lot keeps its own receipt and expense in step, not other receipts", async () => {
  const { db, state } = fakeDb(seed([lot({ id: "l1", source: "RECEIPT", sourceId: "r1" })]));
  const when = new Date("2026-12-05T01:00:00.000Z");
  const result = await editLotInDb(db, "l1", values({ qtyReceived: 8, qtyRemaining: 6, unitCost: 10, receivedAt: when }));
  assert.equal(result.ok && result.receiptId, "r1");
  const receipt = state().receipts.get("r1");
  assert.equal(receipt?.quantity, 8);
  assert.equal(receipt?.unitCost, 10);
  assert.equal(receipt?.createdAt.toISOString(), when.toISOString());
  assert.deepEqual(state().expenses.get("e1"), { amount: 80, createdAt: when, note: "進貨 皮卡丘 × 8" });
  assert.equal(state().receipts.get("r2")?.quantity, 3);
  assert.equal(state().expenses.get("e2")?.amount, 15);
});

test("deleting a lot with stock left reduces stock and removes its receipt", async () => {
  const { db, state } = fakeDb(seed([lot({ id: "l1", source: "RECEIPT", sourceId: "r1" }), lot({ id: "l2", remaining: 2 })]));
  const result = await deleteLotInDb(db, "l1");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.variantId, "v1");
  assert.equal(result.stockDelta, -6);
  assert.equal(result.stock, 2);
  assert.equal(result.receiptId, "r1");
  assert.equal(state().lots.has("l1"), false);
  assert.equal(state().lots.has("l2"), true);
  assert.equal(state().receipts.has("r1"), false);
  assert.equal(state().expenses.has("e1"), false);
  assert.equal(state().receipts.has("r2"), true);
});

test("deleting an empty lot keeps stock unchanged", async () => {
  const { db, state } = fakeDb(seed([lot({ id: "l1", remaining: 0 })]));
  const result = await deleteLotInDb(db, "l1");
  assert.equal(result.ok && result.stock, 8);
  assert.equal(result.ok && result.stockDelta, 0);
  assert.equal(state().lots.size, 0);
});

test("deleting a missing lot returns 404 and a buyback lot is refused", async () => {
  const { db, state } = fakeDb(seed([lot({ id: "b1", source: "BUYBACK", sourceId: "bb" })]));
  const missing = await deleteLotInDb(db, "nope");
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 404);
  const buyback = await deleteLotInDb(db, "b1");
  assert.equal(buyback.ok, false);
  if (!buyback.ok) assert.equal(buyback.status, 409);
  assert.equal(state().lots.has("b1"), true);
  assert.equal(state().variants.get("v1")?.stock, 8);
});

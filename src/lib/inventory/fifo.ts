/**
 * Outbound FIFO. Oldest receivedAt first, then id.
 * ProductVariant.stock stays the sellable count. Lots are the tracked slice of that count.
 * sum(remaining) may be lower than stock (legacy units with no lot). It must not stay higher
 * after a FIFO write: the excess is healed onto the oldest lots without changing stock.
 */

export type FifoLot = {
  id: string;
  receivedAt: string;
  quantity: number;
  remaining: number;
  unitCost: number | null;
};

export type LotTake = {
  lotId: string;
  quantity: number;
};

export type FifoFailure = {
  ok: false;
  status: number;
  code: "QUANTITY_INVALID" | "INSUFFICIENT_STOCK" | "INSUFFICIENT_LOTS" | "LOTS_EXCEED_STOCK";
  error: string;
};

export type OutboundPlan = {
  ok: true;
  heal: LotTake[];
  takes: LotTake[];
  untrackedQuantity: number;
  stockAfter: number;
  lotsAfter: FifoLot[];
};

export const DRIFT_HEAL_NOTE = "庫存少於批次剩餘，差額按最舊批次核銷（不改庫存數字）";

export function trackedRemaining(lots: readonly FifoLot[]): number {
  return lots.reduce((sum, lot) => sum + Math.max(0, lot.remaining), 0);
}

export function sortLotsForFifo<T extends { id: string; receivedAt: string; remaining: number }>(lots: readonly T[]): T[] {
  return lots
    .filter((lot) => lot.remaining > 0)
    .slice()
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id));
}

export function planFifoConsumption(
  lots: readonly FifoLot[],
  quantity: number,
): { ok: true; takes: LotTake[]; covered: number; shortfall: number } | FifoFailure {
  if (!Number.isInteger(quantity) || quantity < 1) {
    return { ok: false, status: 400, code: "QUANTITY_INVALID", error: "數量必須是 1 或以上的整數" };
  }
  const takes: LotTake[] = [];
  let need = quantity;
  for (const lot of sortLotsForFifo(lots)) {
    if (need === 0) break;
    const take = Math.min(lot.remaining, need);
    takes.push({ lotId: lot.id, quantity: take });
    need -= take;
  }
  return { ok: true, takes, covered: quantity - need, shortfall: need };
}

export function applyLotTakes(lots: readonly FifoLot[], takes: readonly LotTake[]): FifoLot[] {
  const byId = new Map<string, number>();
  for (const take of takes) {
    byId.set(take.lotId, (byId.get(take.lotId) ?? 0) + take.quantity);
  }
  return lots.map((lot) => {
    const take = byId.get(lot.id) ?? 0;
    return { ...lot, remaining: lot.remaining - take };
  });
}

export function planDriftHeal(lots: readonly FifoLot[], stock: number): LotTake[] {
  const excess = trackedRemaining(lots) - Math.max(0, stock);
  if (excess <= 0) return [];
  const plan = planFifoConsumption(lots, excess);
  if (!plan.ok || plan.shortfall > 0) return plan.ok ? plan.takes : [];
  return plan.takes;
}

function cloneLots(lots: readonly FifoLot[]): FifoLot[] {
  return lots.map((lot) => ({ ...lot }));
}

/**
 * Strict outbound used by the inventory API and by 落訂 settle when allocateStock is true.
 * Stock must cover the whole quantity. Lots are consumed oldest-first after drift is healed.
 * Short lots fail unless allowUntracked is true; the shortfall is then untracked stock.
 */
export function planStrictOutbound(input: {
  stock: number;
  lots: readonly FifoLot[];
  quantity: number;
  allowUntracked: boolean;
}): OutboundPlan | FifoFailure {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return { ok: false, status: 400, code: "QUANTITY_INVALID", error: "數量必須是 1 或以上的整數" };
  }
  const stock = Math.max(0, input.stock);
  if (stock < input.quantity) {
    return { ok: false, status: 409, code: "INSUFFICIENT_STOCK", error: `庫存不足（剩餘 ${stock}）` };
  }
  const heal = planDriftHeal(input.lots, stock);
  const healed = applyLotTakes(input.lots, heal);
  const consumption = planFifoConsumption(healed, input.quantity);
  if (!consumption.ok) return consumption;
  if (consumption.shortfall > 0 && !input.allowUntracked) {
    return {
      ok: false,
      status: 409,
      code: "INSUFFICIENT_LOTS",
      error: `批次不足以出庫（批次剩餘 ${consumption.covered}，還差 ${consumption.shortfall}）`,
    };
  }
  return {
    ok: true,
    heal,
    takes: consumption.takes,
    untrackedQuantity: consumption.shortfall,
    stockAfter: stock - input.quantity,
    lotsAfter: applyLotTakes(healed, consumption.takes),
  };
}

/**
 * Existing POS sales clamp stock at zero and still record the sale.
 * Lot consumption follows the units that actually left stock, oldest first.
 */
export function planPosSaleStock(input: {
  stock: number;
  lots: readonly FifoLot[];
  quantity: number;
}): OutboundPlan | FifoFailure {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return { ok: false, status: 400, code: "QUANTITY_INVALID", error: "數量必須是 1 或以上的整數" };
  }
  const stock = Math.max(0, input.stock);
  const dropped = Math.min(input.quantity, stock);
  const heal = planDriftHeal(input.lots, stock);
  const healed = applyLotTakes(input.lots, heal);
  if (dropped === 0) {
    return {
      ok: true,
      heal,
      takes: [],
      untrackedQuantity: 0,
      stockAfter: 0,
      lotsAfter: healed,
    };
  }
  const consumption = planFifoConsumption(healed, dropped);
  if (!consumption.ok) return consumption;
  return {
    ok: true,
    heal,
    takes: consumption.takes,
    untrackedQuantity: consumption.shortfall,
    stockAfter: stock - dropped,
    lotsAfter: applyLotTakes(healed, consumption.takes),
  };
}

/** Void puts the consumed units back on the same lots and adds the sale quantity back to stock. */
export function planPosVoidRestore(input: {
  stock: number;
  lots: readonly FifoLot[];
  restores: readonly LotTake[];
  quantity: number;
}): { stockAfter: number; lotsAfter: FifoLot[] } {
  const byId = new Map<string, number>();
  for (const take of input.restores) {
    byId.set(take.lotId, (byId.get(take.lotId) ?? 0) + take.quantity);
  }
  const lotsAfter = input.lots.map((lot) => {
    const restore = byId.get(lot.id) ?? 0;
    return { ...lot, remaining: Math.min(lot.quantity, lot.remaining + restore) };
  });
  return { stockAfter: Math.max(0, input.stock) + Math.max(0, input.quantity), lotsAfter };
}

export function planInbound(input: {
  stock: number;
  lots: readonly FifoLot[];
  quantity: number;
  adjustStock: boolean;
  lot: FifoLot;
}): { ok: true; stockAfter: number; lotsAfter: FifoLot[] } | FifoFailure {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return { ok: false, status: 400, code: "QUANTITY_INVALID", error: "數量必須是 1 或以上的整數" };
  }
  const stock = Math.max(0, input.stock);
  if (!input.adjustStock && trackedRemaining(input.lots) + input.quantity > stock) {
    return {
      ok: false,
      status: 409,
      code: "LOTS_EXCEED_STOCK",
      error: "批次剩餘加起來會超過現有庫存。請改為同時增加庫存，或先核對未入批次的數量。",
    };
  }
  const lot: FifoLot = {
    ...input.lot,
    quantity: input.quantity,
    remaining: input.quantity,
  };
  return {
    ok: true,
    stockAfter: input.adjustStock ? stock + input.quantity : stock,
    lotsAfter: [...cloneLots(input.lots), lot],
  };
}

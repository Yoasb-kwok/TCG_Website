import { centsToHkd, comingYearEndDate, hkdToCents, hktYear, yearEndCutoff } from "./money";

/**
 * Single tier. 1 point per HK$10 of eligible spend, rounded down.
 * Shipping, proxy fees, and designated-sale lines are not eligible.
 * Points are not redeemed at checkout. Boss has not set a HK$ rate for that.
 */
export const POINTS_PER_BLOCK = 1;
export const ELIGIBLE_HKD_PER_BLOCK = 10;
export const ELIGIBLE_CENTS_PER_BLOCK = ELIGIBLE_HKD_PER_BLOCK * 100;

export type SpendLine = {
  unitPrice: number;
  quantity: number;
  designatedSale: boolean;
};

export type SpendSummary = {
  merchandiseHkd: number;
  designatedSaleHkd: number;
  shippingFeeHkd: number;
  proxyFeeHkd: number;
  eligibleHkd: number;
  eligibleCents: number;
};

export type LedgerEntryType = "EARN" | "CLAWBACK" | "EXPIRE" | "ADJUST";

export type LedgerEntry = {
  id: string;
  userId: string;
  type: LedgerEntryType;
  delta: number;
  eligibleHkd?: number | null;
  orderId?: string | null;
  refundId?: string | null;
  note?: string | null;
  expiresOn?: string | null;
  idempotencyKey: string;
  createdAt: string;
};

export type PointsOrder = {
  id: string;
  userId: string | null;
  status: "PENDING" | "PAID" | "SHIPPED" | "COMPLETED" | "CANCELLED";
  kind: "STANDARD" | "PREORDER";
  preorderPhase: string | null;
  /** Standard: a payment has been recorded. Pre-order: the balance has been paid. */
  paid: boolean;
  lines: SpendLine[];
  shippingFee: number;
  proxyFee: number;
  refundedEligibleHkd: number;
};

export type PointsSnapshot = {
  balance: number;
  expiringPoints: number;
  expiresOn: string;
  timezone: "Asia/Hong_Kong";
  earnRule: {
    pointsPerBlock: 1;
    eligibleHkdPerBlock: 10;
    rounding: "floor";
  };
  redemptionEnabled: false;
  tier: "single";
};

type Lot = { orderId: string | null; remaining: number; createdAt: string };

function compareEntries(a: LedgerEntry, b: LedgerEntry): number {
  const time = a.createdAt.localeCompare(b.createdAt);
  if (time !== 0) return time;
  // Same timestamp: credits before debits, so a clawback cannot run before its earn.
  const polarity = (a.delta > 0 ? 0 : 1) - (b.delta > 0 ? 0 : 1);
  if (polarity !== 0) return polarity;
  return a.id.localeCompare(b.id);
}

function consumeFifo(lots: Lot[], amount: number) {
  let left = amount;
  for (const lot of lots) {
    if (left <= 0) break;
    if (lot.remaining <= 0) continue;
    const take = Math.min(lot.remaining, left);
    lot.remaining -= take;
    left -= take;
  }
}

function consumeOrder(lots: Lot[], orderId: string | null, amount: number) {
  let left = amount;
  for (const lot of lots) {
    if (left <= 0) break;
    if (lot.orderId !== orderId || lot.remaining <= 0) continue;
    const take = Math.min(lot.remaining, left);
    lot.remaining -= take;
    left -= take;
  }
}

/** Replay the append-only ledger. Balance cannot go below zero. */
export function replayLots(entries: LedgerEntry[], userId: string): Lot[] {
  const lots: Lot[] = [];
  const sorted = entries.filter((entry) => entry.userId === userId).sort(compareEntries);
  for (const entry of sorted) {
    if (entry.delta > 0 && (entry.type === "EARN" || entry.type === "ADJUST")) {
      lots.push({
        orderId: entry.orderId ?? null,
        remaining: entry.delta,
        createdAt: entry.createdAt,
      });
      continue;
    }
    if (entry.delta < 0 && entry.type === "CLAWBACK") {
      consumeOrder(lots, entry.orderId ?? null, -entry.delta);
      continue;
    }
    if (entry.delta < 0 && (entry.type === "EXPIRE" || entry.type === "ADJUST")) {
      consumeFifo(lots, -entry.delta);
    }
  }
  return lots;
}

export function balanceOf(entries: LedgerEntry[], userId: string): number {
  return replayLots(entries, userId).reduce((sum, lot) => sum + lot.remaining, 0);
}

export function orderLotRemaining(entries: LedgerEntry[], userId: string, orderId: string): number {
  return replayLots(entries, userId)
    .filter((lot) => lot.orderId === orderId)
    .reduce((sum, lot) => sum + lot.remaining, 0);
}

export function summarizeSpend(input: {
  lines: SpendLine[];
  shippingFee: number;
  proxyFee: number;
}): SpendSummary {
  let merchandiseCents = 0;
  let designatedCents = 0;
  for (const line of input.lines) {
    const quantity = Number.isInteger(line.quantity) && line.quantity > 0 ? line.quantity : 0;
    const cents = hkdToCents(line.unitPrice) * quantity;
    if (cents <= 0) continue;
    merchandiseCents += cents;
    if (line.designatedSale) designatedCents += cents;
  }
  const eligibleCents = Math.max(0, merchandiseCents - designatedCents);
  return {
    merchandiseHkd: centsToHkd(merchandiseCents),
    designatedSaleHkd: centsToHkd(designatedCents),
    shippingFeeHkd: centsToHkd(hkdToCents(input.shippingFee)),
    proxyFeeHkd: centsToHkd(hkdToCents(input.proxyFee)),
    eligibleHkd: centsToHkd(eligibleCents),
    eligibleCents,
  };
}

export function merchandiseRefundAmount(
  lines: { id: string; unitPrice: number; quantity: number; designatedSale: boolean }[],
  requested: { orderItemId: string; quantity: number }[],
): { ok: true; amountHkd: number; eligibleHkd: number } | { ok: false; error: string } {
  if (requested.length === 0) return { ok: false, error: "請選擇退款商品" };
  let amountCents = 0;
  let eligibleCents = 0;
  for (const request of requested) {
    if (!Number.isInteger(request.quantity) || request.quantity < 1) {
      return { ok: false, error: "退款數量不正確" };
    }
    const line = lines.find((item) => item.id === request.orderItemId);
    if (!line) return { ok: false, error: "找不到退款商品" };
    if (request.quantity > line.quantity) return { ok: false, error: "退款數量超過訂單" };
    const cents = hkdToCents(line.unitPrice) * request.quantity;
    amountCents += cents;
    if (!line.designatedSale) eligibleCents += cents;
  }
  return {
    ok: true,
    amountHkd: centsToHkd(amountCents),
    eligibleHkd: centsToHkd(eligibleCents),
  };
}

/** floor(eligible HKD / 10). HK$9.99 earns 0. HK$10 earns 1. HK$25 earns 2. */
export function pointsForEligibleCents(eligibleCents: number): number {
  if (!Number.isFinite(eligibleCents) || eligibleCents <= 0) return 0;
  return Math.floor(eligibleCents / ELIGIBLE_CENTS_PER_BLOCK) * POINTS_PER_BLOCK;
}

export function pointsForEligibleHkd(eligibleHkd: number): number {
  return pointsForEligibleCents(hkdToCents(eligibleHkd));
}

function remainingEligibleCents(order: Pick<PointsOrder, "lines" | "shippingFee" | "proxyFee" | "refundedEligibleHkd">): number {
  const original = summarizeSpend(order).eligibleCents;
  return Math.max(0, original - hkdToCents(order.refundedEligibleHkd));
}

/**
 * Earn only when the order is complete (pickup / receipt) and paid.
 * Pre-order `paid` means the balance is paid, not merely the deposit.
 */
export function planEarnOnComplete(input: {
  order: PointsOrder;
  entries: LedgerEntry[];
  entryId: string;
  now: Date;
}): { entry: LedgerEntry | null; reason: string; points: number } {
  const { order, entries, now } = input;
  if (order.status !== "COMPLETED") return { entry: null, reason: "not_complete", points: 0 };
  if (!order.paid) return { entry: null, reason: "unpaid", points: 0 };
  if (order.kind === "PREORDER" && order.preorderPhase !== "COMPLETED" && order.preorderPhase !== "BALANCE_PAID") {
    return { entry: null, reason: "preorder_not_ready", points: 0 };
  }
  if (!order.userId) return { entry: null, reason: "guest", points: 0 };
  if (entries.some((entry) => entry.type === "EARN" && entry.orderId === order.id)) {
    return { entry: null, reason: "already_earned", points: 0 };
  }
  const eligibleCents = remainingEligibleCents(order);
  const points = pointsForEligibleCents(eligibleCents);
  if (points <= 0) return { entry: null, reason: "zero", points: 0 };
  const year = hktYear(now);
  return {
    points,
    reason: "earned",
    entry: {
      id: input.entryId,
      userId: order.userId,
      type: "EARN",
      delta: points,
      eligibleHkd: centsToHkd(eligibleCents),
      orderId: order.id,
      note: `floor(${centsToHkd(eligibleCents)} / ${ELIGIBLE_HKD_PER_BLOCK})`,
      expiresOn: `${year}-12-31`,
      idempotencyKey: `earn:${order.id}`,
      createdAt: now.toISOString(),
    },
  };
}

/**
 * Claw back points that the refunded eligible spend no longer supports.
 * floor(remaining eligible / 10) is what the order may still keep.
 * Never reduces the balance below zero and never consumes another order's lots.
 * Shortfall is recorded, not carried as debt.
 */
export function planClawback(input: {
  order: PointsOrder;
  refundEligibleHkd: number;
  entries: LedgerEntry[];
  refundId: string;
  entryId: string;
  now: Date;
}): {
  requested: number;
  applied: number;
  shortfall: number;
  debt: false;
  entry: LedgerEntry | null;
  reason: string;
  eligibleHkd: number;
} {
  const { order, entries } = input;
  const originalCents = summarizeSpend(order).eligibleCents;
  const alreadyCents = hkdToCents(order.refundedEligibleHkd);
  const requestedCents = Math.max(0, hkdToCents(input.refundEligibleHkd));
  const consumableCents = Math.max(0, Math.min(requestedCents, originalCents - alreadyCents));
  const remainingCents = Math.max(0, originalCents - alreadyCents - consumableCents);
  const earned = entries
    .filter((entry) => entry.type === "EARN" && entry.orderId === order.id && entry.userId === order.userId)
    .reduce((sum, entry) => sum + Math.max(0, entry.delta), 0);
  const alreadyClawed = entries
    .filter((entry) => entry.type === "CLAWBACK" && entry.orderId === order.id)
    .reduce((sum, entry) => sum + Math.max(0, -entry.delta), 0);
  const targetRetain = Math.min(earned, pointsForEligibleCents(remainingCents));
  const requested = Math.max(0, earned - targetRetain - alreadyClawed);
  const live = order.userId ? orderLotRemaining(entries, order.userId, order.id) : 0;
  const applied = Math.min(requested, live);
  const shortfall = requested - applied;
  const base = {
    requested,
    applied,
    shortfall,
    debt: false as const,
    eligibleHkd: centsToHkd(consumableCents),
  };
  if (!order.userId || earned === 0) {
    return { ...base, entry: null, reason: "not_earned" };
  }
  if (applied <= 0) {
    return {
      ...base,
      entry: null,
      reason: shortfall > 0 ? "nothing_left_no_debt" : "nothing_to_claw",
    };
  }
  return {
    ...base,
    reason: shortfall > 0 ? "partial_no_debt" : "clawed",
    entry: {
      id: input.entryId,
      userId: order.userId,
      type: "CLAWBACK",
      delta: -applied,
      eligibleHkd: centsToHkd(consumableCents),
      orderId: order.id,
      refundId: input.refundId,
      note:
        shortfall > 0
          ? `clawback ${applied}; shortfall ${shortfall} not collected (no debt)`
          : `clawback ${applied}`,
      idempotencyKey: `clawback:${input.refundId}`,
      createdAt: input.now.toISOString(),
    },
  };
}

export function planAdjust(input: {
  userId: string;
  entries: LedgerEntry[];
  delta: number;
  entryId: string;
  idempotencyKey: string;
  note: string;
  now: Date;
}): { entry: LedgerEntry | null; applied: number; shortfall: number; debt: false; reason: string } {
  if (!Number.isInteger(input.delta) || input.delta === 0) {
    return { entry: null, applied: 0, shortfall: 0, debt: false, reason: "zero" };
  }
  const balance = balanceOf(input.entries, input.userId);
  if (input.delta > 0) {
    return {
      applied: input.delta,
      shortfall: 0,
      debt: false,
      reason: "adjusted",
      entry: {
        id: input.entryId,
        userId: input.userId,
        type: "ADJUST",
        delta: input.delta,
        note: input.note,
        idempotencyKey: input.idempotencyKey,
        createdAt: input.now.toISOString(),
        expiresOn: `${hktYear(input.now)}-12-31`,
      },
    };
  }
  const applied = Math.max(input.delta, -balance);
  const shortfall = -input.delta + applied;
  if (applied === 0) {
    return { entry: null, applied: 0, shortfall, debt: false, reason: "nothing_left_no_debt" };
  }
  return {
    applied,
    shortfall,
    debt: false,
    reason: shortfall > 0 ? "partial_no_debt" : "adjusted",
    entry: {
      id: input.entryId,
      userId: input.userId,
      type: "ADJUST",
      delta: applied,
      note: input.note,
      idempotencyKey: input.idempotencyKey,
      createdAt: input.now.toISOString(),
    },
  };
}

/** Wipe unused points from lots created on or before that year's 31 Dec 23:59:59.999 HKT. */
export function planExpiry(input: {
  userId: string;
  entries: LedgerEntry[];
  year: number;
  entryId: string;
  now: Date;
}): { entry: LedgerEntry | null; points: number; reason: string } {
  const cutoff = yearEndCutoff(input.year);
  if (input.now.getTime() < cutoff.getTime()) {
    return { entry: null, points: 0, reason: "too_early" };
  }
  const key = `expire:${input.userId}:${input.year}`;
  if (input.entries.some((entry) => entry.idempotencyKey === key)) {
    return { entry: null, points: 0, reason: "already_expired" };
  }
  const points = replayLots(input.entries, input.userId)
    .filter((lot) => lot.remaining > 0 && Date.parse(lot.createdAt) <= cutoff.getTime())
    .reduce((sum, lot) => sum + lot.remaining, 0);
  if (points <= 0) return { entry: null, points: 0, reason: "nothing_to_expire" };
  return {
    points,
    reason: "expired",
    entry: {
      id: input.entryId,
      userId: input.userId,
      type: "EXPIRE",
      delta: -points,
      note: `unused points expire ${input.year}-12-31 Asia/Hong_Kong`,
      idempotencyKey: key,
      createdAt: input.now.toISOString(),
    },
  };
}

/**
 * The programme zeroes every unused point on 31 Dec, so the amount expiring
 * on the coming year-end is the whole current balance.
 */
export function pointsSnapshot(entries: LedgerEntry[], userId: string, now: Date): PointsSnapshot {
  const balance = balanceOf(entries, userId);
  return {
    balance,
    expiringPoints: balance,
    expiresOn: comingYearEndDate(now),
    timezone: "Asia/Hong_Kong",
    earnRule: {
      pointsPerBlock: POINTS_PER_BLOCK,
      eligibleHkdPerBlock: ELIGIBLE_HKD_PER_BLOCK,
      rounding: "floor",
    },
    redemptionEnabled: false,
    tier: "single",
  };
}

export function authorizeOwnPoints(
  session: { user?: { id?: string | null } | null } | null | undefined,
  requestedUserId: string | null | undefined,
): { ok: true; userId: string } | { ok: false; status: 401 | 403; error: string } {
  const userId = session?.user?.id;
  if (!userId) return { ok: false, status: 401, error: "請先登入" };
  const requested = requestedUserId?.trim() ?? "";
  if (requested && requested !== userId) {
    return { ok: false, status: 403, error: "只能查閱自己的積分" };
  }
  return { ok: true, userId };
}

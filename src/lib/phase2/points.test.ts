import assert from "node:assert/strict";
import test from "node:test";
import { comingYearEndDate, yearEndCutoff } from "./money";
import {
  authorizeOwnPoints,
  balanceOf,
  planAdjust,
  planClawback,
  planEarnOnComplete,
  planExpiry,
  pointsForEligibleHkd,
  pointsSnapshot,
  summarizeSpend,
  type LedgerEntry,
  type PointsOrder,
} from "./points";

const userId = "user-1";

function order(overrides: Partial<PointsOrder> = {}): PointsOrder {
  return {
    id: "order-1",
    userId,
    status: "COMPLETED",
    kind: "STANDARD",
    preorderPhase: null,
    paid: true,
    lines: [{ unitPrice: 100, quantity: 1, designatedSale: false }],
    shippingFee: 0,
    proxyFee: 0,
    refundedEligibleHkd: 0,
    ...overrides,
  };
}

function earn(points: number, createdAt: string, orderId = "order-1"): LedgerEntry {
  return {
    id: `earn-${orderId}-${createdAt}`,
    userId,
    type: "EARN",
    delta: points,
    orderId,
    eligibleHkd: points * 10,
    idempotencyKey: `earn:${orderId}`,
    createdAt,
  };
}

test("points use floor of eligible HKD divided by 10", () => {
  assert.equal(pointsForEligibleHkd(0), 0);
  assert.equal(pointsForEligibleHkd(9.99), 0);
  assert.equal(pointsForEligibleHkd(10), 1);
  assert.equal(pointsForEligibleHkd(19.99), 1);
  assert.equal(pointsForEligibleHkd(25), 2);
  assert.equal(pointsForEligibleHkd(100), 10);
});

test("eligible spend excludes shipping, proxy fees, and designated sale items", () => {
  const spend = summarizeSpend({
    lines: [
      { unitPrice: 100, quantity: 1, designatedSale: false },
      { unitPrice: 40, quantity: 1, designatedSale: true },
    ],
    shippingFee: 30,
    proxyFee: 15,
  });
  assert.equal(spend.merchandiseHkd, 140);
  assert.equal(spend.designatedSaleHkd, 40);
  assert.equal(spend.shippingFeeHkd, 30);
  assert.equal(spend.proxyFeeHkd, 15);
  assert.equal(spend.eligibleHkd, 100);
  assert.equal(pointsForEligibleHkd(spend.eligibleHkd), 10);
});

test("points accrue only when a paid order is complete", () => {
  const now = new Date("2026-11-02T04:00:00.000Z");
  for (const status of ["PENDING", "PAID", "SHIPPED", "CANCELLED"] as const) {
    const plan = planEarnOnComplete({
      order: order({ status, paid: status === "PAID" || status === "SHIPPED" }),
      entries: [],
      entryId: "e1",
      now,
    });
    assert.equal(plan.entry, null);
    assert.equal(plan.reason, "not_complete");
  }
  const unpaid = planEarnOnComplete({
    order: order({ status: "COMPLETED", paid: false }),
    entries: [],
    entryId: "e2",
    now,
  });
  assert.equal(unpaid.reason, "unpaid");
  const earned = planEarnOnComplete({
    order: order(),
    entries: [],
    entryId: "e3",
    now,
  });
  assert.equal(earned.points, 10);
  assert.equal(earned.entry?.delta, 10);
  assert.equal(earned.entry?.type, "EARN");
  assert.equal(earned.entry?.idempotencyKey, "earn:order-1");
});

test("a refund before completion reduces the later earn instead of creating debt", () => {
  const now = new Date("2026-11-02T04:00:00.000Z");
  const early = planClawback({
    order: order({ status: "PAID" }),
    refundEligibleHkd: 40,
    entries: [],
    refundId: "refund-1",
    entryId: "c1",
    now,
  });
  assert.equal(early.entry, null);
  assert.equal(early.reason, "not_earned");
  const earned = planEarnOnComplete({
    order: order({ refundedEligibleHkd: 40 }),
    entries: [],
    entryId: "e1",
    now,
  });
  assert.equal(earned.points, 6);
});

test("partial refunds claw back down to floor of the remaining eligible spend", () => {
  const now = new Date("2026-11-03T04:00:00.000Z");
  const firstEarn = earn(10, "2026-11-02T04:00:00.000Z");
  const first = planClawback({
    order: order(),
    refundEligibleHkd: 40,
    entries: [firstEarn],
    refundId: "refund-1",
    entryId: "c1",
    now,
  });
  assert.equal(first.requested, 4);
  assert.equal(first.applied, 4);
  assert.equal(first.shortfall, 0);
  assert.equal(first.debt, false);
  assert.equal(first.entry?.delta, -4);
  const second = planClawback({
    order: order({ refundedEligibleHkd: 40 }),
    refundEligibleHkd: 60,
    entries: [firstEarn, first.entry!],
    refundId: "refund-2",
    entryId: "c2",
    now,
  });
  assert.equal(second.applied, 6);
  assert.equal(balanceOf([firstEarn, first.entry!, second.entry!], userId), 0);
});

test("HK$25 earns 2, and refunding HK$10 leaves floor(15/10)", () => {
  const now = new Date("2026-11-03T04:00:00.000Z");
  const priced = order({ lines: [{ unitPrice: 25, quantity: 1, designatedSale: false }] });
  const earned = planEarnOnComplete({ order: priced, entries: [], entryId: "e1", now });
  assert.equal(earned.points, 2);
  const claw = planClawback({
    order: priced,
    refundEligibleHkd: 10,
    entries: [earned.entry!],
    refundId: "refund-1",
    entryId: "c1",
    now,
  });
  assert.equal(claw.applied, 1);
  assert.equal(balanceOf([earned.entry!, claw.entry!], userId), 1);
});

test("31 Dec expiry wipes unused points and does not touch the next year", () => {
  const earned = earn(10, "2026-11-02T04:00:00.000Z");
  const before = planExpiry({
    userId,
    entries: [earned],
    year: 2026,
    entryId: "x1",
    now: new Date(yearEndCutoff(2026).getTime() - 1),
  });
  assert.equal(before.reason, "too_early");
  const expired = planExpiry({
    userId,
    entries: [earned],
    year: 2026,
    entryId: "x2",
    now: yearEndCutoff(2026),
  });
  assert.equal(expired.points, 10);
  assert.equal(expired.entry?.delta, -10);
  assert.equal(balanceOf([earned, expired.entry!], userId), 0);
  const again = planExpiry({
    userId,
    entries: [earned, expired.entry!],
    year: 2026,
    entryId: "x3",
    now: new Date("2027-01-01T00:00:00.000Z"),
  });
  assert.equal(again.reason, "already_expired");
  const nextYear = earn(3, "2027-01-02T02:00:00.000Z", "order-2");
  nextYear.idempotencyKey = "earn:order-2";
  const stillThere = planExpiry({
    userId,
    entries: [earned, expired.entry!, nextYear],
    year: 2026,
    entryId: "x4",
    now: new Date("2027-06-01T00:00:00.000Z"),
  });
  assert.equal(stillThere.reason, "already_expired");
  assert.equal(balanceOf([earned, expired.entry!, nextYear], userId), 3);
  assert.equal(pointsSnapshot([earned, expired.entry!, nextYear], userId, new Date("2027-06-01T00:00:00.000Z")).expiresOn, "2027-12-31");
  assert.equal(comingYearEndDate(new Date("2026-06-01T00:00:00.000Z")), "2026-12-31");
});

test("a refund after expiry claws nothing and does not create debt or take newer points", () => {
  const oldEarn = earn(10, "2026-11-02T04:00:00.000Z");
  const expired = planExpiry({
    userId,
    entries: [oldEarn],
    year: 2026,
    entryId: "x1",
    now: yearEndCutoff(2026),
  }).entry!;
  const newer = earn(4, "2027-01-02T02:00:00.000Z", "order-2");
  newer.idempotencyKey = "earn:order-2";
  const entries = [oldEarn, expired, newer];
  const claw = planClawback({
    order: order(),
    refundEligibleHkd: 100,
    entries,
    refundId: "refund-late",
    entryId: "c1",
    now: new Date("2027-02-01T00:00:00.000Z"),
  });
  assert.equal(claw.requested, 10);
  assert.equal(claw.applied, 0);
  assert.equal(claw.shortfall, 10);
  assert.equal(claw.debt, false);
  assert.equal(claw.entry, null);
  assert.equal(claw.reason, "nothing_left_no_debt");
  assert.equal(balanceOf(entries, userId), 4);
});

test("an admin adjustment cannot push the balance below zero", () => {
  const plan = planAdjust({
    userId,
    entries: [earn(2, "2026-11-02T04:00:00.000Z")],
    delta: -5,
    entryId: "a1",
    idempotencyKey: "adjust:1",
    note: "後台設定積分",
    now: new Date("2026-11-03T00:00:00.000Z"),
  });
  assert.equal(plan.applied, -2);
  assert.equal(plan.shortfall, 3);
  assert.equal(plan.debt, false);
  assert.equal(balanceOf([earn(2, "2026-11-02T04:00:00.000Z"), plan.entry!], userId), 0);
});

test("the balance snapshot shows the whole balance expiring on the coming 31 Dec", () => {
  const snapshot = pointsSnapshot([earn(10, "2026-11-02T04:00:00.000Z")], userId, new Date("2026-11-02T04:00:00.000Z"));
  assert.equal(snapshot.balance, 10);
  assert.equal(snapshot.expiringPoints, 10);
  assert.equal(snapshot.expiresOn, "2026-12-31");
  assert.equal(snapshot.timezone, "Asia/Hong_Kong");
  assert.equal(snapshot.tier, "single");
  assert.equal(snapshot.redemptionEnabled, false);
  assert.deepEqual(snapshot.earnRule, { pointsPerBlock: 1, eligibleHkdPerBlock: 10, rounding: "floor" });
});

test("the balance API only authorizes the signed-in user", () => {
  assert.deepEqual(authorizeOwnPoints(null, null), { ok: false, status: 401, error: "請先登入" });
  assert.deepEqual(authorizeOwnPoints({ user: {} }, null), { ok: false, status: 401, error: "請先登入" });
  assert.deepEqual(authorizeOwnPoints({ user: { id: userId } }, null), { ok: true, userId });
  assert.deepEqual(authorizeOwnPoints({ user: { id: userId } }, "  "), { ok: true, userId });
  assert.deepEqual(authorizeOwnPoints({ user: { id: userId } }, userId), { ok: true, userId });
  assert.deepEqual(authorizeOwnPoints({ user: { id: userId } }, "someone-else"), {
    ok: false,
    status: 403,
    error: "只能查閱自己的積分",
  });
});

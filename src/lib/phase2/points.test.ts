import assert from "node:assert/strict";
import test from "node:test";
import { comingYearEndDate, yearEndCutoff } from "./money";
import {
  authorizeOwnPoints,
  balanceOf,
  closedCustomerPoints,
  customerPointsResponse,
  customerRedemptionGate,
  inferEarnBlockHkd,
  ledgerClawbackForRefund,
  lifetimeEligibleSpendHkd,
  membershipPointsOpen,
  planAdjust,
  planClawback,
  planEarnOnComplete,
  planExpiry,
  planRedeem,
  pointsForEligibleHkd,
  pointsSnapshot,
  quoteRedemption,
  summarizeSpend,
  type LedgerEntry,
  type PointsOrder,
} from "./points";
import { accruePointsForCompletedOrder } from "./store";
import { resolveMembershipTier, UNSET_TIER_THRESHOLDS } from "./tier-settings";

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

test("points use floor of eligible HKD divided by 100", () => {
  assert.equal(pointsForEligibleHkd(0), 0);
  assert.equal(pointsForEligibleHkd(99.99), 0);
  assert.equal(pointsForEligibleHkd(100), 1);
  assert.equal(pointsForEligibleHkd(199.99), 1);
  assert.equal(pointsForEligibleHkd(250), 2);
  assert.equal(pointsForEligibleHkd(1000), 10);
  assert.equal(pointsForEligibleHkd(10), 0);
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
  assert.equal(pointsForEligibleHkd(spend.eligibleHkd), 1);
});

test("points accrue only when a paid order is complete", () => {
  const now = new Date("2026-11-02T04:00:00.000Z");
  for (const status of ["PENDING", "PAID", "SHIPPED", "CANCELLED"] as const) {
    const plan = planEarnOnComplete({
      order: order({ status, paid: status === "PAID" || status === "SHIPPED" }),
      entries: [],
      entryId: "e1",
      now,
      pointsOpen: true,
    });
    assert.equal(plan.entry, null);
    assert.equal(plan.reason, "not_complete");
  }
  const unpaid = planEarnOnComplete({
    order: order({ status: "COMPLETED", paid: false }),
    entries: [],
    entryId: "e2",
    now,
    pointsOpen: true,
  });
  assert.equal(unpaid.reason, "unpaid");
  const earned = planEarnOnComplete({
    order: order(),
    entries: [],
    entryId: "e3",
    now,
    pointsOpen: true,
  });
  assert.equal(earned.points, 1);
  assert.equal(earned.entry?.delta, 1);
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
    order: order({
      lines: [{ unitPrice: 1000, quantity: 1, designatedSale: false }],
      refundedEligibleHkd: 400,
    }),
    entries: [],
    entryId: "e1",
    now,
    pointsOpen: true,
  });
  assert.equal(earned.points, 6);
});

test("a Phase 2 earn of 1 per HK$10 is not rewritten, and its clawback stays on that block", () => {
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
  assert.equal(firstEarn.delta, 10);
  assert.equal(firstEarn.eligibleHkd, 100);
  assert.equal(inferEarnBlockHkd(firstEarn), 10);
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

test("HK$250 earns 2, and refunding HK$100 leaves floor(150/100)", () => {
  const now = new Date("2026-11-03T04:00:00.000Z");
  const priced = order({ lines: [{ unitPrice: 250, quantity: 1, designatedSale: false }] });
  const earned = planEarnOnComplete({ order: priced, entries: [], entryId: "e1", now, pointsOpen: true });
  assert.equal(earned.points, 2);
  assert.equal(earned.entry?.note, "floor(250 / 100)");
  const before = structuredClone(earned.entry);
  const claw = planClawback({
    order: priced,
    refundEligibleHkd: 100,
    entries: [earned.entry!],
    refundId: "refund-1",
    entryId: "c1",
    now,
  });
  assert.equal(claw.applied, 1);
  assert.equal(balanceOf([earned.entry!, claw.entry!], userId), 1);
  assert.deepEqual(earned.entry, before);
  assert.equal(inferEarnBlockHkd(earned.entry!), 100);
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
  assert.equal(snapshot.tier, null);
  assert.equal(snapshot.tiersApply, false);
  assert.equal(snapshot.redemptionEnabled, false);
  assert.deepEqual(snapshot.redemption, { hkdPerPoint: 1, enabled: false });
  assert.deepEqual(snapshot.earnRule, { pointsPerBlock: 1, eligibleHkdPerBlock: 100, rounding: "floor" });
  assert.equal(snapshot.balance, 10);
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

test("the programme is closed unless MEMBERSHIP_POINTS_OPEN is exactly 1", () => {
  assert.equal(membershipPointsOpen(undefined), false);
  assert.equal(membershipPointsOpen(""), false);
  assert.equal(membershipPointsOpen("true"), false);
  assert.equal(membershipPointsOpen("0"), false);
  assert.equal(membershipPointsOpen("1"), true);
  assert.equal(membershipPointsOpen(), false);
  const closed = planEarnOnComplete({
    order: order(),
    entries: [],
    entryId: "e-closed",
    now: new Date("2026-12-02T06:00:00.000Z"),
  });
  assert.equal(closed.reason, "points_closed");
  assert.equal(closed.entry, null);
  assert.equal(closed.points, 0);
});

test("a closed customer response hides balance, earn, and redeem", () => {
  const snapshot = pointsSnapshot([earn(10, "2026-11-02T04:00:00.000Z")], userId, new Date("2026-12-02T06:00:00.000Z"));
  const hidden = customerPointsResponse({ open: false, snapshot: { ...snapshot, recent: [], tierSpendHkd: 80 } });
  assert.deepEqual(hidden, closedCustomerPoints());
  assert.equal("balance" in hidden, false);
  assert.equal("recent" in hidden, false);
  assert.equal("earnRule" in hidden, false);
  assert.equal("tierSpendHkd" in hidden, false);
  assert.equal(hidden.redemptionEnabled, false);
  assert.equal(hidden.earnEnabled, false);
  const gate = customerRedemptionGate(10, false);
  assert.equal(gate.ok, false);
  if (!gate.ok) assert.equal(gate.status, 400);
  const frozen = ledgerClawbackForRefund({
    order: order(),
    refundEligibleHkd: 100,
    entries: [earn(10, "2026-11-02T04:00:00.000Z")],
    refundId: "refund-closed",
    entryId: "c-closed",
    now: new Date("2026-12-02T06:00:00.000Z"),
    pointsOpen: false,
  });
  assert.equal(frozen.entry, null);
  assert.equal(frozen.applied, 0);
  assert.equal(frozen.reason, "points_closed");
});

test("redemption is 1 point = HK$1 and cannot exceed balance or the amount due", () => {
  assert.deepEqual(quoteRedemption({ points: 1, balance: 10, chargeHkd: 100 }), {
    ok: true,
    points: 1,
    hkd: 1,
    chargeAfterHkd: 99,
  });
  assert.equal(quoteRedemption({ points: 40, balance: 40, chargeHkd: 25 }).ok, false);
  assert.equal(quoteRedemption({ points: 5, balance: 4, chargeHkd: 100 }).ok, false);
  const open = customerRedemptionGate(10, true);
  assert.deepEqual(open, { ok: true, points: 10 });
  const plan = planRedeem({
    userId,
    entries: [earn(10, "2026-11-02T04:00:00.000Z")],
    points: 3,
    chargeHkd: 50,
    orderId: "order-9",
    entryId: "r1",
    now: new Date("2026-12-02T06:00:00.000Z"),
    pointsOpen: true,
  });
  assert.equal(plan.ok, true);
  if (!plan.ok) return;
  assert.equal(plan.hkd, 3);
  assert.equal(plan.entry?.delta, -3);
  assert.equal(plan.entry?.type, "ADJUST");
  assert.equal(earn(10, "2026-11-02T04:00:00.000Z").delta, 10);
});

test("tier spend ignores points, guests, shipping, and unset thresholds", () => {
  const spent = lifetimeEligibleSpendHkd([
    order({ lines: [{ unitPrice: 200, quantity: 1, designatedSale: false }], shippingFee: 30, proxyFee: 15 }),
    order({ id: "guest", userId: null, lines: [{ unitPrice: 500, quantity: 1, designatedSale: false }] }),
    order({ id: "open", status: "PAID", lines: [{ unitPrice: 500, quantity: 1, designatedSale: false }] }),
    order({
      id: "preorder-deposit",
      kind: "PREORDER",
      status: "PAID",
      preorderPhase: "DEPOSIT_PAID",
      lines: [{ unitPrice: 200, quantity: 1, designatedSale: false }],
    }),
  ]);
  assert.equal(spent, 200);
  assert.equal(resolveMembershipTier(spent, UNSET_TIER_THRESHOLDS), null);
  assert.equal(resolveMembershipTier(99999, { goldHkd: 100, blackHkd: null, diamondHkd: 500 }), null);
  const staffSet = { goldHkd: 100, blackHkd: 200, diamondHkd: 300 };
  assert.equal(resolveMembershipTier(0, staffSet), null);
  assert.equal(resolveMembershipTier(100, staffSet), "金卡");
  assert.equal(resolveMembershipTier(200, staffSet), "黑卡");
  assert.equal(resolveMembershipTier(300, staffSet), "鑽石卡");
});

test("closed accrual does not read or write the ledger", async () => {
  const prisma = {
    order: {
      findUnique() {
        throw new Error("should not touch the database");
      },
    },
    pointsLedgerEntry: {
      deleteMany() {
        throw new Error("should not delete ledger rows");
      },
      update() {
        throw new Error("should not rewrite ledger rows");
      },
    },
  };
  const result = await accruePointsForCompletedOrder(prisma as never, "order-1", new Date(), true);
  assert.deepEqual(result, { points: 0, reason: "points_closed" });
});

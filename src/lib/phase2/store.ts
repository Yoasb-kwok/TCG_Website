import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ShippingMethod } from "@/lib/checkout";
import type { CheckoutQuote } from "./checkout-quote";
import { latestExpiryYearDue } from "./money";
import {
  balanceOf,
  ledgerClawbackForRefund,
  lifetimeEligibleSpendHkd,
  membershipPointsOpen,
  merchandiseRefundAmount,
  planAdjust,
  planEarnOnComplete,
  planExpiry,
  planRedeem,
  pointsSnapshot,
  summarizeSpend,
  type LedgerEntry,
  type PointsOrder,
} from "./points";
import { tierSettingsView, UNSET_TIER_THRESHOLDS, type TierThresholds } from "./tier-settings";
import {
  balanceWindow,
  canPayPreorderBalance,
  shouldForfeitDeposit,
  shouldMarkBalanceOverdue,
  allocateByPaymentTime,
  type PreorderPhase,
} from "./preorder";
import { canConfirmTransferPayment, shouldCancelUnpaidTransfer, TRANSFER_UNPAID_TTL_MS } from "./transfer";

type Db = PrismaClient;

const paymentSelect = {
  id: true,
  orderId: true,
  purpose: true,
  method: true,
  status: true,
  amount: true,
  stripeSessionId: true,
  proofContentType: true,
  proofFilename: true,
  proofSubmittedAt: true,
  paidAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

function toLedger(row: {
  id: string;
  userId: string;
  type: string;
  delta: number;
  eligibleHkd: number | null;
  orderId: string | null;
  refundId: string | null;
  note: string | null;
  expiresOn: Date | null;
  idempotencyKey: string;
  createdAt: Date;
}): LedgerEntry {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type as LedgerEntry["type"],
    delta: row.delta,
    eligibleHkd: row.eligibleHkd,
    orderId: row.orderId,
    refundId: row.refundId,
    note: row.note,
    expiresOn: row.expiresOn ? row.expiresOn.toISOString().slice(0, 10) : null,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString(),
  };
}

function ledgerData(entry: LedgerEntry) {
  return {
    id: entry.id,
    userId: entry.userId,
    type: entry.type,
    delta: entry.delta,
    eligibleHkd: entry.eligibleHkd ?? null,
    orderId: entry.orderId ?? null,
    refundId: entry.refundId ?? null,
    note: entry.note ?? null,
    expiresOn: entry.expiresOn ? new Date(`${entry.expiresOn}T00:00:00.000Z`) : null,
    idempotencyKey: entry.idempotencyKey,
    createdAt: new Date(entry.createdAt),
  };
}

async function syncBalance(tx: Db, userId: string): Promise<number> {
  const rows = await tx.pointsLedgerEntry.findMany({ where: { userId } });
  const balance = balanceOf(rows.map(toLedger), userId);
  await tx.user.update({ where: { id: userId }, data: { points: balance } });
  return balance;
}

export async function setCachedPoints(
  prisma: Db,
  userId: string,
  target: number,
  note: string,
  now: Date,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.pointsLedgerEntry.findMany({ where: { userId } });
    const entries = rows.map(toLedger);
    const current = entries.length > 0 ? balanceOf(entries, userId) : (await tx.user.findUnique({ where: { id: userId }, select: { points: true } }))?.points ?? 0;
    const plan = planAdjust({
      userId,
      entries,
      delta: target - current,
      entryId: randomUUID(),
      idempotencyKey: `adjust:${userId}:${randomUUID()}`,
      note,
      now,
    });
    if (plan.entry) {
      await tx.pointsLedgerEntry.create({ data: ledgerData(plan.entry) });
    } else if (entries.length === 0) {
      await tx.user.update({ where: { id: userId }, data: { points: target } });
      return target;
    }
    return syncBalance(tx as Db, userId);
  });
}

export async function createStorefrontOrder(
  prisma: Db,
  input: {
    userId: string | null;
    email: string;
    shippingMethod: ShippingMethod;
    quote: CheckoutQuote;
    stripeSessionId: string | null;
    now: Date;
    /** Points already priced into `quote`. Re-checked inside the transaction. */
    redeem?: { points: number; chargeBeforeHkd: number } | null;
  },
): Promise<{ orderId: string; paymentId: string; createdAt: Date }> {
  return prisma.$transaction(async (tx) => {
    if (input.quote.reserveStock) {
      for (const line of input.quote.lines) {
        const updated = await tx.productVariant.updateMany({
          where: { id: line.variantId, stock: { gte: line.quantity } },
          data: { stock: { decrement: line.quantity } },
        });
        if (updated.count !== 1) {
          throw new Error(`${line.name} 庫存不足（剩餘 ${line.stock}）`);
        }
      }
    }

    const paymentId = randomUUID();
    const order = await tx.order.create({
      data: {
        userId: input.userId,
        email: input.email,
        status: "PENDING",
        stripeSessionId: input.stripeSessionId,
        totalAmount: input.quote.chargeNowHkd,
        currency: "hkd",
        shippingMethod: input.shippingMethod,
        kind: input.quote.kind,
        paymentMethod: input.quote.paymentMethod,
        shippingFee: input.quote.shippingFeeHkd,
        proxyFee: input.quote.proxyFeeHkd,
        depositRate: input.quote.depositRate,
        depositAmount: input.quote.depositHkd,
        balanceAmount: input.quote.balanceHkd,
        preorderPhase: input.quote.kind === "PREORDER" ? "DEPOSIT_UNPAID" : null,
        items: {
          create: input.quote.lines.map((line) => ({
            variantId: line.variantId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            designatedSale: line.designatedSale,
          })),
        },
        payments: {
          create: {
            id: paymentId,
            purpose: input.quote.kind === "PREORDER" ? "DEPOSIT" : "STANDARD",
            method: input.quote.paymentMethod,
            status: "PENDING",
            amount: input.quote.chargeNowHkd,
            stripeSessionId: input.stripeSessionId,
            createdAt: input.now,
          },
        },
      },
      select: { id: true, createdAt: true },
    });
    if (input.redeem && input.redeem.points > 0) {
      if (!input.userId) throw new Error("請先登入才可以抵扣積分");
      if (!membershipPointsOpen()) throw new Error("會員積分暫停，暫時不能抵扣。");
      const rows = await tx.pointsLedgerEntry.findMany({ where: { userId: input.userId } });
      const plan = planRedeem({
        userId: input.userId,
        entries: rows.map(toLedger),
        points: input.redeem.points,
        chargeHkd: input.redeem.chargeBeforeHkd,
        orderId: order.id,
        entryId: randomUUID(),
        now: input.now,
        pointsOpen: true,
      });
      if (!plan.ok) throw new Error(plan.error);
      const expected = input.quote.pointsRedeemedHkd ?? 0;
      if (plan.hkd !== expected) throw new Error("積分餘額已變，請再結帳");
      if (plan.entry) {
        await tx.pointsLedgerEntry.create({ data: ledgerData(plan.entry) });
        await syncBalance(tx as Db, input.userId);
      }
    }
    return { orderId: order.id, paymentId, createdAt: order.createdAt };
  });
}

export async function previewRedemption(
  prisma: Db,
  input: { userId: string; points: number; chargeHkd: number; now: Date },
) {
  const rows = await prisma.pointsLedgerEntry.findMany({ where: { userId: input.userId } });
  return planRedeem({
    userId: input.userId,
    entries: rows.map(toLedger),
    points: input.points,
    chargeHkd: input.chargeHkd,
    orderId: "preview",
    entryId: "preview",
    now: input.now,
    pointsOpen: membershipPointsOpen(),
  });
}

type PaidOrder = {
  id: string;
  status: string;
  kind: string;
  items: { variantId: string; quantity: number }[];
  lastContactAt: Date | null;
};

async function applyPaidPayment(
  tx: Db,
  payment: { id: string; orderId: string; purpose: string; method: string; status: string },
  order: PaidOrder,
  paidAt: Date,
) {
  if (payment.status === "PAID") return;
  await tx.orderPayment.update({
    where: { id: payment.id },
    data: { status: "PAID", paidAt },
  });
  if (payment.purpose === "STANDARD") {
    if (order.status !== "PENDING") return;
    await tx.order.update({ where: { id: order.id }, data: { status: "PAID" } });
    if (payment.method === "STRIPE") {
      for (const item of order.items) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { decrement: item.quantity } },
        });
      }
    }
    return;
  }
  if (payment.purpose === "DEPOSIT") {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "PAID", preorderPhase: "DEPOSIT_PAID", depositPaidAt: paidAt },
    });
    return;
  }
  await tx.order.update({
    where: { id: order.id },
    data: {
      preorderPhase: "BALANCE_PAID",
      balancePaidAt: paidAt,
      lastContactAt: order.lastContactAt ?? paidAt,
    },
  });
}

export async function markStripeSessionPaid(prisma: Db, stripeSessionId: string, paidAt: Date) {
  const payment = await prisma.orderPayment.findUnique({
    where: { stripeSessionId },
    select: {
      ...paymentSelect,
      order: {
        select: {
          id: true,
          status: true,
          kind: true,
          lastContactAt: true,
          items: { select: { variantId: true, quantity: true } },
        },
      },
    },
  });
  if (payment) {
    if (payment.status === "PAID") return { updated: false };
    await prisma.$transaction(async (tx) => {
      await applyPaidPayment(tx as Db, payment, payment.order, paidAt);
    });
    return { updated: true };
  }

  const order = await prisma.order.findUnique({
    where: { stripeSessionId },
    include: { items: true },
  });
  if (!order || order.status !== "PENDING" || order.kind === "PREORDER") return { updated: false };
  await prisma.$transaction([
    prisma.order.update({ where: { id: order.id }, data: { status: "PAID" } }),
    ...order.items.map((item) =>
      prisma.productVariant.update({
        where: { id: item.variantId },
        data: { stock: { decrement: item.quantity } },
      }),
    ),
  ]);
  return { updated: true };
}

export async function saveTransferProof(
  prisma: Db,
  input: {
    paymentId: string;
    userId: string;
    bytes: Uint8Array;
    contentType: string;
    filename: string;
    now: Date;
  },
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const payment = await prisma.orderPayment.findUnique({
    where: { id: input.paymentId },
    select: {
      ...paymentSelect,
      order: {
        select: { userId: true, balanceDueAt: true, status: true },
      },
    },
  });
  if (!payment) return { ok: false, status: 404, error: "找不到付款" };
  if (payment.order.userId !== input.userId) {
    return { ok: false, status: 403, error: "只能上傳自己的轉帳憑證" };
  }
  if (payment.method !== "TRANSFER" || payment.status !== "PENDING") {
    return { ok: false, status: 400, error: "此付款不用或不能再上傳憑證" };
  }
  if (
    shouldCancelUnpaidTransfer({
      method: "TRANSFER",
      purpose: payment.purpose as "STANDARD" | "DEPOSIT" | "BALANCE",
      status: "PENDING",
      createdAt: payment.createdAt,
      now: input.now,
      proofSubmittedAt: payment.proofSubmittedAt,
    })
  ) {
    return { ok: false, status: 409, error: "此轉帳訂單已超過 24 小時，請重新下單" };
  }
  if (
    payment.purpose === "BALANCE" &&
    payment.order.balanceDueAt &&
    input.now.getTime() >= payment.order.balanceDueAt.getTime()
  ) {
    return { ok: false, status: 409, error: "已超過 14 日補款期限" };
  }
  await prisma.orderPayment.update({
    where: { id: payment.id },
    data: {
      proofData: Buffer.from(input.bytes),
      proofContentType: input.contentType,
      proofFilename: input.filename,
      proofSubmittedAt: input.now,
    },
  });
  return { ok: true };
}

export async function confirmTransferPayment(
  prisma: Db,
  input: { orderId: string; paymentId?: string | null; now: Date },
): Promise<{ ok: true; paymentId: string } | { ok: false; status: number; error: string }> {
  const payments = await prisma.orderPayment.findMany({
    where: {
      orderId: input.orderId,
      method: "TRANSFER",
      status: "PENDING",
      ...(input.paymentId ? { id: input.paymentId } : {}),
    },
    select: {
      ...paymentSelect,
      order: {
        select: {
          id: true,
          status: true,
          kind: true,
          balanceDueAt: true,
          lastContactAt: true,
          items: { select: { variantId: true, quantity: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  if (payments.length === 0) return { ok: false, status: 404, error: "找不到待確認的轉帳" };
  if (payments.length > 1) return { ok: false, status: 400, error: "請指定 paymentId" };
  const payment = payments[0]!;
  const proof = canConfirmTransferPayment({
    method: "TRANSFER",
    status: "PENDING",
    proofSubmittedAt: payment.proofSubmittedAt,
  });
  if (!proof.ok) return { ok: false, status: 400, error: proof.error };
  if (
    shouldCancelUnpaidTransfer({
      method: "TRANSFER",
      purpose: payment.purpose as "STANDARD" | "DEPOSIT" | "BALANCE",
      status: "PENDING",
      createdAt: payment.createdAt,
      now: input.now,
    })
  ) {
    return { ok: false, status: 409, error: "已超過 24 小時未付款，不能確認入帳" };
  }
  if (payment.purpose === "BALANCE") {
    const window = canPayPreorderBalance(
      { phase: "ARRIVED", balanceDueAt: payment.order.balanceDueAt, balancePaidAt: null },
      payment.proofSubmittedAt ?? input.now,
    );
    if (!window.ok && payment.order.balanceDueAt && (payment.proofSubmittedAt ?? input.now) >= payment.order.balanceDueAt) {
      return { ok: false, status: 409, error: "已超過 14 日補款期限" };
    }
  }
  await prisma.$transaction(async (tx) => {
    await applyPaidPayment(tx as Db, payment, payment.order, input.now);
  });
  return { ok: true, paymentId: payment.id };
}

export async function readTransferProof(
  prisma: Db,
  input: { orderId: string; paymentId: string; userId: string; isAdmin: boolean },
): Promise<
  | { ok: true; bytes: Uint8Array; contentType: string; filename: string }
  | { ok: false; status: number; error: string }
> {
  const payment = await prisma.orderPayment.findFirst({
    where: { id: input.paymentId, orderId: input.orderId },
    select: {
      proofData: true,
      proofContentType: true,
      proofFilename: true,
      order: { select: { userId: true } },
    },
  });
  if (!payment?.proofData || !payment.proofContentType) {
    return { ok: false, status: 404, error: "尚未上傳轉帳憑證" };
  }
  if (!input.isAdmin && payment.order.userId !== input.userId) {
    return { ok: false, status: 403, error: "只能查看自己的轉帳憑證" };
  }
  return {
    ok: true,
    bytes: payment.proofData,
    contentType: payment.proofContentType,
    filename: payment.proofFilename ?? "transfer-proof",
  };
}

function asPointsOrder(
  order: {
    id: string;
    userId: string | null;
    status: string;
    kind: string;
    preorderPhase: string | null;
    shippingFee: number;
    proxyFee: number;
    items: { unitPrice: number; quantity: number; designatedSale: boolean }[];
    refunds: { eligibleHkd: number; kind: string }[];
  },
  paid: boolean,
): PointsOrder {
  const refundedEligibleHkd = order.refunds
    .filter((refund) => refund.kind === "MERCHANDISE")
    .reduce((sum, refund) => sum + refund.eligibleHkd, 0);
  return {
    id: order.id,
    userId: order.userId,
    status: order.status as PointsOrder["status"],
    kind: order.kind === "PREORDER" ? "PREORDER" : "STANDARD",
    preorderPhase: order.preorderPhase,
    paid,
    lines: order.items.map((item) => ({
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      designatedSale: item.designatedSale,
    })),
    shippingFee: order.shippingFee,
    proxyFee: order.proxyFee,
    refundedEligibleHkd,
  };
}

const orderPointsInclude = {
  items: { select: { id: true, unitPrice: true, quantity: true, designatedSale: true } },
  refunds: { select: { eligibleHkd: true, kind: true, amountHkd: true } },
  payments: { select: { purpose: true, status: true } },
} as const;

export async function accruePointsForCompletedOrder(
  prisma: Db,
  orderId: string,
  now: Date,
  previouslyPaid: boolean,
): Promise<{ points: number; reason: string }> {
  if (!membershipPointsOpen()) return { points: 0, reason: "points_closed" };
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: orderPointsInclude,
  });
  if (!order || order.status !== "COMPLETED") return { points: 0, reason: "not_complete" };
  const paymentPaid = order.payments.some((payment) => payment.purpose === "STANDARD" && payment.status === "PAID");
  const balancePaid = order.balancePaidAt != null || order.preorderPhase === "BALANCE_PAID" || order.preorderPhase === "COMPLETED";
  const paid = order.kind === "PREORDER" ? balancePaid : previouslyPaid || paymentPaid;
  if (order.kind === "PREORDER" && balancePaid && order.preorderPhase !== "COMPLETED") {
    await prisma.order.update({ where: { id: order.id }, data: { preorderPhase: "COMPLETED" } });
    order.preorderPhase = "COMPLETED";
  }
  if (!order.userId) return { points: 0, reason: "guest" };
  const userId = order.userId;
  const rows = await prisma.pointsLedgerEntry.findMany({ where: { userId } });
  const plan = planEarnOnComplete({
    order: asPointsOrder(order, paid),
    entries: rows.map(toLedger),
    entryId: randomUUID(),
    now,
  });
  if (!plan.entry) return { points: 0, reason: plan.reason };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.pointsLedgerEntry.create({ data: ledgerData(plan.entry!) });
      await syncBalance(tx as Db, userId);
    });
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    return { points: 0, reason: "already_earned" };
  }
  return { points: plan.points, reason: "earned" };
}

export async function refundMerchandise(
  prisma: Db,
  input: {
    orderId: string;
    refundKey: string;
    amountHkd?: number;
    eligibleHkd?: number;
    lines?: { orderItemId: string; quantity: number }[];
    note?: string;
    now: Date;
  },
): Promise<
  | {
      ok: true;
      refundId: string;
      amountHkd: number;
      eligibleHkd: number;
      pointsClawedBack: number;
      pointsShortfall: number;
      debt: false;
    }
  | { ok: false; status: number; error: string }
> {
  if (!input.refundKey.trim()) return { ok: false, status: 400, error: "請提供 refundKey" };
  const existing = await prisma.orderRefund.findUnique({ where: { idempotencyKey: input.refundKey } });
  if (existing) {
    return {
      ok: true,
      refundId: existing.id,
      amountHkd: existing.amountHkd,
      eligibleHkd: existing.eligibleHkd,
      pointsClawedBack: existing.pointsClawedBack,
      pointsShortfall: existing.pointsShortfall,
      debt: false,
    };
  }
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: orderPointsInclude,
  });
  if (!order) return { ok: false, status: 404, error: "找不到訂單" };

  let amountHkd = input.amountHkd ?? 0;
  let eligibleHkd = input.eligibleHkd ?? 0;
  if (input.lines && input.lines.length > 0) {
    const computed = merchandiseRefundAmount(
      order.items.map((item) => ({
        id: item.id,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        designatedSale: item.designatedSale,
      })),
      input.lines,
    );
    if (!computed.ok) return { ok: false, status: 400, error: computed.error };
    amountHkd = computed.amountHkd;
    eligibleHkd = computed.eligibleHkd;
  }
  if (!(amountHkd >= 0) || !(eligibleHkd >= 0)) {
    return { ok: false, status: 400, error: "退款金額不正確" };
  }
  const spend = summarizeSpend({
    lines: order.items,
    shippingFee: order.shippingFee,
    proxyFee: order.proxyFee,
  });
  const priorEligible = order.refunds.reduce((sum, refund) => sum + refund.eligibleHkd, 0);
  const priorAmount = order.refunds.reduce((sum, refund) => sum + refund.amountHkd, 0);
  const moneyCap = spend.merchandiseHkd + order.shippingFee + order.proxyFee;
  if (priorAmount + amountHkd > moneyCap + 0.001) {
    return { ok: false, status: 400, error: "退款金額超過訂單" };
  }
  if (priorEligible + eligibleHkd > spend.eligibleHkd + 0.001) {
    return { ok: false, status: 400, error: "可計積分的退款金額超過訂單" };
  }

  const userId = order.userId;
  const entries = userId ? (await prisma.pointsLedgerEntry.findMany({ where: { userId } })).map(toLedger) : [];
  const paid = order.kind === "PREORDER" ? order.balancePaidAt != null : order.payments.some((payment) => payment.status === "PAID") || order.status === "PAID" || order.status === "SHIPPED" || order.status === "COMPLETED";
  const pointsOrder = asPointsOrder({ ...order, refunds: order.refunds }, paid);
  const refundId = randomUUID();
  const claw = ledgerClawbackForRefund({
    order: pointsOrder,
    refundEligibleHkd: eligibleHkd,
    entries,
    refundId,
    entryId: randomUUID(),
    now: input.now,
  });
  try {
    await prisma.$transaction(async (tx) => {
      await tx.orderRefund.create({
        data: {
          id: refundId,
          orderId: order.id,
          kind: "MERCHANDISE",
          amountHkd,
          eligibleHkd: claw.eligibleHkd,
          pointsClawedBack: claw.applied,
          pointsShortfall: claw.shortfall,
          note: input.note ?? null,
          idempotencyKey: input.refundKey,
        },
      });
      if (claw.entry) await tx.pointsLedgerEntry.create({ data: ledgerData(claw.entry) });
      if (userId) await syncBalance(tx as Db, userId);
    });
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    const raced = await prisma.orderRefund.findUnique({ where: { idempotencyKey: input.refundKey } });
    if (!raced) throw error;
    return {
      ok: true,
      refundId: raced.id,
      amountHkd: raced.amountHkd,
      eligibleHkd: raced.eligibleHkd,
      pointsClawedBack: raced.pointsClawedBack,
      pointsShortfall: raced.pointsShortfall,
      debt: false,
    };
  }
  return {
    ok: true,
    refundId,
    amountHkd,
    eligibleHkd: claw.eligibleHkd,
    pointsClawedBack: claw.applied,
    pointsShortfall: claw.shortfall,
    debt: false,
  };
}

export async function getPointsSnapshotForUser(prisma: Db, userId: string, now: Date) {
  const rows = await prisma.pointsLedgerEntry.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  const entries = rows.map(toLedger).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const settings = await readTierSettings(prisma);
  const completed = await prisma.order.findMany({
    where: { userId, status: "COMPLETED" },
    include: orderPointsInclude,
  });
  const spendOrders = completed.map((order) => {
    const balancePaid = order.balancePaidAt != null || order.preorderPhase === "BALANCE_PAID" || order.preorderPhase === "COMPLETED";
    const paymentPaid = order.payments.some((payment) => payment.status === "PAID");
    const paid = order.kind === "PREORDER" ? balancePaid : paymentPaid;
    return asPointsOrder(order, paid);
  });
  const tierSpendHkd = lifetimeEligibleSpendHkd(spendOrders);
  const snapshot = pointsSnapshot(entries, userId, now, {
    spendHkd: tierSpendHkd,
    thresholds: settings.thresholds,
    pointsOpen: membershipPointsOpen(),
  });
  return {
    ...snapshot,
    tierSpendHkd,
    recent: rows.slice(0, 10).map((row) => ({
      id: row.id,
      type: row.type,
      delta: row.delta,
      orderId: row.orderId,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

function isMissingTierTable(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  const code = (error as { code?: string }).code;
  return code === "P2021" || code === "P2022";
}

export async function readTierSettings(
  prisma: Db,
): Promise<{ storageReady: boolean; persisted: boolean; thresholds: TierThresholds }> {
  try {
    const row = await prisma.membershipTierSettings.findUnique({ where: { id: "default" } });
    if (!row) {
      return { storageReady: true, persisted: false, thresholds: { ...UNSET_TIER_THRESHOLDS } };
    }
    return {
      storageReady: true,
      persisted: true,
      thresholds: {
        goldHkd: row.goldHkd,
        blackHkd: row.blackHkd,
        diamondHkd: row.diamondHkd,
      },
    };
  } catch (error) {
    if (isMissingTierTable(error)) {
      return { storageReady: false, persisted: false, thresholds: { ...UNSET_TIER_THRESHOLDS } };
    }
    throw error;
  }
}

export async function writeTierSettings(prisma: Db, thresholds: TierThresholds) {
  try {
    await prisma.membershipTierSettings.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        goldHkd: thresholds.goldHkd,
        blackHkd: thresholds.blackHkd,
        diamondHkd: thresholds.diamondHkd,
      },
      update: {
        goldHkd: thresholds.goldHkd,
        blackHkd: thresholds.blackHkd,
        diamondHkd: thresholds.diamondHkd,
      },
    });
  } catch (error) {
    if (isMissingTierTable(error)) {
      return { ok: false as const, status: 503, error: "會員門檻資料表尚未建立。這份變更沒有對線上資料庫執行 migration。" };
    }
    throw error;
  }
  const saved = await readTierSettings(prisma);
  return { ok: true as const, settings: tierSettingsView(saved.thresholds, saved) };
}

export function tierSettingsResponse(
  settings: { storageReady: boolean; persisted: boolean; thresholds: TierThresholds },
) {
  return tierSettingsView(settings.thresholds, settings);
}

export async function setVariantCommerceFlags(
  prisma: Db,
  variantId: string,
  flags: { designatedSale?: boolean; isPreorder?: boolean },
) {
  if (typeof flags.designatedSale !== "boolean" && typeof flags.isPreorder !== "boolean") {
    return { ok: false as const, status: 400, error: "請提供 designatedSale 或 isPreorder" };
  }
  const existing = await prisma.productVariant.findUnique({ where: { id: variantId }, select: { id: true } });
  if (!existing) return { ok: false as const, status: 404, error: "找不到規格" };
  const variant = await prisma.productVariant.update({
    where: { id: variantId },
    data: {
      ...(typeof flags.designatedSale === "boolean" ? { designatedSale: flags.designatedSale } : {}),
      ...(typeof flags.isPreorder === "boolean" ? { isPreorder: flags.isPreorder } : {}),
    },
    select: { id: true, productId: true, designatedSale: true, isPreorder: true, price: true, sku: true },
  });
  return { ok: true as const, variant };
}

export async function allocatePreorders(
  prisma: Db,
  input: { variantId: string; quantity: number; confirmRefunds: boolean; now: Date },
) {
  if (!Number.isInteger(input.quantity) || input.quantity < 0) {
    return { ok: false as const, status: 400, error: "分配數量不正確" };
  }
  const variant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    select: { id: true, isPreorder: true },
  });
  if (!variant) return { ok: false as const, status: 404, error: "找不到規格" };
  if (!variant.isPreorder) return { ok: false as const, status: 400, error: "這不是預購規格" };
  const orders = await prisma.order.findMany({
    where: {
      kind: "PREORDER",
      preorderPhase: "DEPOSIT_PAID",
      allocatedAt: null,
      depositPaidAt: { not: null },
      items: { some: { variantId: input.variantId } },
    },
    select: {
      id: true,
      depositAmount: true,
      depositPaidAt: true,
      preorderPhase: true,
      items: { select: { variantId: true, quantity: true } },
    },
  });
  const plan = allocateByPaymentTime({
    availableQuantity: input.quantity,
    orders: orders.map((order) => ({
      id: order.id,
      quantity: order.items.filter((item) => item.variantId === input.variantId).reduce((sum, item) => sum + item.quantity, 0),
      depositPaidAt: order.depositPaidAt!.toISOString(),
      depositAmountHkd: order.depositAmount,
      phase: "DEPOSIT_PAID",
    })),
  });
  if (plan.unallocated.length > 0 && !input.confirmRefunds) {
    return {
      ok: false as const,
      status: 409,
      error: "今次 cut-單會退還未分配訂金。請再送 confirmRefunds: true 才會寫入。",
      preview: plan,
    };
  }
  await prisma.$transaction(async (tx) => {
    if (plan.allocatedIds.length > 0) {
      await tx.order.updateMany({
        where: { id: { in: plan.allocatedIds }, allocatedAt: null, preorderPhase: "DEPOSIT_PAID" },
        data: { allocatedAt: input.now },
      });
    }
    for (const refund of plan.unallocated) {
      await tx.order.updateMany({
        where: { id: refund.id, preorderPhase: "DEPOSIT_PAID", allocatedAt: null },
        data: {
          preorderPhase: "UNALLOCATED_REFUNDED",
          status: "CANCELLED",
          depositRefundedAt: input.now,
        },
      });
      await tx.orderRefund.create({
        data: {
          orderId: refund.id,
          kind: "UNALLOCATED_DEPOSIT",
          amountHkd: refund.refundHkd,
          eligibleHkd: 0,
          pointsClawedBack: 0,
          pointsShortfall: 0,
          note: "cut-單未分配，訂金 100% 退回（只記帳，未呼叫 Stripe）",
          idempotencyKey: `unallocated:${refund.id}`,
        },
      });
    }
  });
  return { ok: true as const, ...plan, settlement: "RECORDED_NOT_SENT_TO_STRIPE" as const };
}

export async function recordArrivalNotice(prisma: Db, orderId: string, now: Date) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, kind: true, preorderPhase: true, allocatedAt: true, balanceAmount: true },
  });
  if (!order || order.kind !== "PREORDER") return { ok: false as const, status: 404, error: "找不到預購訂單" };
  if (!order.allocatedAt || order.preorderPhase !== "DEPOSIT_PAID") {
    return { ok: false as const, status: 409, error: "只有已分配、已付訂金的預購可以發到貨通知" };
  }
  const window = balanceWindow(now);
  await prisma.order.update({
    where: { id: order.id },
    data: {
      preorderPhase: "ARRIVED",
      arrivalNoticeAt: now,
      balanceDueAt: window.balanceDueAt,
      forfeitDueAt: window.forfeitDueAt,
    },
  });
  return {
    ok: true as const,
    orderId: order.id,
    balanceAmount: order.balanceAmount,
    balanceDueAt: window.balanceDueAt,
    forfeitDueAt: window.forfeitDueAt,
  };
}

export async function recordPreorderContact(
  prisma: Db,
  input: { orderId: string; userId: string; isAdmin: boolean; now: Date },
) {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    select: { id: true, userId: true, kind: true, preorderPhase: true },
  });
  if (!order || order.kind !== "PREORDER") return { ok: false as const, status: 404, error: "找不到預購訂單" };
  if (!input.isAdmin && order.userId !== input.userId) {
    return { ok: false as const, status: 403, error: "只能聯絡自己的預購" };
  }
  if (order.preorderPhase === "FORFEITED") {
    return { ok: false as const, status: 409, error: "訂金已沒收，聯絡不會自動恢復訂單" };
  }
  if (order.preorderPhase !== "ARRIVED" && order.preorderPhase !== "BALANCE_OVERDUE") {
    return { ok: false as const, status: 409, error: "到貨通知之後才需要登記聯絡" };
  }
  await prisma.order.update({ where: { id: order.id }, data: { lastContactAt: input.now } });
  return { ok: true as const, orderId: order.id, lastContactAt: input.now.toISOString() };
}

const preorderSelect = {
  id: true,
  email: true,
  status: true,
  kind: true,
  paymentMethod: true,
  totalAmount: true,
  shippingFee: true,
  proxyFee: true,
  depositRate: true,
  depositAmount: true,
  balanceAmount: true,
  preorderPhase: true,
  depositPaidAt: true,
  balancePaidAt: true,
  allocatedAt: true,
  arrivalNoticeAt: true,
  balanceDueAt: true,
  forfeitDueAt: true,
  lastContactAt: true,
  forfeitedAt: true,
  depositRefundedAt: true,
  createdAt: true,
  items: {
    select: {
      id: true,
      variantId: true,
      quantity: true,
      unitPrice: true,
      designatedSale: true,
    },
  },
  payments: { select: paymentSelect },
} as const;

export async function listPreordersForUser(prisma: Db, userId: string) {
  return prisma.order.findMany({
    where: { userId, kind: "PREORDER" },
    select: preorderSelect,
    orderBy: { createdAt: "desc" },
  });
}

export async function getPreorderForActor(prisma: Db, orderId: string, userId: string, isAdmin: boolean) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { ...preorderSelect, userId: true } });
  if (!order || order.kind !== "PREORDER") return { ok: false as const, status: 404, error: "找不到預購訂單" };
  if (!isAdmin && order.userId !== userId) return { ok: false as const, status: 403, error: "只能查看自己的預購" };
  return { ok: true as const, order };
}

export async function createBalancePayment(
  prisma: Db,
  input: {
    orderId: string;
    userId: string;
    method: "STRIPE" | "TRANSFER";
    stripeSessionId: string | null;
    now: Date;
  },
) {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    select: {
      id: true,
      userId: true,
      kind: true,
      preorderPhase: true,
      balanceAmount: true,
      balanceDueAt: true,
      balancePaidAt: true,
      payments: { select: { id: true, purpose: true, method: true, status: true, stripeSessionId: true, amount: true } },
    },
  });
  if (!order || order.kind !== "PREORDER") return { ok: false as const, status: 404, error: "找不到預購訂單" };
  if (order.userId !== input.userId) return { ok: false as const, status: 403, error: "只能支付自己的預購尾款" };
  const window = canPayPreorderBalance(
    {
      phase: order.preorderPhase ?? "",
      balanceDueAt: order.balanceDueAt,
      balancePaidAt: order.balancePaidAt,
    },
    input.now,
  );
  if (!window.ok) return { ok: false as const, status: 409, error: window.error };
  const pending = order.payments.find((payment) => payment.purpose === "BALANCE" && payment.status === "PENDING");
  if (pending) {
    return {
      ok: false as const,
      status: 409,
      error: "已有未完成的尾款付款",
      paymentId: pending.id,
      method: pending.method,
      amount: pending.amount,
    };
  }
  const payment = await prisma.orderPayment.create({
    data: {
      orderId: order.id,
      purpose: "BALANCE",
      method: input.method,
      status: "PENDING",
      amount: order.balanceAmount,
      stripeSessionId: input.stripeSessionId,
      createdAt: input.now,
    },
    select: paymentSelect,
  });
  return { ok: true as const, payment, amount: order.balanceAmount };
}

export async function runPhase2Maintenance(prisma: Db, now: Date) {
  const cancelled = await cancelExpiredTransfers(prisma, now);
  const overdue = await markOverdueBalances(prisma, now);
  const forfeited = await forfeitSilentPreorders(prisma, now);
  const year = latestExpiryYearDue(now);
  const expired = year == null ? { year: null, users: 0, points: 0 } : await expirePointsYear(prisma, year, now);
  return { cancelled, overdue, forfeited, expired };
}

async function cancelExpiredTransfers(prisma: Db, now: Date) {
  const cutoff = new Date(now.getTime() - TRANSFER_UNPAID_TTL_MS);
  const due = await prisma.orderPayment.findMany({
    where: {
      method: "TRANSFER",
      status: "PENDING",
      purpose: { in: ["STANDARD", "DEPOSIT"] },
      createdAt: { lte: cutoff },
    },
    select: {
      id: true,
      purpose: true,
      orderId: true,
      createdAt: true,
      order: {
        select: {
          items: { select: { variantId: true, quantity: true } },
        },
      },
    },
  });
  let count = 0;
  for (const payment of due) {
    if (
      !shouldCancelUnpaidTransfer({
        method: "TRANSFER",
        purpose: payment.purpose as "STANDARD" | "DEPOSIT",
        status: "PENDING",
        createdAt: payment.createdAt,
        now,
      })
    ) {
      continue;
    }
    const did = await prisma.$transaction(async (tx) => {
      const updated = await tx.orderPayment.updateMany({
        where: { id: payment.id, status: "PENDING" },
        data: { status: "CANCELLED", cancelledAt: now },
      });
      if (updated.count !== 1) return false;
      const order = await tx.order.updateMany({
        where: { id: payment.orderId, status: "PENDING" },
        data: {
          status: "CANCELLED",
          ...(payment.purpose === "DEPOSIT" ? { preorderPhase: "CANCELLED" as PreorderPhase } : {}),
        },
      });
      if (order.count === 1 && payment.purpose === "STANDARD") {
        for (const item of payment.order.items) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }
      return order.count === 1;
    });
    if (did) count += 1;
  }
  return count;
}

async function markOverdueBalances(prisma: Db, now: Date) {
  const orders = await prisma.order.findMany({
    where: { kind: "PREORDER", preorderPhase: "ARRIVED", balancePaidAt: null, balanceDueAt: { lte: now } },
    select: { id: true, preorderPhase: true, balancePaidAt: true, balanceDueAt: true },
  });
  const ids = orders
    .filter((order) =>
      shouldMarkBalanceOverdue(
        {
          phase: order.preorderPhase ?? "",
          balancePaidAt: order.balancePaidAt,
          balanceDueAt: order.balanceDueAt,
        },
        now,
      ),
    )
    .map((order) => order.id);
  if (ids.length === 0) return 0;
  const result = await prisma.order.updateMany({
    where: { id: { in: ids }, preorderPhase: "ARRIVED" },
    data: { preorderPhase: "BALANCE_OVERDUE" },
  });
  return result.count;
}

async function forfeitSilentPreorders(prisma: Db, now: Date) {
  const orders = await prisma.order.findMany({
    where: {
      kind: "PREORDER",
      preorderPhase: { in: ["ARRIVED", "BALANCE_OVERDUE"] },
      balancePaidAt: null,
      lastContactAt: null,
      forfeitDueAt: { lte: now },
    },
    select: { id: true, preorderPhase: true, balancePaidAt: true, lastContactAt: true, forfeitDueAt: true },
  });
  const ids = orders
    .filter((order) =>
      shouldForfeitDeposit(
        {
          phase: order.preorderPhase ?? "",
          balancePaidAt: order.balancePaidAt,
          lastContactAt: order.lastContactAt,
          forfeitDueAt: order.forfeitDueAt,
        },
        now,
      ),
    )
    .map((order) => order.id);
  if (ids.length === 0) return 0;
  const result = await prisma.order.updateMany({
    where: { id: { in: ids }, balancePaidAt: null, lastContactAt: null },
    data: { preorderPhase: "FORFEITED", forfeitedAt: now },
  });
  return result.count;
}

async function expirePointsYear(prisma: Db, year: number, now: Date) {
  const users = await prisma.pointsLedgerEntry.findMany({
    distinct: ["userId"],
    select: { userId: true },
  });
  let count = 0;
  let points = 0;
  for (const user of users) {
    const rows = await prisma.pointsLedgerEntry.findMany({ where: { userId: user.userId } });
    const plan = planExpiry({
      userId: user.userId,
      entries: rows.map(toLedger),
      year,
      entryId: randomUUID(),
      now,
    });
    if (!plan.entry) continue;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.pointsLedgerEntry.create({ data: ledgerData(plan.entry!) });
        await syncBalance(tx as Db, user.userId);
      });
      count += 1;
      points += plan.points;
    } catch (error) {
      if (!isUniqueConflict(error)) throw error;
    }
  }
  return { year, users: count, points };
}

import { centsToHkd, formatHkt } from "./money";
import { resolveWhatsAppHref, whatsappDisplayNumber } from "../whatsapp";

/**
 * Temporary deposit rate until Boss sets another figure.
 * Override with PREORDER_DEPOSIT_RATE (a fraction from 0 exclusive to 1 inclusive).
 * Invalid or empty values stay at 50%.
 */
export const TEMPORARY_PREORDER_DEPOSIT_RATE = 0.5;

export const BALANCE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
export const FORFEIT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export const CUSTOMER_SERVICE_EMAIL_PLACEHOLDER = "（待 Boss 提供客服電郵）";
export const STORE_WHATSAPP_DISPLAY = "852 6609 4893";

export type PreorderPhase =
  | "DEPOSIT_UNPAID"
  | "DEPOSIT_PAID"
  | "UNALLOCATED_REFUNDED"
  | "ARRIVED"
  | "BALANCE_OVERDUE"
  | "BALANCE_PAID"
  | "COMPLETED"
  | "FORFEITED"
  | "CANCELLED";

export function preorderDepositRate(envValue?: string | null): number {
  if (envValue == null || envValue.trim() === "") return TEMPORARY_PREORDER_DEPOSIT_RATE;
  const rate = Number(envValue);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1) return TEMPORARY_PREORDER_DEPOSIT_RATE;
  return rate;
}

export function depositAndBalance(input: {
  merchandiseCents: number;
  shippingCents: number;
  proxyCents: number;
  rate: number;
}): { depositCents: number; balanceCents: number; depositHkd: number; balanceHkd: number } {
  const depositCents = Math.max(0, Math.round(input.merchandiseCents * input.rate));
  const balanceCents = Math.max(0, input.merchandiseCents - depositCents) + Math.max(0, input.shippingCents) + Math.max(0, input.proxyCents);
  return {
    depositCents,
    balanceCents,
    depositHkd: centsToHkd(depositCents),
    balanceHkd: centsToHkd(balanceCents),
  };
}

export type AllocationCandidate = {
  id: string;
  quantity: number;
  depositPaidAt: string;
  depositAmountHkd: number;
  phase: PreorderPhase | string;
};

/**
 * Cut-單 ranks by completed deposit payment time (earliest first, then id).
 * Strict queue: the first order that does not fit, and every order behind it,
 * is unallocated. Unallocated orders are owed a 100% deposit refund.
 * Orders that are not DEPOSIT_PAID are left out of the cut.
 */
export function allocateByPaymentTime(input: {
  availableQuantity: number;
  orders: AllocationCandidate[];
}): {
  allocatedIds: string[];
  unallocated: { id: string; refundHkd: number }[];
  remainingQuantity: number;
} {
  const available = Number.isInteger(input.availableQuantity) ? input.availableQuantity : Math.floor(input.availableQuantity);
  const queue = input.orders
    .filter((order) => order.phase === "DEPOSIT_PAID" && order.quantity > 0 && order.depositPaidAt)
    .slice()
    .sort((a, b) => a.depositPaidAt.localeCompare(b.depositPaidAt) || a.id.localeCompare(b.id));

  const allocatedIds: string[] = [];
  const unallocated: { id: string; refundHkd: number }[] = [];
  let remaining = Math.max(0, available);
  let closed = false;
  for (const order of queue) {
    if (!closed && remaining >= order.quantity) {
      remaining -= order.quantity;
      allocatedIds.push(order.id);
      continue;
    }
    closed = true;
    unallocated.push({ id: order.id, refundHkd: order.depositAmountHkd });
  }
  return { allocatedIds, unallocated, remainingQuantity: remaining };
}

export function balanceWindow(arrivalNoticeAt: Date): { balanceDueAt: Date; forfeitDueAt: Date } {
  return {
    balanceDueAt: new Date(arrivalNoticeAt.getTime() + BALANCE_WINDOW_MS),
    forfeitDueAt: new Date(arrivalNoticeAt.getTime() + FORFEIT_WINDOW_MS),
  };
}

export function canPayPreorderBalance(
  order: { phase: string; balanceDueAt: Date | null; balancePaidAt?: Date | null },
  now: Date,
): { ok: true } | { ok: false; error: string } {
  if (order.balancePaidAt) return { ok: false, error: "尾款已付" };
  if (order.phase !== "ARRIVED") return { ok: false, error: "到貨後才可以付尾款" };
  if (!order.balanceDueAt || now.getTime() >= order.balanceDueAt.getTime()) {
    return { ok: false, error: "已超過 14 日補款期限" };
  }
  return { ok: true };
}

export function shouldMarkBalanceOverdue(
  order: { phase: string; balancePaidAt: Date | null; balanceDueAt: Date | null },
  now: Date,
): boolean {
  return (
    order.phase === "ARRIVED" &&
    !order.balancePaidAt &&
    order.balanceDueAt != null &&
    now.getTime() >= order.balanceDueAt.getTime()
  );
}

/**
 * 30 days with no customer contact after the arrival notice forfeits the deposit.
 * Paying the balance counts as contact. A recorded contact stops forfeiture.
 * There is no refund on forfeit. Missing the 14-day pay window alone does not forfeit.
 */
export function shouldForfeitDeposit(
  order: {
    phase: string;
    balancePaidAt: Date | null;
    lastContactAt: Date | null;
    forfeitDueAt: Date | null;
  },
  now: Date,
): boolean {
  if (order.phase !== "ARRIVED" && order.phase !== "BALANCE_OVERDUE") return false;
  if (order.balancePaidAt) return false;
  if (order.lastContactAt) return false;
  if (!order.forfeitDueAt) return false;
  return now.getTime() >= order.forfeitDueAt.getTime();
}

export function customerServiceEmail(envValue?: string | null): string {
  const value = envValue?.trim() ?? "";
  return value.length > 0 ? value : CUSTOMER_SERVICE_EMAIL_PLACEHOLDER;
}

export function arrivalWhatsApp(envValue?: string | null): { href: string; display: string } {
  const href = resolveWhatsAppHref(envValue) ?? "https://wa.me/85266094893";
  const local = whatsappDisplayNumber(href);
  const display = local && local.includes(" ") ? `852 ${local}` : STORE_WHATSAPP_DISPLAY;
  return { href, display };
}

export function buildArrivalNotice(input: {
  orderId: string;
  balanceDueAt: Date;
  whatsappEnv?: string | null;
  customerServiceEmail?: string | null;
}): {
  orderId: string;
  title: string;
  body: string;
  whatsappDisplay: string;
  whatsappHref: string;
  customerServiceEmail: string;
  balanceDueAt: string;
} {
  const whatsapp = arrivalWhatsApp(input.whatsappEnv);
  const email = customerServiceEmail(input.customerServiceEmail);
  const due = formatHkt(input.balanceDueAt);
  return {
    orderId: input.orderId,
    title: "預購到貨通知",
    whatsappDisplay: whatsapp.display,
    whatsappHref: whatsapp.href,
    customerServiceEmail: email,
    balanceDueAt: input.balanceDueAt.toISOString(),
    body: [
      `訂單 ${input.orderId} 的預購商品已到貨。`,
      `請於 ${due} 前（到貨通知起 14 日內）付清尾款，並到店取貨或安排寄出。`,
      `聯絡門市 WhatsApp：${whatsapp.display}（${whatsapp.href}）。`,
      `客服電郵：${email}。`,
      "到貨通知起 30 日內若完全沒有聯絡，訂金將被沒收，不會退回。",
    ].join("\n"),
  };
}

/** Staff may still move the status dropdown. Points accrue only when `paid` is true. */
export function canMarkCompleted(order: {
  status: string;
}): { ok: true } | { ok: false; error: string } {
  if (order.status === "CANCELLED") return { ok: false, error: "已取消的訂單不能標記完成" };
  return { ok: true };
}

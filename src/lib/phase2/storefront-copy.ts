import type { CartItem, ProductVariant, ProductWithVariants } from "@/lib/types";
import { hkdToCents } from "./money";
import { depositAndBalance, TEMPORARY_PREORDER_DEPOSIT_RATE, type PreorderPhase } from "./preorder";

/** Storefront quantity guard for a pre-order line. The API does not cap this. */
export const PREORDER_QUANTITY_CAP = 99;

export const TRANSFER_SESSION_KEY = "tcg-transfer-instructions";

export const POINTS_CLOSED_COPY = [
  "會員積分現時暫停。暫停期間不會累積、不會顯示餘額，亦不能抵扣。",
  "已入帳的積分不會被刪除，也不會把舊的每 HK$10 得 1 分改寫成新規則。",
] as const;

export const EARN_RULE_COPY = [
  "重新開放後，已登入會員的可計金額每滿 HK$100 獲得 1 分，不足 HK$100 的餘數不計（向下取整）。",
  "積分在訂單完成（門市取貨或確認收貨）而且已經付款之後才入帳。付款、結帳或寄出當時不會入帳。",
  "運費、代購手續費及指定特價品不計入可計金額。",
  "訪客結帳不會獲得積分，亦不會顯示個人餘額。",
  "重新開放後，1 分可抵港幣 1 元。暫停期間結帳不能抵扣。",
  "未使用積分會在香港時間每年 12 月 31 日清零。即將到期的數量就是目前餘額。",
  "會員卡分為金卡、黑卡、鑽石卡，按消費額度升級，不按積分。三個門檻由職員設定；未設定齊全之前不會套用任何會員卡。",
] as const;

export const TRANSFER_RULES_COPY = [
  "標準訂單及預購訂金若以轉帳付款，落單後 24 小時仍未入帳會取消。",
  "上傳憑證不會延長這 24 小時。",
  "預購尾款轉帳不受這 24 小時限制，只受收到到貨通知後 14 日的補款期限約束。",
] as const;

export const PREORDER_RULES_COPY = [
  "預購須先登入。一張預購訂單只可以有同一個規格，不能和現貨放在同一購物車。",
  "訂金暫時是商品金額的 50%。運費及代購手續費留在尾款，不計入訂金。",
  "訂金可以用 Stripe 或 FPS／銀行轉帳支付。",
  "Cut-單按完成訂金付款的時間由早到晚分配。未能分配的訂金會全數退回（只記帳，不會經此頁呼叫 Stripe 退款）。",
  "到貨後 14 日內須付清尾款。到貨後 30 日內若完全沒有聯絡而且尾款未付，訂金會被沒收、不退回。",
] as const;

export const PREORDER_PHASE_LABELS: Record<PreorderPhase, string> = {
  DEPOSIT_UNPAID: "訂金未付",
  DEPOSIT_PAID: "已付訂金，等待 cut-單",
  UNALLOCATED_REFUNDED: "未獲分配，訂金已記退款",
  ARRIVED: "已到貨，14 日內可付尾款",
  BALANCE_OVERDUE: "已過 14 日，尾款未付",
  BALANCE_PAID: "尾款已付",
  COMPLETED: "已完成",
  FORFEITED: "訂金已沒收",
  CANCELLED: "已取消",
};

export const LEDGER_TYPE_LABELS = {
  EARN: "入帳",
  CLAWBACK: "扣回",
  EXPIRE: "到期清零",
  ADJUST: "調整",
} as const;

export const PAYEE_FIELDS = [
  ["fpsId", "FPS ID"],
  ["fpsPayeeName", "FPS 收款人"],
  ["bankAccountName", "戶口名稱"],
  ["bankName", "銀行"],
  ["bankAccountNumber", "戶口號碼"],
] as const;

export type PayeeFieldKey = (typeof PAYEE_FIELDS)[number][0];

export type TransferPayee = Record<PayeeFieldKey, string> & { placeholder: boolean };

export type TransferCheckoutView = {
  orderId: string | null;
  paymentId: string;
  amountDue: number;
  currency: string;
  payee: TransferPayee;
  proof: {
    uploadPath: string;
    contentTypes: string[];
    maxBytes: number;
  };
  expiresAt: string | null;
  cancelIfUnpaidAfterHours: number | null;
};

export type CheckoutPaymentChoice = "STRIPE" | "TRANSFER";

export function phaseLabel(phase: string | null | undefined): string {
  if (!phase) return "—";
  return PREORDER_PHASE_LABELS[phase as PreorderPhase] ?? phase;
}

export function ledgerTypeLabel(type: string): string {
  return LEDGER_TYPE_LABELS[type as keyof typeof LEDGER_TYPE_LABELS] ?? type;
}

/** `expiresOn` is a calendar date. Do not shift it through a timezone. */
export function formatExpiryDate(expiresOn: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiresOn);
  if (!match) return expiresOn;
  return `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
}

export function cartQuantityCap(item: { stock: number; isPreorder?: boolean }): number {
  if (item.isPreorder) return PREORDER_QUANTITY_CAP;
  return Math.max(0, item.stock);
}

export function purchasableVariant<T extends { stock: number; price: number; isPreorder?: boolean }>(
  variants: readonly T[],
): T | null {
  return (
    variants.find((variant) => variant.price > 0 && variant.stock > 0 && !variant.isPreorder) ??
    variants.find((variant) => variant.price > 0 && variant.isPreorder) ??
    null
  );
}

/**
 * 商品列表的缺貨。顧客沒有任何可加入的規格時才算缺貨：
 * 沒有「有售價、庫存大於 0、不是預購」的規格，也沒有有售價的預購。
 */
export function productIsOutOfStock<T extends { stock: number; price: number; isPreorder?: boolean }>(
  variants: readonly T[],
): boolean {
  return purchasableVariant(variants) == null;
}

export function variantAvailabilityLabel(variant: {
  stock: number;
  isPreorder?: boolean;
  designatedSale?: boolean;
}): string {
  const parts = [
    variant.isPreorder ? "預購（不扣現貨）" : variant.stock > 0 ? `庫存 ${variant.stock}` : "缺貨",
  ];
  if (variant.designatedSale) parts.push("指定特價，不計積分");
  return parts.join(" · ");
}

export function cartDraftFromProduct(
  product: Pick<ProductWithVariants, "id" | "name" | "type" | "images">,
  variant: ProductVariant,
): Omit<CartItem, "quantity"> {
  return {
    variantId: variant.id,
    productId: product.id,
    name: product.name,
    imageUrl: product.images[0]?.url ?? null,
    condition: variant.condition,
    isFoil: variant.isFoil,
    productType: product.type,
    price: variant.price,
    stock: variant.stock,
    sku: variant.sku,
    isPreorder: Boolean(variant.isPreorder),
    designatedSale: Boolean(variant.designatedSale),
  };
}

export function inspectCart(
  items: readonly { variantId: string; isPreorder?: boolean }[],
): { ok: true; kind: "STANDARD" | "PREORDER" } | { ok: false; error: string } {
  if (items.length === 0) return { ok: false, error: "購物車是空的" };
  const preorder = items.filter((item) => item.isPreorder);
  if (preorder.length === 0) return { ok: true, kind: "STANDARD" };
  if (preorder.length !== items.length) return { ok: false, error: "預購商品請分開結帳" };
  const ids = new Set(items.map((item) => item.variantId));
  if (ids.size !== 1) return { ok: false, error: "每一張預購訂單只可以包含同一規格" };
  return { ok: true, kind: "PREORDER" };
}

export function preorderDepositPreview(input: {
  merchandiseHkd: number;
  shippingHkd: number;
  proxyHkd?: number;
}): { depositHkd: number; balanceHkd: number; rate: number } {
  const quoted = depositAndBalance({
    merchandiseCents: hkdToCents(input.merchandiseHkd),
    shippingCents: hkdToCents(input.shippingHkd),
    proxyCents: hkdToCents(input.proxyHkd ?? 0),
    rate: TEMPORARY_PREORDER_DEPOSIT_RATE,
  });
  return {
    depositHkd: quoted.depositHkd,
    balanceHkd: quoted.balanceHkd,
    rate: TEMPORARY_PREORDER_DEPOSIT_RATE,
  };
}

/**
 * Checkout body for POST /api/checkout.
 * Omitting paymentMethod means Stripe; this helper always sends the choice the buyer made.
 * Points are never redeemed here.
 */
export function buildCheckoutBody(input: {
  email: string;
  shippingMethod: string;
  paymentMethod: CheckoutPaymentChoice;
  items: readonly { variantId: string; quantity: number }[];
}): {
  email: string;
  shippingMethod: string;
  paymentMethod: CheckoutPaymentChoice;
  items: { variantId: string; quantity: number }[];
} {
  return {
    email: input.email.trim(),
    shippingMethod: input.shippingMethod,
    paymentMethod: input.paymentMethod,
    items: input.items.map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
  };
}

export function checkoutBlockReason(input: {
  signedIn: boolean;
  paymentMethod: CheckoutPaymentChoice;
  cart: ReturnType<typeof inspectCart>;
  email: string;
  stripeReady: boolean;
  itemCount: number;
}): string | null {
  if (input.itemCount === 0) return "購物車是空的";
  if (!input.cart.ok) return input.cart.error;
  if (!input.email.trim()) return "請輸入電郵";
  if (input.cart.kind === "PREORDER" && !input.signedIn) return "預購請先登入";
  if (input.paymentMethod === "TRANSFER" && !input.signedIn) return "轉帳付款請先登入";
  if (input.paymentMethod === "STRIPE" && !input.stripeReady) return "Stripe 尚未設定";
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function requiredString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Accept a checkout or balance-transfer payload. Missing payee strings are rejected, not invented. */
export function parseTransferCheckout(payload: unknown, orderId?: string | null): TransferCheckoutView | null {
  if (!isRecord(payload)) return null;
  if (payload.paymentMethod !== "TRANSFER") return null;
  const paymentId = requiredString(payload.paymentId);
  const currency = requiredString(payload.currency);
  const amountDue = typeof payload.amountDue === "number" && Number.isFinite(payload.amountDue) ? payload.amountDue : null;
  if (!paymentId || !currency || amountDue == null) return null;
  if (!isRecord(payload.payee) || !isRecord(payload.proof)) return null;

  const payeeFields = {} as Record<PayeeFieldKey, string>;
  for (const [key] of PAYEE_FIELDS) {
    const value = requiredString(payload.payee[key]);
    if (value == null) return null;
    payeeFields[key] = value;
  }
  if (typeof payload.payee.placeholder !== "boolean") return null;

  const contentTypes = payload.proof.contentTypes;
  const maxBytes = payload.proof.maxBytes;
  const uploadPath = requiredString(payload.proof.uploadPath);
  if (!uploadPath || !Array.isArray(contentTypes) || !contentTypes.every((item) => typeof item === "string")) {
    return null;
  }
  if (typeof maxBytes !== "number" || !Number.isFinite(maxBytes)) return null;

  const explicitOrderId = requiredString(payload.orderId);
  const hours = payload.cancelIfUnpaidAfterHours;
  return {
    orderId: explicitOrderId ?? (orderId ?? null),
    paymentId,
    amountDue,
    currency,
    payee: { ...payeeFields, placeholder: payload.payee.placeholder },
    proof: {
      uploadPath,
      contentTypes,
      maxBytes,
    },
    expiresAt: requiredString(payload.expiresAt),
    cancelIfUnpaidAfterHours: typeof hours === "number" ? hours : null,
  };
}

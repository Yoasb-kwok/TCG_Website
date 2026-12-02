import { centsToHkd, hkdToCents } from "@/lib/phase2/money";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/pos-shared";

/**
 * POS 訂貨（落訂）. This is not the website pre-order on Order.kind = PREORDER.
 * There is no default deposit rate. Staff send an amount, or a rate on this order.
 * SPECIAL_ORDER_DEPOSIT_RATE is optional and has no stand-in value.
 */

export const POS_SPECIAL_ORDER_KIND = "POS_SPECIAL_ORDER" as const;

export const SPECIAL_ORDER_STATUSES = ["OPEN", "DEPOSIT_HELD", "READY", "SETTLED", "CANCELLED"] as const;
export type SpecialOrderStatus = (typeof SPECIAL_ORDER_STATUSES)[number];

export type TenderMethod = PaymentMethod;

export type RuleFailure = {
  ok: false;
  status: number;
  code: string;
  error: string;
};

export type SpecialOrderItem = {
  id: string;
  variantId: string | null;
  name: string;
  sku: string | null;
  quantity: number;
  unitPrice: number;
  lineTotalHkd: number;
  sortIndex: number;
};

export type SpecialOrderPayment = {
  id: string;
  purpose: "DEPOSIT" | "BALANCE";
  method: TenderMethod;
  amount: number;
  note: string;
  createdAt: string;
};

export type SpecialOrder = {
  id: string;
  status: SpecialOrderStatus;
  customerName: string;
  customerPhone: string;
  pokemonId: string;
  email: string;
  userId: string | null;
  note: string;
  items: SpecialOrderItem[];
  merchandiseHkd: number;
  depositRate: number | null;
  depositHkd: number;
  balanceHkd: number;
  depositPaidHkd: number;
  balancePaidHkd: number;
  depositRefundHkd: number | null;
  depositMethod: TenderMethod | null;
  balanceMethod: TenderMethod | null;
  depositPaidAt: string | null;
  readyAt: string | null;
  settledAt: string | null;
  cancelledAt: string | null;
  allocateStock: boolean;
  payments: SpecialOrderPayment[];
  createdAt: string;
  updatedAt: string;
};

export type StockLine = { variantId: string; quantity: number };

const LIMITS = {
  name: 80,
  phone: 40,
  pokemonId: 64,
  email: 120,
  note: 500,
  itemName: 160,
  sku: 80,
  items: 50,
  quantity: 9999,
  unitPrice: 1_000_000,
};

export function readSpecialOrderDepositRate(envValue: string | null | undefined): number | null {
  if (envValue == null) return null;
  const trimmed = envValue.trim();
  if (!trimmed) return null;
  const rate = Number(trimmed);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1) return null;
  return rate;
}

function fail(status: number, code: string, error: string): RuleFailure {
  return { ok: false, status, code, error };
}

function money(value: number): number {
  return centsToHkd(hkdToCents(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function trimmed(value: unknown, max: number, label: string): { ok: true; value: string } | RuleFailure {
  if (value == null) return { ok: true, value: "" };
  if (typeof value !== "string") return fail(400, "VALIDATION", `${label}格式不正確`);
  const text = value.trim();
  if (text.length > max) return fail(400, "VALIDATION", `${label}不可超過 ${max} 個字元`);
  if (/[\u0000-\u001F]/.test(text)) return fail(400, "VALIDATION", `${label}格式不正確`);
  return { ok: true, value: text };
}

function optionalId(value: unknown, label: string): { ok: true; value: string | null } | RuleFailure {
  if (value == null || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return fail(400, "VALIDATION", `${label}格式不正確`);
  const text = value.trim();
  if (!text) return { ok: true, value: null };
  if (text.length > 64 || /[\u0000-\u001F]/.test(text)) return fail(400, "VALIDATION", `${label}格式不正確`);
  return { ok: true, value: text };
}

export function parseItems(value: unknown): { ok: true; items: Omit<SpecialOrderItem, "id" | "sortIndex">[] } | RuleFailure {
  if (!Array.isArray(value) || value.length === 0) {
    return fail(400, "EMPTY_ITEMS", "請至少加入一項貨品");
  }
  if (value.length > LIMITS.items) return fail(400, "VALIDATION", `貨品不可超過 ${LIMITS.items} 項`);
  const items: Omit<SpecialOrderItem, "id" | "sortIndex">[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) return fail(400, "ITEM_INVALID", "貨品格式不正確");
    const name = trimmed(raw.name, LIMITS.itemName, "貨品名稱");
    if (!name.ok) return name;
    if (!name.value) return fail(400, "ITEM_INVALID", "請填寫貨品名稱");
    const sku = trimmed(raw.sku, LIMITS.sku, "SKU");
    if (!sku.ok) return sku;
    const variantId = optionalId(raw.variantId, "貨品規格");
    if (!variantId.ok) return variantId;
    if (typeof raw.quantity !== "number" || !Number.isInteger(raw.quantity) || raw.quantity < 1 || raw.quantity > LIMITS.quantity) {
      return fail(400, "ITEM_INVALID", "數量必須是 1 或以上的整數");
    }
    if (typeof raw.unitPrice !== "number" || !Number.isFinite(raw.unitPrice) || raw.unitPrice < 0 || raw.unitPrice > LIMITS.unitPrice) {
      return fail(400, "ITEM_INVALID", "單價不正確");
    }
    const unitPrice = money(raw.unitPrice);
    const lineTotalHkd = centsToHkd(hkdToCents(unitPrice) * raw.quantity);
    items.push({
      variantId: variantId.value,
      name: name.value,
      sku: sku.value || null,
      quantity: raw.quantity,
      unitPrice,
      lineTotalHkd,
    });
  }
  return { ok: true, items };
}

export function merchandiseCents(items: { lineTotalHkd: number }[]): number {
  return items.reduce((sum, item) => sum + hkdToCents(item.lineTotalHkd), 0);
}

export type Quote = {
  merchandiseHkd: number;
  depositRate: number | null;
  depositHkd: number;
  balanceHkd: number;
};

export function quoteSpecialOrder(input: {
  items: { lineTotalHkd: number }[];
  depositHkd?: number;
  depositRate?: number;
  configuredRate: number | null;
}): { ok: true; quote: Quote } | RuleFailure {
  const totalCents = merchandiseCents(input.items);
  const hasAmount = input.depositHkd !== undefined;
  const hasRate = input.depositRate !== undefined;
  let rate: number | null = null;
  let depositCents: number;

  if (hasRate) {
    if (typeof input.depositRate !== "number" || !Number.isFinite(input.depositRate) || input.depositRate <= 0 || input.depositRate > 1) {
      return fail(400, "RATE_INVALID", "訂金比率必須是大於 0、小於或等於 1 的小數");
    }
    rate = input.depositRate;
  }

  if (hasAmount) {
    if (typeof input.depositHkd !== "number" || !Number.isFinite(input.depositHkd)) {
      return fail(400, "VALIDATION", "訂金金額不正確");
    }
    if (input.depositHkd < 0) return fail(400, "VALIDATION", "訂金不可以是負數");
    depositCents = hkdToCents(input.depositHkd);
    if (rate != null) {
      const fromRate = Math.round(totalCents * rate);
      if (fromRate !== depositCents) {
        return fail(400, "RATE_AMOUNT_MISMATCH", "訂金金額與訂金比率不一致");
      }
    } else {
      rate = null;
    }
  } else if (rate != null) {
    depositCents = Math.round(totalCents * rate);
  } else if (input.configuredRate != null) {
    rate = input.configuredRate;
    depositCents = Math.round(totalCents * rate);
  } else {
    return fail(400, "DEPOSIT_UNSET", "尚未設定落訂訂金。請填寫 depositHkd，或待 Boss 設定 SPECIAL_ORDER_DEPOSIT_RATE");
  }

  if (depositCents > totalCents) {
    return fail(400, "DEPOSIT_EXCEEDS_TOTAL", "訂金不可以高於貨品金額");
  }

  return {
    ok: true,
    quote: {
      merchandiseHkd: centsToHkd(totalCents),
      depositRate: rate,
      depositHkd: centsToHkd(depositCents),
      balanceHkd: centsToHkd(totalCents - depositCents),
    },
  };
}

function parseCustomer(raw: Record<string, unknown>, requireName: boolean) {
  const customerName = trimmed(raw.customerName, LIMITS.name, "客人姓名");
  if (!customerName.ok) return customerName;
  if (requireName && !customerName.value) return fail(400, "CUSTOMER_NAME_REQUIRED", "請填寫客人姓名");
  const customerPhone = trimmed(raw.customerPhone, LIMITS.phone, "電話");
  if (!customerPhone.ok) return customerPhone;
  const pokemonId = trimmed(raw.pokemonId, LIMITS.pokemonId, "Pokémon ID");
  if (!pokemonId.ok) return pokemonId;
  const email = trimmed(raw.email, LIMITS.email, "電郵");
  if (!email.ok) return email;
  if (email.value && !/^[^\s@]+@[^\s@]+$/.test(email.value)) {
    return fail(400, "VALIDATION", "電郵格式不正確");
  }
  const userId = optionalId(raw.userId, "會員");
  if (!userId.ok) return userId;
  return {
    ok: true as const,
    customerName: customerName.value,
    customerPhone: customerPhone.value,
    pokemonId: pokemonId.value,
    email: email.value,
    userId: userId.value,
  };
}

export type CreateDraft = {
  customerName: string;
  customerPhone: string;
  pokemonId: string;
  email: string;
  userId: string | null;
  note: string;
  items: Omit<SpecialOrderItem, "id" | "sortIndex">[];
  quote: Quote;
};

export function parseCreateBody(body: unknown, configuredRate: number | null): { ok: true; draft: CreateDraft } | RuleFailure {
  if (!isRecord(body)) return fail(400, "VALIDATION", "資料格式不正確");
  const customer = parseCustomer(body, true);
  if (!customer.ok) return customer;
  const note = trimmed(body.note, LIMITS.note, "備註");
  if (!note.ok) return note;
  const items = parseItems(body.items);
  if (!items.ok) return items;
  const quote = quoteSpecialOrder({
    items: items.items,
    depositHkd: body.depositHkd === undefined ? undefined : (body.depositHkd as number),
    depositRate: body.depositRate === undefined ? undefined : (body.depositRate as number),
    configuredRate,
  });
  if (!quote.ok) return quote;
  return {
    ok: true,
    draft: {
      customerName: customer.customerName,
      customerPhone: customer.customerPhone,
      pokemonId: customer.pokemonId,
      email: customer.email,
      userId: customer.userId,
      note: note.value,
      items: items.items,
      quote: quote.quote,
    },
  };
}

export function buildSpecialOrder(
  draft: CreateDraft,
  options: { id: string; now: Date; nextId?: () => string },
): SpecialOrder {
  const nextId = options.nextId ?? (() => crypto.randomUUID());
  const now = options.now.toISOString();
  return {
    id: options.id,
    status: "OPEN",
    customerName: draft.customerName,
    customerPhone: draft.customerPhone,
    pokemonId: draft.pokemonId,
    email: draft.email,
    userId: draft.userId,
    note: draft.note,
    items: draft.items.map((item, sortIndex) => ({ ...item, id: nextId(), sortIndex })),
    merchandiseHkd: draft.quote.merchandiseHkd,
    depositRate: draft.quote.depositRate,
    depositHkd: draft.quote.depositHkd,
    balanceHkd: draft.quote.balanceHkd,
    depositPaidHkd: 0,
    balancePaidHkd: 0,
    depositRefundHkd: null,
    depositMethod: null,
    balanceMethod: null,
    depositPaidAt: null,
    readyAt: null,
    settledAt: null,
    cancelledAt: null,
    allocateStock: false,
    payments: [],
    createdAt: now,
    updatedAt: now,
  };
}

export type UpdatePatch = {
  customerName?: string;
  customerPhone?: string;
  pokemonId?: string;
  email?: string;
  userId?: string | null;
  note?: string;
  items?: Omit<SpecialOrderItem, "id" | "sortIndex">[];
  depositHkd?: number;
  depositRate?: number | null;
  hasDepositHkd: boolean;
  hasDepositRate: boolean;
};

export function parseUpdateBody(body: unknown): { ok: true; patch: UpdatePatch } | RuleFailure {
  if (!isRecord(body)) return fail(400, "VALIDATION", "資料格式不正確");
  const patch: UpdatePatch = { hasDepositHkd: "depositHkd" in body, hasDepositRate: "depositRate" in body };
  if ("customerName" in body || "customerPhone" in body || "pokemonId" in body || "email" in body || "userId" in body) {
    const customer = parseCustomer(
      {
        customerName: "customerName" in body ? body.customerName : "保留",
        customerPhone: body.customerPhone,
        pokemonId: body.pokemonId,
        email: body.email,
        userId: body.userId,
      },
      "customerName" in body,
    );
    if (!customer.ok) return customer;
    if ("customerName" in body) patch.customerName = customer.customerName;
    if ("customerPhone" in body) patch.customerPhone = customer.customerPhone;
    if ("pokemonId" in body) patch.pokemonId = customer.pokemonId;
    if ("email" in body) patch.email = customer.email;
    if ("userId" in body) patch.userId = customer.userId;
  }
  if ("note" in body) {
    const note = trimmed(body.note, LIMITS.note, "備註");
    if (!note.ok) return note;
    patch.note = note.value;
  }
  if ("items" in body) {
    const items = parseItems(body.items);
    if (!items.ok) return items;
    patch.items = items.items;
  }
  if (patch.hasDepositHkd) {
    if (typeof body.depositHkd !== "number" || !Number.isFinite(body.depositHkd)) {
      return fail(400, "VALIDATION", "訂金金額不正確");
    }
    patch.depositHkd = body.depositHkd;
  }
  if (patch.hasDepositRate) {
    if (body.depositRate == null) patch.depositRate = null;
    else if (typeof body.depositRate !== "number" || !Number.isFinite(body.depositRate)) {
      return fail(400, "RATE_INVALID", "訂金比率必須是大於 0、小於或等於 1 的小數");
    } else patch.depositRate = body.depositRate;
  }
  return { ok: true, patch };
}

function parseTender(value: unknown): { ok: true; method: TenderMethod } | RuleFailure {
  if (typeof value !== "string" || !PAYMENT_METHODS.includes(value as TenderMethod)) {
    return fail(400, "VALIDATION", "請選擇付款方式");
  }
  return { ok: true, method: value as TenderMethod };
}

function parseNote(value: unknown): { ok: true; note: string } | RuleFailure {
  const note = trimmed(value, LIMITS.note, "備註");
  if (!note.ok) return note;
  return { ok: true, note: note.value };
}

export function parseDepositBody(body: unknown): { ok: true; amountHkd: number; method: TenderMethod; note: string } | RuleFailure {
  if (!isRecord(body)) return fail(400, "VALIDATION", "資料格式不正確");
  if (typeof body.amountHkd !== "number" || !Number.isFinite(body.amountHkd) || body.amountHkd < 0) {
    return fail(400, "VALIDATION", "訂金金額不正確");
  }
  const method = parseTender(body.method);
  if (!method.ok) return method;
  const note = parseNote(body.note);
  if (!note.ok) return note;
  return { ok: true, amountHkd: money(body.amountHkd), method: method.method, note: note.note };
}

export function parseReadyBody(body: unknown): { ok: true; note?: string } | RuleFailure {
  if (body == null) return { ok: true };
  if (!isRecord(body)) return fail(400, "VALIDATION", "資料格式不正確");
  if (!("note" in body)) return { ok: true };
  const note = parseNote(body.note);
  if (!note.ok) return note;
  return { ok: true, note: note.note };
}

export function parseSettleBody(
  body: unknown,
): { ok: true; amountHkd: number; method: TenderMethod; allocateStock: boolean; allowUntracked: boolean; note: string } | RuleFailure {
  if (!isRecord(body)) return fail(400, "VALIDATION", "資料格式不正確");
  if (typeof body.amountHkd !== "number" || !Number.isFinite(body.amountHkd) || body.amountHkd < 0) {
    return fail(400, "VALIDATION", "尾款金額不正確");
  }
  const method = parseTender(body.method);
  if (!method.ok) return method;
  if (body.allocateStock !== undefined && typeof body.allocateStock !== "boolean") {
    return fail(400, "VALIDATION", "allocateStock 必須是布林值");
  }
  if (body.allowUntracked !== undefined && typeof body.allowUntracked !== "boolean") {
    return fail(400, "VALIDATION", "allowUntracked 必須是布林值");
  }
  const note = parseNote(body.note);
  if (!note.ok) return note;
  return {
    ok: true,
    amountHkd: money(body.amountHkd),
    method: method.method,
    allocateStock: body.allocateStock === true,
    allowUntracked: body.allowUntracked === true,
    note: note.note,
  };
}

export function parseCancelBody(body: unknown): { ok: true; depositRefundHkd?: number; note: string } | RuleFailure {
  if (body == null) return { ok: true, note: "" };
  if (!isRecord(body)) return fail(400, "VALIDATION", "資料格式不正確");
  const note = parseNote(body.note);
  if (!note.ok) return note;
  if (!("depositRefundHkd" in body) || body.depositRefundHkd === undefined) {
    return { ok: true, note: note.note };
  }
  if (typeof body.depositRefundHkd !== "number" || !Number.isFinite(body.depositRefundHkd) || body.depositRefundHkd < 0) {
    return fail(400, "VALIDATION", "退訂金額不正確");
  }
  return { ok: true, depositRefundHkd: money(body.depositRefundHkd), note: note.note };
}

function cloneOrder(order: SpecialOrder): SpecialOrder {
  return structuredClone(order);
}

function terminal(status: SpecialOrderStatus) {
  return status === "SETTLED" || status === "CANCELLED";
}

function withItems(order: SpecialOrder, items: Omit<SpecialOrderItem, "id" | "sortIndex">[], nextId: () => string): SpecialOrder {
  return {
    ...order,
    items: items.map((item, sortIndex) => ({ ...item, id: nextId(), sortIndex })),
  };
}

function applyQuote(order: SpecialOrder, quote: Quote): SpecialOrder {
  return {
    ...order,
    merchandiseHkd: quote.merchandiseHkd,
    depositRate: quote.depositRate,
    depositHkd: quote.depositHkd,
    balanceHkd: quote.balanceHkd,
  };
}

export function stockPlanFromItems(items: { variantId: string | null; quantity: number }[]): StockLine[] {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (!item.variantId) continue;
    totals.set(item.variantId, (totals.get(item.variantId) ?? 0) + item.quantity);
  }
  return [...totals.entries()].map(([variantId, quantity]) => ({ variantId, quantity }));
}

export type TransitionResult = {
  ok: true;
  order: SpecialOrder;
  stockPlan: StockLine[] | null;
  allowUntracked: boolean;
};

function touch(order: SpecialOrder, now: Date): SpecialOrder {
  return { ...order, updatedAt: now.toISOString() };
}

export function applySpecialOrderUpdate(
  order: SpecialOrder,
  patch: UpdatePatch,
  now: Date,
  nextId: () => string = () => crypto.randomUUID(),
): TransitionResult | RuleFailure {
  if (terminal(order.status)) return fail(409, "INVALID_STATUS", "已結清或已取消的落訂單不能再改");
  const commercial = patch.items !== undefined || patch.hasDepositHkd || patch.hasDepositRate;
  if (commercial && order.status !== "OPEN") {
    return fail(409, "INVALID_STATUS", "已收訂金之後不能再改貨品或訂金");
  }
  let next = cloneOrder(order);
  if (patch.customerName !== undefined) next.customerName = patch.customerName;
  if (patch.customerPhone !== undefined) next.customerPhone = patch.customerPhone;
  if (patch.pokemonId !== undefined) next.pokemonId = patch.pokemonId;
  if (patch.email !== undefined) next.email = patch.email;
  if (patch.userId !== undefined) next.userId = patch.userId;
  if (patch.note !== undefined) next.note = patch.note;
  if (!next.customerName) return fail(400, "CUSTOMER_NAME_REQUIRED", "請填寫客人姓名");

  if (commercial) {
    if (patch.items) next = withItems(next, patch.items, nextId);
    const quoteInput: {
      items: { lineTotalHkd: number }[];
      depositHkd?: number;
      depositRate?: number;
      configuredRate: number | null;
    } = { items: next.items, configuredRate: null };
    if (patch.hasDepositHkd) quoteInput.depositHkd = patch.depositHkd;
    else if (patch.hasDepositRate && patch.depositRate == null) quoteInput.depositHkd = next.depositHkd;
    else if (!patch.hasDepositRate && next.depositRate == null) quoteInput.depositHkd = next.depositHkd;

    if (patch.hasDepositRate && patch.depositRate != null) quoteInput.depositRate = patch.depositRate;
    else if (!patch.hasDepositHkd && !patch.hasDepositRate && next.depositRate != null) quoteInput.depositRate = next.depositRate;

    const quote = quoteSpecialOrder(quoteInput);
    if (!quote.ok) return quote;
    next = applyQuote(next, quote.quote);
  }
  return { ok: true, order: touch(next, now), stockPlan: null, allowUntracked: false };
}

export function applyDeposit(
  order: SpecialOrder,
  input: { amountHkd: number; method: TenderMethod; note: string },
  now: Date,
  nextId: () => string = () => crypto.randomUUID(),
): TransitionResult | RuleFailure {
  if (order.status !== "OPEN") return fail(409, "INVALID_STATUS", "這張落訂單已經收過訂金");
  if (hkdToCents(input.amountHkd) !== hkdToCents(order.depositHkd)) {
    return fail(409, "AMOUNT_MISMATCH", "實收訂金必須等於落訂單上的訂金");
  }
  const next = touch(cloneOrder(order), now);
  next.status = "DEPOSIT_HELD";
  next.depositPaidHkd = order.depositHkd;
  next.depositMethod = input.method;
  next.depositPaidAt = now.toISOString();
  next.payments = [
    ...next.payments,
    {
      id: nextId(),
      purpose: "DEPOSIT",
      method: input.method,
      amount: order.depositHkd,
      note: input.note,
      createdAt: now.toISOString(),
    },
  ];
  return { ok: true, order: next, stockPlan: null, allowUntracked: false };
}

export function applyReady(order: SpecialOrder, input: { note?: string }, now: Date): TransitionResult | RuleFailure {
  if (order.status !== "DEPOSIT_HELD") return fail(409, "INVALID_STATUS", "要先記下訂金，才可以標記可取");
  const next = touch(cloneOrder(order), now);
  next.status = "READY";
  next.readyAt = now.toISOString();
  if (input.note !== undefined) next.note = input.note;
  return { ok: true, order: next, stockPlan: null, allowUntracked: false };
}

export function applySettle(
  order: SpecialOrder,
  input: { amountHkd: number; method: TenderMethod; allocateStock: boolean; allowUntracked: boolean; note: string },
  now: Date,
  nextId: () => string = () => crypto.randomUUID(),
): TransitionResult | RuleFailure {
  if (order.status !== "DEPOSIT_HELD" && order.status !== "READY") {
    return fail(409, "INVALID_STATUS", "要先記下訂金，才可以收取尾款");
  }
  if (hkdToCents(input.amountHkd) !== hkdToCents(order.balanceHkd)) {
    return fail(409, "AMOUNT_MISMATCH", "實收尾款必須等於落訂單上的尾款");
  }
  let stockPlan: StockLine[] | null = null;
  if (input.allocateStock) {
    if (order.items.some((item) => !item.variantId)) {
      return fail(400, "STOCK_VARIANT_REQUIRED", "有貨品沒有對應規格，不能扣庫存");
    }
    stockPlan = stockPlanFromItems(order.items);
  }
  const next = touch(cloneOrder(order), now);
  next.status = "SETTLED";
  next.balancePaidHkd = order.balanceHkd;
  next.balanceMethod = input.method;
  next.settledAt = now.toISOString();
  next.allocateStock = input.allocateStock;
  next.payments = [
    ...next.payments,
    {
      id: nextId(),
      purpose: "BALANCE",
      method: input.method,
      amount: order.balanceHkd,
      note: input.note,
      createdAt: now.toISOString(),
    },
  ];
  return { ok: true, order: next, stockPlan, allowUntracked: input.allowUntracked };
}

export function applyCancel(
  order: SpecialOrder,
  input: { depositRefundHkd?: number; note: string },
  now: Date,
): TransitionResult | RuleFailure {
  if (order.status !== "OPEN" && order.status !== "DEPOSIT_HELD" && order.status !== "READY") {
    return fail(409, "INVALID_STATUS", "已結清或已取消的落訂單不能再取消");
  }
  const paid = hkdToCents(order.depositPaidHkd);
  if (paid === 0) {
    if (input.depositRefundHkd !== undefined && hkdToCents(input.depositRefundHkd) !== 0) {
      return fail(400, "REFUND_EXCEEDS_DEPOSIT", "尚未收取訂金，退訂金額只能是 0");
    }
  } else if (input.depositRefundHkd === undefined) {
    return fail(400, "REFUND_REQUIRED", "已收訂金。取消時必須填寫 depositRefundHkd，API 不會代為決定退多少");
  } else if (hkdToCents(input.depositRefundHkd) > paid) {
    return fail(400, "REFUND_EXCEEDS_DEPOSIT", "退訂金額不可以高於已收訂金");
  }
  const next = touch(cloneOrder(order), now);
  next.status = "CANCELLED";
  next.cancelledAt = now.toISOString();
  next.depositRefundHkd = paid === 0 ? 0 : (input.depositRefundHkd ?? 0);
  if (input.note) next.note = input.note;
  return { ok: true, order: next, stockPlan: null, allowUntracked: false };
}

export function outstandingHkd(order: Pick<SpecialOrder, "status" | "depositHkd" | "depositPaidHkd" | "balanceHkd" | "balancePaidHkd">): number {
  if (order.status === "SETTLED" || order.status === "CANCELLED") return 0;
  const depositLeft = Math.max(0, hkdToCents(order.depositHkd) - hkdToCents(order.depositPaidHkd));
  const balanceLeft = Math.max(0, hkdToCents(order.balanceHkd) - hkdToCents(order.balancePaidHkd));
  return centsToHkd(depositLeft + balanceLeft);
}

export function presentSpecialOrder(order: SpecialOrder, audience: "staff" | "customer" = "staff") {
  const staff = audience === "staff";
  return {
    id: order.id,
    kind: POS_SPECIAL_ORDER_KIND,
    status: order.status,
    customer: {
      userId: order.userId,
      name: order.customerName,
      phone: order.customerPhone,
      pokemonId: order.pokemonId,
      email: order.email,
    },
    items: order.items.map((item) => ({
      id: item.id,
      variantId: item.variantId,
      name: item.name,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotalHkd: item.lineTotalHkd,
    })),
    merchandiseHkd: order.merchandiseHkd,
    depositRate: order.depositRate,
    depositHkd: order.depositHkd,
    balanceHkd: order.balanceHkd,
    depositPaidHkd: order.depositPaidHkd,
    balancePaidHkd: order.balancePaidHkd,
    depositRefundHkd: order.depositRefundHkd,
    outstandingHkd: outstandingHkd(order),
    depositMethod: order.depositMethod,
    balanceMethod: order.balanceMethod,
    depositPaidAt: order.depositPaidAt,
    readyAt: order.readyAt,
    settledAt: order.settledAt,
    cancelledAt: order.cancelledAt,
    allocateStock: order.allocateStock,
    stockEffect: order.status === "SETTLED" && order.allocateStock ? ("ALLOCATED" as const) : ("NONE" as const),
    ...(staff ? { note: order.note } : {}),
    payments: order.payments.map((payment) => ({
      id: payment.id,
      purpose: payment.purpose,
      method: payment.method,
      amount: payment.amount,
      createdAt: payment.createdAt,
      ...(staff ? { note: payment.note } : {}),
    })),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

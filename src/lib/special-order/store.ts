import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { centsToHkd, hkdToCents } from "@/lib/phase2/money";
import type { PaymentMethod } from "@/lib/pos-shared";
import { databaseUnavailable, type ApiFailure } from "@/lib/http-json";
import { InventoryAbort, isMissingInventoryTable, outboundInTransaction } from "@/lib/inventory/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import {
  applyCancel,
  applyDeposit,
  applyReady,
  applySettle,
  applySpecialOrderUpdate,
  buildSpecialOrder,
  parseCancelBody,
  parseCreateBody,
  parseDepositBody,
  parseReadyBody,
  parseSettleBody,
  parseUpdateBody,
  presentSpecialOrder,
  readSpecialOrderDepositRate,
  SPECIAL_ORDER_STATUSES,
  type SpecialOrder,
  type SpecialOrderStatus,
  type UpdatePatch,
} from "./rules";

type Db = PrismaClient;

const include = {
  items: { orderBy: { sortIndex: "asc" as const } },
  payments: { orderBy: { createdAt: "asc" as const } },
};

const migrationRequired: ApiFailure = {
  ok: false,
  status: 503,
  code: "MIGRATION_REQUIRED",
  error: "落訂／FIFO 資料表未就緒，請先執行 npm run db:migrate",
};

type OrderRow = Awaited<ReturnType<Db["posSpecialOrder"]["findFirstOrThrow"]>> & {
  items: {
    id: string;
    variantId: string | null;
    name: string;
    sku: string | null;
    quantity: number;
    unitPrice: number;
    sortIndex: number;
  }[];
  payments: {
    id: string;
    purpose: "DEPOSIT" | "BALANCE";
    method: PaymentMethod;
    amount: number;
    note: string;
    createdAt: Date;
  }[];
};

function toDomain(row: OrderRow): SpecialOrder {
  return {
    id: row.id,
    status: row.status,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    pokemonId: row.pokemonId,
    email: row.email,
    userId: row.userId,
    note: row.note,
    items: row.items.map((item) => ({
      id: item.id,
      variantId: item.variantId,
      name: item.name,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotalHkd: centsToHkd(hkdToCents(item.unitPrice) * item.quantity),
      sortIndex: item.sortIndex,
    })),
    merchandiseHkd: row.merchandiseHkd,
    depositRate: row.depositRate,
    depositHkd: row.depositHkd,
    balanceHkd: row.balanceHkd,
    depositPaidHkd: row.depositPaidHkd,
    balancePaidHkd: row.balancePaidHkd,
    depositRefundHkd: row.depositRefundHkd,
    depositMethod: row.depositMethod,
    balanceMethod: row.balanceMethod,
    depositPaidAt: row.depositPaidAt?.toISOString() ?? null,
    readyAt: row.readyAt?.toISOString() ?? null,
    settledAt: row.settledAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    allocateStock: row.allocateStock,
    payments: row.payments.map((payment) => ({
      id: payment.id,
      purpose: payment.purpose,
      method: payment.method,
      amount: payment.amount,
      note: payment.note,
      createdAt: payment.createdAt.toISOString(),
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDate(value: string | null) {
  return value ? new Date(value) : null;
}

async function requireKnownUser(prisma: { user: Db["user"] }, userId: string | null) {
  if (!userId) return null;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return { ok: false as const, status: 404, code: "USER_NOT_FOUND", error: "找不到這位會員" };
  return null;
}

async function requireKnownVariants(prisma: { productVariant: Db["productVariant"] }, variantIds: string[]) {
  const unique = [...new Set(variantIds)];
  if (unique.length === 0) return null;
  const found = await prisma.productVariant.findMany({ where: { id: { in: unique } }, select: { id: true } });
  if (found.length !== unique.length) {
    return { ok: false as const, status: 404, code: "VARIANT_NOT_FOUND", error: "找不到貨品規格" };
  }
  return null;
}

export async function createSpecialOrder(body: unknown, audience: "staff" | "customer" = "staff") {
  if (!isDatabaseConfigured()) return databaseUnavailable();
  const parsed = parseCreateBody(body, readSpecialOrderDepositRate(process.env.SPECIAL_ORDER_DEPOSIT_RATE));
  if (!parsed.ok) return parsed;
  const prisma = getPrisma();
  try {
    const userError = await requireKnownUser(prisma, parsed.draft.userId);
    if (userError) return userError;
    const variantError = await requireKnownVariants(
      prisma,
      parsed.draft.items.flatMap((item) => (item.variantId ? [item.variantId] : [])),
    );
    if (variantError) return variantError;
    const order = buildSpecialOrder(parsed.draft, { id: randomUUID(), now: new Date() });
    const created = await prisma.posSpecialOrder.create({
      data: {
        id: order.id,
        status: "OPEN",
        userId: order.userId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        pokemonId: order.pokemonId,
        email: order.email,
        note: order.note,
        merchandiseHkd: order.merchandiseHkd,
        depositRate: order.depositRate,
        depositHkd: order.depositHkd,
        balanceHkd: order.balanceHkd,
        items: {
          create: order.items.map((item) => ({
            id: item.id,
            variantId: item.variantId,
            name: item.name,
            sku: item.sku,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            sortIndex: item.sortIndex,
          })),
        },
      },
      include,
    });
    return { ok: true as const, order: presentSpecialOrder(toDomain(created as OrderRow), audience) };
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export async function listSpecialOrders(input: {
  status?: string | null;
  phone?: string | null;
  q?: string | null;
  page?: number;
  limit?: number;
  userId?: string;
  audience: "staff" | "customer";
}) {
  if (!isDatabaseConfigured()) return databaseUnavailable();
  if (input.status && !SPECIAL_ORDER_STATUSES.includes(input.status as SpecialOrderStatus)) {
    return { ok: false as const, status: 400, code: "VALIDATION", error: "狀態不正確" };
  }
  const page = Number.isFinite(input.page) && (input.page ?? 0) > 0 ? Math.floor(input.page as number) : 1;
  const limit = Math.min(100, Math.max(1, Number.isFinite(input.limit) ? Math.floor(input.limit as number) : 50));
  const q = input.q?.trim();
  const phone = input.phone?.trim();
  const prisma = getPrisma();
  try {
    const where = {
      ...(input.userId ? { userId: input.userId } : {}),
      ...(input.status ? { status: input.status as SpecialOrderStatus } : {}),
      ...(phone ? { customerPhone: { contains: phone } } : {}),
      ...(q
        ? {
            OR: [
              { customerName: { contains: q, mode: "insensitive" as const } },
              { customerPhone: { contains: q } },
              { pokemonId: { contains: q, mode: "insensitive" as const } },
              { email: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.posSpecialOrder.findMany({
        where,
        include,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.posSpecialOrder.count({ where }),
    ]);
    return {
      ok: true as const,
      orders: rows.map((row) => presentSpecialOrder(toDomain(row as OrderRow), input.audience)),
      page,
      limit,
      total,
    };
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export async function getSpecialOrder(id: string, audience: "staff" | "customer", userId?: string) {
  if (!isDatabaseConfigured()) return databaseUnavailable();
  const prisma = getPrisma();
  try {
    const row = await prisma.posSpecialOrder.findUnique({ where: { id }, include });
    if (!row || (userId !== undefined && row.userId !== userId)) {
      return { ok: false as const, status: 404, code: "NOT_FOUND", error: "找不到這張落訂單" };
    }
    return { ok: true as const, order: presentSpecialOrder(toDomain(row as OrderRow), audience) };
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

type Transition = { ok: true; order: SpecialOrder; stockPlan: { variantId: string; quantity: number }[] | null; allowUntracked: boolean };

async function saveTransition(
  id: string,
  audience: "staff" | "customer",
  run: (order: SpecialOrder, now: Date) => Transition | ApiFailure,
  patch?: UpdatePatch,
) {
  if (!isDatabaseConfigured()) return databaseUnavailable();
  const prisma = getPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.posSpecialOrder.findUnique({ where: { id }, include });
      if (!row) return { ok: false as const, status: 404, code: "NOT_FOUND", error: "找不到這張落訂單" };
      const current = toDomain(row as OrderRow);
      const now = new Date();
      const outcome = run(current, now);
      if (!outcome.ok) return outcome;
      if (outcome.order.userId && outcome.order.userId !== current.userId) {
        const userError = await requireKnownUser(tx, outcome.order.userId);
        if (userError) return userError;
      }
      const itemsChanged =
        patch?.items !== undefined ||
        outcome.order.items.length !== current.items.length ||
        outcome.order.items.some((item) => !current.items.some((existing) => existing.id === item.id));
      if (itemsChanged) {
        const variantError = await requireKnownVariants(
          tx,
          outcome.order.items.flatMap((item) => (item.variantId ? [item.variantId] : [])),
        );
        if (variantError) return variantError;
      }

      const inventoryLines = [];
      if (outcome.stockPlan) {
        for (const line of outcome.stockPlan) {
          inventoryLines.push(
            await outboundInTransaction(tx, {
              variantId: line.variantId,
              quantity: line.quantity,
              reason: "SPECIAL_ORDER",
              allowUntracked: outcome.allowUntracked,
              specialOrderId: id,
            }),
          );
        }
      }

      const written = await tx.posSpecialOrder.updateMany({
        where: { id, status: current.status },
        data: {
          status: outcome.order.status,
          userId: outcome.order.userId,
          customerName: outcome.order.customerName,
          customerPhone: outcome.order.customerPhone,
          pokemonId: outcome.order.pokemonId,
          email: outcome.order.email,
          note: outcome.order.note,
          merchandiseHkd: outcome.order.merchandiseHkd,
          depositRate: outcome.order.depositRate,
          depositHkd: outcome.order.depositHkd,
          balanceHkd: outcome.order.balanceHkd,
          depositPaidHkd: outcome.order.depositPaidHkd,
          balancePaidHkd: outcome.order.balancePaidHkd,
          depositRefundHkd: outcome.order.depositRefundHkd,
          depositMethod: outcome.order.depositMethod,
          balanceMethod: outcome.order.balanceMethod,
          depositPaidAt: toDate(outcome.order.depositPaidAt),
          readyAt: toDate(outcome.order.readyAt),
          settledAt: toDate(outcome.order.settledAt),
          cancelledAt: toDate(outcome.order.cancelledAt),
          allocateStock: outcome.order.allocateStock,
          updatedAt: now,
        },
      });
      if (written.count !== 1) {
        throw new InventoryAbort({ ok: false, status: 409, code: "INVALID_STATUS", error: "狀態已變更，請重新讀取" });
      }
      if (itemsChanged) {
        await tx.posSpecialOrderItem.deleteMany({ where: { orderId: id } });
        if (outcome.order.items.length > 0) {
          await tx.posSpecialOrderItem.createMany({
            data: outcome.order.items.map((item) => ({
              id: item.id,
              orderId: id,
              variantId: item.variantId,
              name: item.name,
              sku: item.sku,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              sortIndex: item.sortIndex,
            })),
          });
        }
      }
      const existingPaymentIds = new Set(current.payments.map((payment) => payment.id));
      for (const payment of outcome.order.payments) {
        if (existingPaymentIds.has(payment.id)) continue;
        await tx.posSpecialOrderPayment.create({
          data: {
            id: payment.id,
            orderId: id,
            purpose: payment.purpose,
            method: payment.method,
            amount: payment.amount,
            note: payment.note,
            createdAt: new Date(payment.createdAt),
          },
        });
      }
      const fresh = await tx.posSpecialOrder.findUniqueOrThrow({ where: { id }, include });
      return {
        ok: true as const,
        order: presentSpecialOrder(toDomain(fresh as OrderRow), audience),
        inventory: {
          allocated: outcome.order.allocateStock,
          lines: inventoryLines,
        },
      };
    });
  } catch (error) {
    if (error instanceof InventoryAbort) return error.result;
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export async function updateSpecialOrder(id: string, body: unknown) {
  const parsed = parseUpdateBody(body);
  if (!parsed.ok) return parsed;
  return saveTransition(id, "staff", (order, now) => applySpecialOrderUpdate(order, parsed.patch, now), parsed.patch);
}

export async function recordSpecialOrderDeposit(id: string, body: unknown) {
  const parsed = parseDepositBody(body);
  if (!parsed.ok) return parsed;
  return saveTransition(id, "staff", (order, now) => applyDeposit(order, parsed, now));
}

export async function markSpecialOrderReady(id: string, body: unknown) {
  const parsed = parseReadyBody(body);
  if (!parsed.ok) return parsed;
  return saveTransition(id, "staff", (order, now) => applyReady(order, parsed, now));
}

export async function settleSpecialOrder(id: string, body: unknown) {
  const parsed = parseSettleBody(body);
  if (!parsed.ok) return parsed;
  return saveTransition(id, "staff", (order, now) => applySettle(order, parsed, now));
}

export async function cancelSpecialOrder(id: string, body: unknown) {
  const parsed = parseCancelBody(body);
  if (!parsed.ok) return parsed;
  return saveTransition(id, "staff", (order, now) => applyCancel(order, parsed, now));
}

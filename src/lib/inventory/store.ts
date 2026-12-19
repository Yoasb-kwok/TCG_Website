import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { centsToHkd, hkdToCents } from "@/lib/phase2/money";
import { adjustStockBySku } from "@/lib/pos-inventory";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import {
  DRIFT_HEAL_NOTE,
  applyLotTakes,
  planDriftHeal,
  planInbound,
  planPosSaleStock,
  planStrictOutbound,
  trackedRemaining,
  type FifoLot,
  type LotTake,
  type OutboundPlan,
} from "./fifo";
import { deleteLotInDb, editLotInDb, type LotEditDb, type LotEditValues } from "./lot-edit";

type Db = PrismaClient;

type Writer = {
  productVariant: Db["productVariant"];
  inventoryLot: Db["inventoryLot"];
  inventoryAllocation: Db["inventoryAllocation"];
};

export type LotSource = "RECEIPT" | "BUYBACK" | "ADJUSTMENT" | "OPENING";
export type MoveReason = "POS_SALE" | "SPECIAL_ORDER" | "ADJUSTMENT";

export type LotView = {
  id: string;
  variantId: string;
  receivedAt: string;
  quantity: number;
  remaining: number;
  unitCost: number | null;
  source: LotSource;
  sourceId: string | null;
  note: string;
  lotCode: string | null;
  createdAt: string;
};

export type InventoryFailure = {
  ok: false;
  status: number;
  code: string;
  error: string;
};

const migrationRequired: InventoryFailure = {
  ok: false,
  status: 503,
  code: "MIGRATION_REQUIRED",
  error: "落訂／FIFO 資料表未就緒，請先執行 npm run db:migrate",
};

export class InventoryAbort extends Error {
  result: InventoryFailure;
  constructor(result: InventoryFailure) {
    super(result.code);
    this.result = result;
  }
}

export function isMissingInventoryTable(error: unknown) {
  const code =
    typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  if (code === "P2021" || code === "P2022") return true;
  const message = error instanceof Error ? error.message : "";
  return (
    message.includes("InventoryLot") ||
    message.includes("InventoryAllocation") ||
    message.includes("PosSpecialOrder") ||
    message.includes("does not exist")
  );
}

function logFailure(scope: string, error: unknown) {
  const code =
    typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "failed";
  console.error(scope, code);
}

function fail(status: number, code: string, error: string): InventoryFailure {
  return { ok: false, status, code, error };
}

export async function inventoryTablesReady(prisma: Db = getPrisma()): Promise<boolean> {
  try {
    await prisma.inventoryLot.findFirst({ select: { id: true } });
    return true;
  } catch (error) {
    if (isMissingInventoryTable(error)) return false;
    throw error;
  }
}

function toFifo(row: {
  id: string;
  receivedAt: Date;
  quantity: number;
  remaining: number;
  unitCost: number | null;
}): FifoLot {
  return {
    id: row.id,
    receivedAt: row.receivedAt.toISOString(),
    quantity: row.quantity,
    remaining: row.remaining,
    unitCost: row.unitCost,
  };
}

function toView(row: {
  id: string;
  variantId: string;
  receivedAt: Date;
  quantity: number;
  remaining: number;
  unitCost: number | null;
  source: LotSource;
  sourceId: string | null;
  note: string;
  lotCode: string | null;
  createdAt: Date;
}): LotView {
  return {
    id: row.id,
    variantId: row.variantId,
    receivedAt: row.receivedAt.toISOString(),
    quantity: row.quantity,
    remaining: row.remaining,
    unitCost: row.unitCost,
    source: row.source,
    sourceId: row.sourceId,
    note: row.note,
    lotCode: row.lotCode,
    createdAt: row.createdAt.toISOString(),
  };
}

async function loadLots(db: Writer, variantId: string) {
  return db.inventoryLot.findMany({
    where: { variantId },
    orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
  });
}

async function writeTakes(
  db: Writer,
  takes: readonly LotTake[],
  reason: MoveReason,
  refs: { posSaleId?: string | null; specialOrderId?: string | null },
  note: string,
) {
  for (const take of takes) {
    const updated = await db.inventoryLot.updateMany({
      where: { id: take.lotId, remaining: { gte: take.quantity } },
      data: { remaining: { decrement: take.quantity } },
    });
    if (updated.count !== 1) {
      throw new InventoryAbort(fail(409, "INSUFFICIENT_LOTS", "批次剩餘已變更，請再試一次"));
    }
    await db.inventoryAllocation.create({
      data: {
        id: randomUUID(),
        lotId: take.lotId,
        quantity: take.quantity,
        reason,
        posSaleId: refs.posSaleId ?? null,
        specialOrderId: refs.specialOrderId ?? null,
        note,
      },
    });
  }
}

function summary(stock: number, lots: readonly FifoLot[]) {
  const tracked = trackedRemaining(lots);
  return {
    stock,
    trackedRemaining: tracked,
    untracked: stock - tracked,
    drift: Math.max(0, tracked - stock),
  };
}

export async function listVariantLots(variantId: string, includeEmpty: boolean) {
  if (!isDatabaseConfigured()) return fail(503, "DATABASE_UNAVAILABLE", "請先設定 DATABASE_URL");
  const prisma = getPrisma();
  try {
    const variant = await prisma.productVariant.findUnique({ where: { id: variantId }, select: { id: true, stock: true } });
    if (!variant) return fail(404, "VARIANT_NOT_FOUND", "找不到貨品規格");
    const rows = await prisma.inventoryLot.findMany({
      where: { variantId, ...(includeEmpty ? {} : { remaining: { gt: 0 } }) },
      orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
    });
    const lots = rows.map(toView);
    return {
      ok: true as const,
      variantId,
      ...summary(variant.stock, rows.map(toFifo)),
      lots,
    };
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export async function createInboundLot(input: {
  variantId: string;
  quantity: number;
  receivedAt: Date;
  unitCost: number | null;
  source: LotSource;
  sourceId: string | null;
  note: string;
  lotCode?: string | null;
  adjustStock: boolean;
  idempotent?: boolean;
}) {
  if (!isDatabaseConfigured()) return fail(503, "DATABASE_UNAVAILABLE", "請先設定 DATABASE_URL");
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return fail(400, "QUANTITY_INVALID", "數量必須是 1 或以上的整數");
  }
  if (input.unitCost != null && (!Number.isFinite(input.unitCost) || input.unitCost < 0)) {
    return fail(400, "VALIDATION", "成本不可以是負數");
  }
  if (input.note.length > 500) return fail(400, "VALIDATION", "備註不可超過 500 個字元");
  if (Number.isNaN(input.receivedAt.getTime())) return fail(400, "VALIDATION", "收貨時間不正確");
  const unitCost = input.unitCost == null ? null : centsToHkd(hkdToCents(input.unitCost));
  const prisma = getPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.sourceId) {
        const existing = await tx.inventoryLot.findFirst({
          where: { source: input.source, sourceId: input.sourceId },
        });
        if (existing) {
          if (input.idempotent) {
            const variant = await tx.productVariant.findUnique({ where: { id: existing.variantId }, select: { stock: true } });
            const lots = await loadLots(tx, existing.variantId);
            return {
              ok: true as const,
              lot: toView(existing),
              ...summary(variant?.stock ?? 0, lots.map(toFifo)),
              idempotent: true,
            };
          }
          return fail(409, "DUPLICATE_LOT", "這個來源已經有入庫批次");
        }
      }
      const variant = await tx.productVariant.findUnique({ where: { id: input.variantId } });
      if (!variant) return fail(404, "VARIANT_NOT_FOUND", "找不到貨品規格");
      const rows = await loadLots(tx, variant.id);
      const lotId = randomUUID();
      const planned = planInbound({
        stock: variant.stock,
        lots: rows.map(toFifo),
        quantity: input.quantity,
        adjustStock: input.adjustStock,
        lot: {
          id: lotId,
          receivedAt: input.receivedAt.toISOString(),
          quantity: input.quantity,
          remaining: input.quantity,
          unitCost,
        },
      });
      if (!planned.ok) return planned;
      if (input.adjustStock) {
        await tx.productVariant.update({
          where: { id: variant.id },
          data: { stock: { increment: input.quantity } },
        });
      }
      const created = await tx.inventoryLot.create({
        data: {
          id: lotId,
          variantId: variant.id,
          receivedAt: input.receivedAt,
          quantity: input.quantity,
          remaining: input.quantity,
          unitCost,
          source: input.source,
          sourceId: input.sourceId,
          note: input.note,
          lotCode: input.lotCode?.trim() || null,
        },
      });
      return {
        ok: true as const,
        lot: toView(created),
        ...summary(planned.stockAfter, planned.lotsAfter),
        idempotent: false,
      };
    });
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    const code =
      typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "P2002") return fail(409, "DUPLICATE_LOT_CODE", "這個批次標籤已經用過");
    throw error;
  }
}

export async function lotCodeColumnReady(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  try {
    await getPrisma().inventoryLot.findFirst({ select: { id: true, lotCode: true } });
    return true;
  } catch (error) {
    if (isMissingInventoryTable(error)) return false;
    throw error;
  }
}

export async function lotCodeClash(code: string): Promise<string | null> {
  const prisma = getPrisma();
  const lot = await prisma.inventoryLot.findFirst({
    where: { lotCode: { equals: code, mode: "insensitive" } },
    select: { id: true },
  });
  if (lot) return "這個批次標籤已經用過";
  const variant = await prisma.productVariant.findFirst({
    where: {
      OR: [
        { barcode: { equals: code, mode: "insensitive" } },
        { sku: { equals: code, mode: "insensitive" } },
      ],
    },
    select: { id: true },
  });
  if (variant) return "這個標籤與現有條碼或 SKU 相同，請換一個";
  return null;
}

export async function attachInboundLotBestEffort(input: {
  variantId: string;
  quantity: number;
  unitCost: number | null;
  source: "RECEIPT" | "BUYBACK";
  sourceId: string;
  receivedAt: Date;
  note?: string;
  lotCode?: string | null;
}): Promise<LotView | null> {
  try {
    if (!isDatabaseConfigured()) return null;
    if (!(await inventoryTablesReady())) return null;
    const result = await createInboundLot({
      ...input,
      note: input.note ?? "",
      adjustStock: false,
      idempotent: true,
    });
    if (!result.ok) {
      logFailure("attachInboundLot", result);
      return null;
    }
    return result.lot;
  } catch (error) {
    logFailure("attachInboundLot", error);
    return null;
  }
}

async function applyPlan(
  db: Writer,
  variantId: string,
  quantity: number,
  plan: OutboundPlan,
  reason: MoveReason,
  refs: { posSaleId?: string | null; specialOrderId?: string | null },
) {
  if (quantity > 0) {
    const stockWrite = await db.productVariant.updateMany({
      where: { id: variantId, stock: { gte: quantity } },
      data: { stock: { decrement: quantity } },
    });
    if (stockWrite.count !== 1) {
      throw new InventoryAbort(fail(409, "INSUFFICIENT_STOCK", "庫存不足"));
    }
  }
  await writeTakes(db, plan.heal, "ADJUSTMENT", {}, DRIFT_HEAL_NOTE);
  await writeTakes(db, plan.takes, reason, refs, "");
}

export async function commitOutbound(input: {
  variantId: string;
  quantity: number;
  reason: MoveReason;
  allowUntracked: boolean;
  note?: string;
  posSaleId?: string | null;
  specialOrderId?: string | null;
}) {
  if (!isDatabaseConfigured()) return fail(503, "DATABASE_UNAVAILABLE", "請先設定 DATABASE_URL");
  const prisma = getPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      const applied = await outboundInTransaction(tx, input);
      return applied;
    });
  } catch (error) {
    if (error instanceof InventoryAbort) return error.result;
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export async function outboundInTransaction(
  db: Writer,
  input: {
    variantId: string;
    quantity: number;
    reason: MoveReason;
    allowUntracked: boolean;
    posSaleId?: string | null;
    specialOrderId?: string | null;
  },
) {
  const variant = await db.productVariant.findUnique({ where: { id: input.variantId } });
  if (!variant) throw new InventoryAbort(fail(404, "VARIANT_NOT_FOUND", "找不到貨品規格"));
  const rows = await loadLots(db, variant.id);
  const plan = planStrictOutbound({
    stock: variant.stock,
    lots: rows.map(toFifo),
    quantity: input.quantity,
    allowUntracked: input.allowUntracked,
  });
  if (!plan.ok) throw new InventoryAbort(plan);
  await applyPlan(db, variant.id, input.quantity, plan, input.reason, input);
  return {
    ok: true as const,
    variantId: variant.id,
    quantity: input.quantity,
    heal: plan.heal,
    takes: plan.takes,
    untrackedQuantity: plan.untrackedQuantity,
    stock: plan.stockAfter,
    trackedRemaining: trackedRemaining(plan.lotsAfter),
    untracked: plan.stockAfter - trackedRemaining(plan.lotsAfter),
  };
}

export async function reconcileVariant(variantId: string) {
  if (!isDatabaseConfigured()) return fail(503, "DATABASE_UNAVAILABLE", "請先設定 DATABASE_URL");
  const prisma = getPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({ where: { id: variantId } });
      if (!variant) return fail(404, "VARIANT_NOT_FOUND", "找不到貨品規格");
      const lots = (await loadLots(tx, variant.id)).map(toFifo);
      const heal = planDriftHeal(lots, variant.stock);
      if (heal.length === 0) {
        return { ok: true as const, healed: false, takes: [] as LotTake[], ...summary(variant.stock, lots) };
      }
      await writeTakes(tx, heal, "ADJUSTMENT", {}, DRIFT_HEAL_NOTE);
      return {
        ok: true as const,
        healed: true,
        takes: heal,
        ...summary(variant.stock, applyLotTakes(lots, heal)),
      };
    });
  } catch (error) {
    if (error instanceof InventoryAbort) return error.result;
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export type SaleStockLine = {
  sku: string | null;
  quantity: number;
  takes: LotTake[];
  heal: LotTake[];
  untrackedQuantity: number;
  stockAfter: number | null;
};

export async function syncPosSaleInventory(input: {
  direction: "sell" | "void";
  posSaleId: string;
  lines: { sku: string | null; quantity: number }[];
}): Promise<{ fifo: boolean; lines: SaleStockLine[] }> {
  const fallback = async () => {
    const sign = input.direction === "sell" ? -1 : 1;
    for (const line of input.lines) {
      await adjustStockBySku(line.sku, sign * line.quantity);
    }
    return { fifo: false, lines: [] as SaleStockLine[] };
  };

  if (!isDatabaseConfigured()) return fallback();
  const prisma = getPrisma();
  try {
    if (!(await inventoryTablesReady(prisma))) return fallback();
    const lines = await prisma.$transaction(async (tx) => {
      const reported: SaleStockLine[] = [];
      if (input.direction === "void") {
        const allocations = await tx.inventoryAllocation.findMany({
          where: { posSaleId: input.posSaleId, reason: "POS_SALE" },
        });
        const byLot = new Map<string, number>();
        for (const row of allocations) byLot.set(row.lotId, (byLot.get(row.lotId) ?? 0) + row.quantity);
        for (const [lotId, quantity] of byLot) {
          const lot = await tx.inventoryLot.findUnique({ where: { id: lotId } });
          if (!lot) continue;
          await tx.inventoryLot.update({
            where: { id: lotId },
            data: { remaining: Math.min(lot.quantity, lot.remaining + quantity) },
          });
        }
        if (allocations.length > 0) {
          await tx.inventoryAllocation.deleteMany({ where: { posSaleId: input.posSaleId, reason: "POS_SALE" } });
        }
      }

      for (const line of input.lines) {
        if (!line.sku || !Number.isInteger(line.quantity) || line.quantity < 1) {
          reported.push({ sku: line.sku, quantity: line.quantity, takes: [], heal: [], untrackedQuantity: 0, stockAfter: null });
          continue;
        }
        const variant = await tx.productVariant.findUnique({ where: { sku: line.sku } });
        if (!variant) {
          reported.push({ sku: line.sku, quantity: line.quantity, takes: [], heal: [], untrackedQuantity: 0, stockAfter: null });
          continue;
        }
        if (input.direction === "void") {
          const stockAfter = variant.stock + line.quantity;
          await tx.productVariant.update({ where: { id: variant.id }, data: { stock: stockAfter } });
          reported.push({ sku: line.sku, quantity: line.quantity, takes: [], heal: [], untrackedQuantity: 0, stockAfter });
          continue;
        }
        const lots = (await loadLots(tx, variant.id)).map(toFifo);
        const plan = planPosSaleStock({ stock: variant.stock, lots, quantity: line.quantity });
        if (!plan.ok) {
          reported.push({ sku: line.sku, quantity: line.quantity, takes: [], heal: [], untrackedQuantity: 0, stockAfter: variant.stock });
          continue;
        }
        await tx.productVariant.update({ where: { id: variant.id }, data: { stock: plan.stockAfter } });
        await writeTakes(tx, plan.heal, "ADJUSTMENT", {}, DRIFT_HEAL_NOTE);
        await writeTakes(tx, plan.takes, "POS_SALE", { posSaleId: input.posSaleId }, "");
        reported.push({
          sku: line.sku,
          quantity: line.quantity,
          takes: plan.takes,
          heal: plan.heal,
          untrackedQuantity: plan.untrackedQuantity,
          stockAfter: plan.stockAfter,
        });
      }
      return reported;
    });
    return { fifo: true, lines };
  } catch (error) {
    logFailure("syncPosSaleInventory", error);
    return fallback();
  }
}

export async function deleteReceiptWithLots(receiptId: string) {
  if (!isDatabaseConfigured()) return fail(503, "DATABASE_UNAVAILABLE", "請先設定 DATABASE_URL");
  const prisma = getPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.posReceipt.findUnique({ where: { id: receiptId } });
      if (!row) return fail(404, "NOT_FOUND", "找不到這筆進貨");
      const lot = await tx.inventoryLot.findFirst({ where: { source: "RECEIPT", sourceId: receiptId } });
      if (lot) {
        const used = await tx.inventoryAllocation.count({ where: { lotId: lot.id } });
        if (used > 0 || lot.remaining !== lot.quantity) {
          return fail(409, "LOT_ALREADY_ALLOCATED", "這批貨已有出庫紀錄，不能刪除進貨");
        }
      }
      if (lot) await tx.inventoryLot.delete({ where: { id: lot.id } });
      const variant = await tx.productVariant.findUnique({ where: { id: row.variantId } });
      if (variant) {
        await tx.productVariant.update({
          where: { id: variant.id },
          data: { stock: Math.max(0, variant.stock - row.quantity) },
        });
      }
      await tx.posReceipt.delete({ where: { id: row.id } });
      await tx.posExpense.deleteMany({ where: { id: row.expenseId } });
      return { ok: true as const };
    });
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export async function editInventoryLot(lotId: string, values: LotEditValues) {
  if (!isDatabaseConfigured()) return fail(503, "DATABASE_UNAVAILABLE", "請先設定 DATABASE_URL");
  try {
    return await editLotInDb(getPrisma() as unknown as LotEditDb, lotId, values);
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

export async function deleteInventoryLot(lotId: string) {
  if (!isDatabaseConfigured()) return fail(503, "DATABASE_UNAVAILABLE", "請先設定 DATABASE_URL");
  try {
    return await deleteLotInDb(getPrisma() as unknown as LotEditDb, lotId);
  } catch (error) {
    if (isMissingInventoryTable(error)) return migrationRequired;
    throw error;
  }
}

type LotReader = {
  inventoryLot: Db["inventoryLot"];
  inventoryAllocation: Db["inventoryAllocation"];
};

export async function assertBuybackLotIntact(db: LotReader, buybackId: string): Promise<InventoryFailure | null> {
  const lot = await db.inventoryLot.findFirst({ where: { source: "BUYBACK", sourceId: buybackId } });
  if (!lot) return null;
  const used = await db.inventoryAllocation.count({ where: { lotId: lot.id } });
  if (used > 0 || lot.remaining !== lot.quantity) {
    return fail(409, "LOT_ALREADY_ALLOCATED", "這筆收卡的庫存已有出庫紀錄，不能撤銷");
  }
  return null;
}

export async function deleteBuybackLot(db: LotReader, buybackId: string) {
  const lot = await db.inventoryLot.findFirst({ where: { source: "BUYBACK", sourceId: buybackId } });
  if (!lot) return;
  await db.inventoryLot.delete({ where: { id: lot.id } });
}

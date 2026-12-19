import { centsToHkd, hkdToCents } from "@/lib/phase2/money";

export type LotSourceKind = "RECEIPT" | "BUYBACK" | "ADJUSTMENT" | "OPENING";

export type LotEditFailure = { ok: false; status: number; code: string; error: string };

export type LotEditValues = {
  qtyReceived: number;
  qtyRemaining: number;
  unitCost: number | null;
  receivedAt: Date;
  note: string;
};

type LotRow = {
  id: string;
  variantId: string;
  receivedAt: Date;
  quantity: number;
  remaining: number;
  unitCost: number | null;
  source: LotSourceKind;
  sourceId: string | null;
  note: string;
  lotCode: string | null;
  createdAt: Date;
};

type ReceiptRow = { id: string; name: string; expenseId: string };

/**
 * 只列出這裡會用到的 Prisma 方法，方便測試時換成記憶體版本。
 * 真正的 PrismaClient 由 store 轉型後傳入。
 */
export type LotEditTx = {
  inventoryLot: {
    findUnique(args: { where: { id: string } }): Promise<LotRow | null>;
    update(args: {
      where: { id: string };
      data: Partial<Pick<LotRow, "quantity" | "remaining" | "unitCost" | "receivedAt" | "note">>;
    }): Promise<LotRow>;
    delete(args: { where: { id: string } }): Promise<unknown>;
  };
  productVariant: {
    findUnique(args: { where: { id: string }; select: { stock: true } }): Promise<{ stock: number } | null>;
    updateMany(args: {
      where: { id: string; stock?: { gte: number } };
      data: { stock: number | { increment: number } | { decrement: number } };
    }): Promise<{ count: number }>;
  };
  posReceipt: {
    findUnique(args: { where: { id: string } }): Promise<ReceiptRow | null>;
    update(args: {
      where: { id: string };
      data: { quantity: number; unitCost: number; createdAt: Date };
    }): Promise<unknown>;
    delete(args: { where: { id: string } }): Promise<unknown>;
  };
  posExpense: {
    updateMany(args: {
      where: { id: string };
      data: { amount: number; createdAt: Date; note: string };
    }): Promise<{ count: number }>;
    deleteMany(args: { where: { id: string } }): Promise<{ count: number }>;
  };
};

export type LotEditDb = {
  $transaction<T>(run: (tx: LotEditTx) => Promise<T>): Promise<T>;
};

export class LotEditAbort extends Error {
  result: LotEditFailure;
  constructor(result: LotEditFailure) {
    super(result.code);
    this.result = result;
  }
}

function fail(status: number, code: string, error: string): LotEditFailure {
  return { ok: false, status, code, error };
}

const NOTE_LIMIT = 500;

function wholeCount(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

/** 檢查 PATCH 內容。數量是 0 或以上的整數，剩餘不可多於進貨，成本可以留空。 */
export function parseLotEdit(body: unknown): { ok: true; value: LotEditValues } | LotEditFailure {
  if (!body || typeof body !== "object") return fail(400, "VALIDATION", "請提供要修改的內容");
  const input = body as Record<string, unknown>;
  const qtyReceived = wholeCount(input.qtyReceived);
  if (qtyReceived == null) return fail(400, "QUANTITY_INVALID", "進貨數量必須是 0 或以上的整數");
  const qtyRemaining = wholeCount(input.qtyRemaining);
  if (qtyRemaining == null) return fail(400, "REMAINING_INVALID", "剩餘數量必須是 0 或以上的整數");
  if (qtyRemaining > qtyReceived) return fail(400, "REMAINING_EXCEEDS_RECEIVED", "剩餘數量不可多於進貨數量");

  let unitCost: number | null = null;
  const rawCost = input.unitCost;
  if (rawCost !== null && rawCost !== undefined && !(typeof rawCost === "string" && rawCost.trim() === "")) {
    const cost = typeof rawCost === "number" ? rawCost : typeof rawCost === "string" ? Number(rawCost.trim()) : NaN;
    if (!Number.isFinite(cost) || cost < 0) return fail(400, "COST_INVALID", "單件成本必須是 0 或以上的數字，或留空");
    unitCost = centsToHkd(hkdToCents(cost));
  }

  if (typeof input.receivedAt !== "string" || !input.receivedAt.trim()) {
    return fail(400, "RECEIVED_AT_INVALID", "請填寫進貨日期時間");
  }
  const receivedAt = new Date(input.receivedAt);
  if (Number.isNaN(receivedAt.getTime())) return fail(400, "RECEIVED_AT_INVALID", "進貨日期時間不正確");

  if (input.note !== undefined && input.note !== null && typeof input.note !== "string") {
    return fail(400, "VALIDATION", "備註格式不正確");
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > NOTE_LIMIT) return fail(400, "VALIDATION", `備註不可超過 ${NOTE_LIMIT} 個字元`);

  return { ok: true, value: { qtyReceived, qtyRemaining, unitCost, receivedAt, note } };
}

/** 剩餘數量的變動就是現有庫存要同步加減的件數。 */
export function planLotEdit(input: {
  stock: number;
  lot: { quantity: number; remaining: number; source: LotSourceKind };
  next: Pick<LotEditValues, "qtyReceived" | "qtyRemaining" | "unitCost">;
}): { ok: true; stockDelta: number; stockAfter: number } | LotEditFailure {
  if (input.lot.source === "BUYBACK" && input.next.qtyReceived !== input.lot.quantity) {
    return fail(400, "BUYBACK_QUANTITY_LOCKED", "收卡批次的進貨數量要與收卡紀錄一致，請到收卡頁處理");
  }
  if (input.lot.source === "RECEIPT" && input.next.unitCost == null) {
    return fail(400, "RECEIPT_COST_REQUIRED", "進貨批次要有單件成本，才能同步進貨紀錄");
  }
  const stockDelta = input.next.qtyRemaining - input.lot.remaining;
  const stockAfter = input.stock + stockDelta;
  if (stockAfter < 0) {
    return fail(
      400,
      "STOCK_NEGATIVE",
      `現有庫存只有 ${input.stock} 件，不能減少 ${-stockDelta} 件，請先核對庫存`,
    );
  }
  return { ok: true, stockDelta, stockAfter };
}

/** 刪除批次只扣走仍未出庫的剩餘數量，庫存最少是 0。 */
export function planLotDelete(input: {
  stock: number;
  lot: { remaining: number; source: LotSourceKind };
}): { ok: true; stockDelta: number; stockAfter: number } | LotEditFailure {
  if (input.lot.source === "BUYBACK") {
    return fail(409, "BUYBACK_LOT_LOCKED", "收卡批次請到收卡頁撤銷該筆收卡，以免庫存和帳目重複扣減");
  }
  const stockAfter = Math.max(0, input.stock - input.lot.remaining);
  return { ok: true, stockDelta: stockAfter - input.stock, stockAfter };
}

export type LotEditView = {
  id: string;
  variantId: string;
  receivedAt: string;
  quantity: number;
  remaining: number;
  unitCost: number | null;
  source: LotSourceKind;
  sourceId: string | null;
  note: string;
  lotCode: string | null;
  createdAt: string;
};

function toView(row: LotRow): LotEditView {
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

function receiptExpense(receipt: ReceiptRow, quantity: number, unitCost: number, receivedAt: Date) {
  return {
    amount: centsToHkd(hkdToCents(quantity * unitCost)),
    createdAt: receivedAt,
    note: `進貨 ${receipt.name} × ${quantity}`,
  };
}

async function writeStock(tx: LotEditTx, variantId: string, stockDelta: number) {
  if (stockDelta === 0) return;
  const written = await tx.productVariant.updateMany({
    where: stockDelta < 0 ? { id: variantId, stock: { gte: -stockDelta } } : { id: variantId },
    data: { stock: stockDelta < 0 ? { decrement: -stockDelta } : { increment: stockDelta } },
  });
  if (written.count !== 1) {
    throw new LotEditAbort(fail(409, "STOCK_CHANGED", "庫存剛被更新，請重新整理後再試"));
  }
}

async function readStock(tx: LotEditTx, variantId: string) {
  const variant = await tx.productVariant.findUnique({ where: { id: variantId }, select: { stock: true } });
  return variant?.stock ?? 0;
}

export type LotEditSuccess = {
  ok: true;
  lot: LotEditView;
  variantId: string;
  stock: number;
  stockDelta: number;
  receiptId: string | null;
};

export type LotDeleteSuccess = {
  ok: true;
  lotId: string;
  variantId: string;
  stock: number;
  stockDelta: number;
  receiptId: string | null;
};

/**
 * 改一個批次，並在同一個交易內同步現有庫存。
 * 進貨來源的批次一併改 PosReceipt 及對應開支，其他收據和已完成的銷售不受影響。
 */
export async function editLotInDb(
  db: LotEditDb,
  lotId: string,
  values: LotEditValues,
): Promise<LotEditSuccess | LotEditFailure> {
  try {
    return await db.$transaction(async (tx) => {
      const lot = await tx.inventoryLot.findUnique({ where: { id: lotId } });
      if (!lot) throw new LotEditAbort(fail(404, "LOT_NOT_FOUND", "找不到這筆進貨紀錄"));
      const variant = await tx.productVariant.findUnique({ where: { id: lot.variantId }, select: { stock: true } });
      if (!variant) throw new LotEditAbort(fail(404, "VARIANT_NOT_FOUND", "找不到這筆進貨紀錄的貨品規格"));
      const planned = planLotEdit({ stock: variant.stock, lot, next: values });
      if (!planned.ok) throw new LotEditAbort(planned);

      await writeStock(tx, lot.variantId, planned.stockDelta);
      const updated = await tx.inventoryLot.update({
        where: { id: lot.id },
        data: {
          quantity: values.qtyReceived,
          remaining: values.qtyRemaining,
          unitCost: values.unitCost,
          receivedAt: values.receivedAt,
          note: values.note,
        },
      });

      let receiptId: string | null = null;
      if (lot.source === "RECEIPT" && lot.sourceId && values.unitCost != null) {
        const receipt = await tx.posReceipt.findUnique({ where: { id: lot.sourceId } });
        if (receipt) {
          receiptId = receipt.id;
          await tx.posReceipt.update({
            where: { id: receipt.id },
            data: { quantity: values.qtyReceived, unitCost: values.unitCost, createdAt: values.receivedAt },
          });
          await tx.posExpense.updateMany({
            where: { id: receipt.expenseId },
            data: receiptExpense(receipt, values.qtyReceived, values.unitCost, values.receivedAt),
          });
        }
      }

      return {
        ok: true as const,
        lot: toView(updated),
        variantId: lot.variantId,
        stock: await readStock(tx, lot.variantId),
        stockDelta: planned.stockDelta,
        receiptId,
      };
    });
  } catch (error) {
    if (error instanceof LotEditAbort) return error.result;
    if (prismaCode(error) === "P2025") return fail(404, "LOT_NOT_FOUND", "找不到這筆進貨紀錄");
    throw error;
  }
}

/**
 * 刪一個批次，現有庫存扣走它的剩餘數量。
 * 出庫紀錄（InventoryAllocation）會跟批次一併刪除；收銀單自己存有成本，所以已完成的銷售和損益不變。
 * 進貨來源的批次同時刪走那筆 PosReceipt 及開支，免得之後「撤銷」時再扣一次庫存。
 */
export async function deleteLotInDb(db: LotEditDb, lotId: string): Promise<LotDeleteSuccess | LotEditFailure> {
  try {
    return await db.$transaction(async (tx) => {
      const lot = await tx.inventoryLot.findUnique({ where: { id: lotId } });
      if (!lot) throw new LotEditAbort(fail(404, "LOT_NOT_FOUND", "找不到這筆進貨紀錄"));
      const stock = await readStock(tx, lot.variantId);
      const planned = planLotDelete({ stock, lot });
      if (!planned.ok) throw new LotEditAbort(planned);

      if (planned.stockDelta !== 0) {
        await tx.productVariant.updateMany({
          where: { id: lot.variantId },
          data: { stock: planned.stockAfter },
        });
      }
      await tx.inventoryLot.delete({ where: { id: lot.id } });

      let receiptId: string | null = null;
      if (lot.source === "RECEIPT" && lot.sourceId) {
        const receipt = await tx.posReceipt.findUnique({ where: { id: lot.sourceId } });
        if (receipt) {
          receiptId = receipt.id;
          await tx.posReceipt.delete({ where: { id: receipt.id } });
          await tx.posExpense.deleteMany({ where: { id: receipt.expenseId } });
        }
      }

      return {
        ok: true as const,
        lotId: lot.id,
        variantId: lot.variantId,
        stock: await readStock(tx, lot.variantId),
        stockDelta: planned.stockDelta,
        receiptId,
      };
    });
  } catch (error) {
    if (error instanceof LotEditAbort) return error.result;
    const code = prismaCode(error);
    if (code === "P2025") return fail(404, "LOT_NOT_FOUND", "找不到這筆進貨紀錄");
    if (code === "P2003") return fail(409, "LOT_IN_USE", "這筆進貨紀錄仍被其他資料引用，暫時不能刪除");
    throw error;
  }
}

function prismaCode(error: unknown): string {
  return typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
}

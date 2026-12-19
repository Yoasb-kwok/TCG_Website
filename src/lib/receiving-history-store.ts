import { inventoryTablesReady, lotCodeColumnReady } from "@/lib/inventory/store";
import { readLedger } from "@/lib/pos-ledger";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import {
  hktDayRange,
  matchesReceivingFilters,
  RECEIVING_EXPORT_LIMIT,
  receivingPriceRange,
  type ReceivingHistoryFilters,
  type ReceivingHistoryPage,
  type ReceivingHistoryRow,
} from "@/lib/receiving-history";

type Window = { page: number; pageSize: number } | { all: true };

function windowOf(window: Window) {
  if ("all" in window) return { page: 1, skip: 0, take: RECEIVING_EXPORT_LIMIT };
  const page = Math.max(1, Math.floor(window.page));
  return { page, skip: (page - 1) * window.pageSize, take: window.pageSize };
}

function pageResult(rows: ReceivingHistoryRow[], total: number, page: number, take: number): ReceivingHistoryPage {
  return {
    rows,
    total,
    page,
    pageSize: take,
    totalPages: Math.max(1, Math.ceil(total / take)),
    complete: (page - 1) * take + rows.length >= total,
  };
}

async function listFromFile(filters: ReceivingHistoryFilters, window: Window): Promise<ReceivingHistoryPage> {
  const { page, skip, take } = windowOf(window);
  const ledger = await readLedger();
  const matched = ledger.receipts
    .map(
      (receipt): ReceivingHistoryRow => ({
        id: receipt.id,
        receivedAt: receipt.createdAt,
        productId: receipt.productId,
        variantId: receipt.variantId,
        name: receipt.name,
        sku: receipt.sku,
        condition: null,
        type: null,
        setCode: null,
        rarityTier: null,
        quantity: receipt.quantity,
        remaining: null,
        unitCost: receipt.unitCost,
        unitPrice: receipt.unitPrice,
        lotCode: null,
        note: "",
      }),
    )
    .filter((row) => matchesReceivingFilters(row, filters))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  return pageResult(matched.slice(skip, skip + take), matched.length, page, take);
}

async function receiptLots(receiptIds: string[]) {
  const lots = new Map<string, { remaining: number; lotCode: string | null; note: string }>();
  if (receiptIds.length === 0 || !(await inventoryTablesReady().catch(() => false))) return lots;
  const prisma = getPrisma();
  const withCode = await lotCodeColumnReady().catch(() => false);
  const rows = withCode
    ? await prisma.inventoryLot.findMany({
        where: { source: "RECEIPT", sourceId: { in: receiptIds } },
        select: { sourceId: true, remaining: true, note: true, lotCode: true },
      })
    : (
        await prisma.inventoryLot.findMany({
          where: { source: "RECEIPT", sourceId: { in: receiptIds } },
          select: { sourceId: true, remaining: true, note: true },
        })
      ).map((row) => ({ ...row, lotCode: null }));
  for (const row of rows) {
    if (row.sourceId) lots.set(row.sourceId, { remaining: row.remaining, lotCode: row.lotCode, note: row.note });
  }
  return lots;
}

async function listFromDb(filters: ReceivingHistoryFilters, window: Window): Promise<ReceivingHistoryPage> {
  const prisma = getPrisma();
  const { page, skip, take } = windowOf(window);

  // PosReceipt.productId 不是外鍵，所以先用貨品欄位找出 id，再篩收貨。
  let productIds: string[] | null = null;
  if (filters.type || filters.setCode || filters.rarityTier) {
    const products = await prisma.product.findMany({
      where: {
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.setCode ? { setCode: filters.setCode } : {}),
        ...(filters.rarityTier ? { rarityTier: filters.rarityTier } : {}),
      },
      select: { id: true },
    });
    productIds = products.map((product) => product.id);
    if (productIds.length === 0) return pageResult([], 0, page, take);
  }

  const createdAt = hktDayRange(filters.from, filters.to);
  const prices = receivingPriceRange(filters);
  const where = {
    ...(productIds ? { productId: { in: productIds } } : {}),
    ...(createdAt.gte || createdAt.lt ? { createdAt } : {}),
    ...(prices.gte != null || prices.lte != null
      ? filters.priceBasis === "price"
        ? { unitPrice: prices }
        : { unitCost: prices }
      : {}),
  };

  const [total, receipts] = await Promise.all([
    prisma.posReceipt.count({ where }),
    prisma.posReceipt.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
    }),
  ]);

  const [products, variants, lots] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: [...new Set(receipts.map((receipt) => receipt.productId))] } },
      select: { id: true, type: true, setCode: true, rarityTier: true },
    }),
    prisma.productVariant.findMany({
      where: { id: { in: [...new Set(receipts.map((receipt) => receipt.variantId))] } },
      select: { id: true, condition: true },
    }),
    receiptLots(receipts.map((receipt) => receipt.id)),
  ]);
  const productById = new Map(products.map((product) => [product.id, product]));
  const conditionById = new Map(variants.map((variant) => [variant.id, variant.condition]));

  const rows = receipts.map((receipt): ReceivingHistoryRow => {
    const product = productById.get(receipt.productId);
    const lot = lots.get(receipt.id);
    return {
      id: receipt.id,
      receivedAt: receipt.createdAt.toISOString(),
      productId: receipt.productId,
      variantId: receipt.variantId,
      name: receipt.name,
      sku: receipt.sku,
      condition: conditionById.get(receipt.variantId) ?? null,
      type: product?.type ?? null,
      setCode: product?.setCode ?? null,
      rarityTier: product?.rarityTier ?? null,
      quantity: receipt.quantity,
      remaining: lot?.remaining ?? null,
      unitCost: receipt.unitCost,
      unitPrice: receipt.unitPrice,
      lotCode: lot?.lotCode ?? null,
      note: lot?.note ?? "",
    };
  });
  return pageResult(rows, total, page, take);
}

export async function listReceivingHistory(
  filters: ReceivingHistoryFilters,
  window: Window,
): Promise<ReceivingHistoryPage> {
  if (isDatabaseConfigured()) return listFromDb(filters, window);
  return listFromFile(filters, window);
}

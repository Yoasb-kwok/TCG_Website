import { NextRequest, NextResponse } from "next/server";
import {
  attachInboundLotBestEffort,
  deleteReceiptWithLots,
  inventoryTablesReady,
  lotCodeClash,
  lotCodeColumnReady,
} from "@/lib/inventory/store";
import { normalizeLotCode, resolveReceiptSellingPrice } from "@/lib/lot-code";
import { createReceipt, deleteReceipt, readLedger } from "@/lib/pos-ledger";
import { restoreVariantPrice, setReceivedStock, undoReceivedStock } from "@/lib/pos-inventory";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function GET() {
  const ledger = await readLedger();
  return NextResponse.json({ receipts: ledger.receipts });
}

async function revertReceipt(input: {
  variantId: string;
  quantity: number;
  previousPrice: number;
  wrotePrice: boolean;
  receiptId: string;
}) {
  const removed = await deleteReceiptWithLots(input.receiptId);
  if (!removed.ok) {
    await undoReceivedStock(input.variantId, input.quantity);
    await deleteReceipt(input.receiptId);
  }
  if (input.wrotePrice) await restoreVariantPrice(input.variantId, input.previousPrice);
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    productId?: string;
    variantId?: string;
    name?: string;
    sku?: string | null;
    quantity?: number;
    unitCost?: number;
    unitPrice?: number | null;
    updateSellingPrice?: boolean;
    lotCode?: unknown;
  } | null;

  const quantity = Math.floor(Number(body?.quantity));
  const variantId = body?.variantId ?? "";
  const submittedPrice = body?.unitPrice == null ? null : Number(body.unitPrice);
  if (!variantId || quantity < 1) {
    return NextResponse.json({ error: "請填寫數量同售價" }, { status: 400 });
  }

  let lotCode: string | null = null;
  try {
    lotCode = normalizeLotCode(body?.lotCode);
  } catch (error) {
    const message = error instanceof Error ? error.message : "批次標籤格式不正確";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "找不到這件貨" }, { status: 404 });
  }

  const current = await getPrisma().productVariant.findUnique({
    where: { id: variantId },
    select: { price: true },
  });
  if (!current) return NextResponse.json({ error: "找不到這件貨" }, { status: 404 });

  const pricing = resolveReceiptSellingPrice({
    currentPrice: current.price,
    submittedPrice: Number.isFinite(submittedPrice) ? submittedPrice : null,
    updateSellingPrice: body?.updateSellingPrice === true,
  });
  if (!pricing.ok) return NextResponse.json({ error: pricing.error }, { status: 400 });

  if (lotCode) {
    if (!(await lotCodeColumnReady())) {
      return NextResponse.json(
        { error: "批次標籤欄位未就緒，這次沒有入貨。請先套用 migration。" },
        { status: 503 },
      );
    }
    const clash = await lotCodeClash(lotCode);
    if (clash) return NextResponse.json({ error: clash }, { status: 409 });
  }

  const stock = await setReceivedStock(variantId, quantity, {
    value: pricing.price,
    write: pricing.writePrice,
  });
  if (!stock) return NextResponse.json({ error: "找不到這件貨" }, { status: 404 });

  const result = await createReceipt({
    productId: body?.productId || stock.productId,
    variantId,
    name: body?.name?.trim() || stock.name,
    sku: body?.sku ?? stock.sku,
    quantity,
    unitCost: Number(body?.unitCost),
    unitPrice: pricing.price,
  });
  if (!result.ok) {
    await undoReceivedStock(variantId, quantity);
    if (stock.wrotePrice) await restoreVariantPrice(variantId, stock.previousPrice);
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const lot = await attachInboundLotBestEffort({
    variantId,
    quantity,
    unitCost: result.receipt.unitCost,
    source: "RECEIPT",
    sourceId: result.receipt.id,
    receivedAt: new Date(result.receipt.createdAt),
    lotCode,
  });
  if (lotCode && (!lot || lot.lotCode?.toLowerCase() !== lotCode.toLowerCase())) {
    await revertReceipt({
      variantId,
      quantity,
      previousPrice: stock.previousPrice,
      wrotePrice: stock.wrotePrice,
      receiptId: result.receipt.id,
    });
    return NextResponse.json(
      { error: "批次標籤未能寫入，這筆入貨已撤回。請確認 migration 已套用，或換一個標籤。" },
      { status: 503 },
    );
  }
  return NextResponse.json({ receipt: result.receipt, stock: stock.stock, lot });
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (isDatabaseConfigured() && (await inventoryTablesReady().catch(() => false))) {
    const result = await deleteReceiptWithLots(id);
    if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    return NextResponse.json({ ok: true });
  }
  const result = await deleteReceipt(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 404 });
  await undoReceivedStock(result.receipt.variantId, result.receipt.quantity);
  return NextResponse.json({ ok: true });
}

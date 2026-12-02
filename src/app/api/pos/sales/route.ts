import { NextRequest, NextResponse } from "next/server";
import { syncPosSaleInventory } from "@/lib/inventory/store";
import { createSale, readLedger, voidSale } from "@/lib/pos-ledger";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    paymentMethod?: string;
    discount?: number;
    note?: string;
    items?: {
      name: string;
      sku?: string | null;
      quantity: number;
      unitPrice: number;
      unitCost: number;
    }[];
  } | null;

  try {
    const result = await createSale({
      paymentMethod: body?.paymentMethod ?? "",
      discount: body?.discount,
      note: body?.note,
      items: body?.items ?? [],
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    const inventory = await syncPosSaleInventory({
      direction: "sell",
      posSaleId: result.sale.id,
      lines: result.sale.items.map((item) => ({ sku: item.sku, quantity: item.quantity })),
    });
    return NextResponse.json({ sale: result.sale, inventory });
  } catch (error) {
    console.error("POST /api/pos/sales failed", error);
    return NextResponse.json({ error: "未能入帳，請再試一次" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const existing = (await readLedger()).sales.find((sale) => sale.id === id && !sale.voided);
  const result = await voidSale(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 404 });
  const inventory =
    existing == null
      ? { fifo: false, lines: [] }
      : await syncPosSaleInventory({
          direction: "void",
          posSaleId: id,
          lines: existing.items.map((item) => ({ sku: item.sku, quantity: item.quantity })),
        });
  return NextResponse.json({ ok: true, inventory });
}

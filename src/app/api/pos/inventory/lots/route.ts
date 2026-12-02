import { NextRequest, NextResponse } from "next/server";
import { apiError, failureResponse, requireStaff } from "@/lib/http-json";
import { createInboundLot, listVariantLots, type LotSource } from "@/lib/inventory/store";

const PUBLIC_SOURCES = new Set<LotSource>(["ADJUSTMENT", "OPENING"]);

export async function GET(request: NextRequest) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const variantId = request.nextUrl.searchParams.get("variantId")?.trim() ?? "";
  if (!variantId) return apiError(400, "VALIDATION", "請提供 variantId");
  const includeEmpty = request.nextUrl.searchParams.get("includeEmpty") === "1";
  try {
    const result = await listVariantLots(variantId, includeEmpty);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({
      variantId: result.variantId,
      stock: result.stock,
      trackedRemaining: result.trackedRemaining,
      untracked: result.untracked,
      drift: result.drift,
      lots: result.lots,
    });
  } catch {
    console.error("GET /api/pos/inventory/lots failed");
    return NextResponse.json({ error: "未能讀取批次", code: "INTERNAL" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const body = (await request.json().catch(() => null)) as {
    variantId?: unknown;
    quantity?: unknown;
    receivedAt?: unknown;
    unitCost?: unknown;
    source?: unknown;
    sourceId?: unknown;
    note?: unknown;
    adjustStock?: unknown;
  } | null;
  if (!body || typeof body.variantId !== "string" || !body.variantId.trim()) {
    return apiError(400, "VALIDATION", "請提供貨品規格");
  }
  if (typeof body.quantity !== "number") return apiError(400, "QUANTITY_INVALID", "數量必須是 1 或以上的整數");
  const source = (body.source ?? "ADJUSTMENT") as string;
  if (source === "RECEIPT" || source === "BUYBACK") {
    return apiError(400, "SOURCE_RESERVED", "進貨和收卡會自動開批次，請不要再用這個來源手開");
  }
  if (!PUBLIC_SOURCES.has(source as LotSource)) return apiError(400, "VALIDATION", "批次來源不正確");
  if (body.adjustStock !== undefined && typeof body.adjustStock !== "boolean") {
    return apiError(400, "VALIDATION", "adjustStock 必須是布林值");
  }
  if (body.unitCost !== undefined && body.unitCost !== null && typeof body.unitCost !== "number") {
    return apiError(400, "VALIDATION", "成本不正確");
  }
  if (body.note !== undefined && body.note !== null && typeof body.note !== "string") {
    return apiError(400, "VALIDATION", "備註格式不正確");
  }
  if (body.sourceId !== undefined && body.sourceId !== null && typeof body.sourceId !== "string") {
    return apiError(400, "VALIDATION", "來源編號格式不正確");
  }
  const receivedAt = body.receivedAt == null || body.receivedAt === "" ? new Date() : new Date(String(body.receivedAt));
  try {
    const result = await createInboundLot({
      variantId: body.variantId.trim(),
      quantity: body.quantity,
      receivedAt,
      unitCost: body.unitCost == null ? null : body.unitCost,
      source: source as LotSource,
      sourceId: typeof body.sourceId === "string" && body.sourceId.trim() ? body.sourceId.trim() : null,
      note: typeof body.note === "string" ? body.note.trim() : "",
      adjustStock: body.adjustStock !== false,
    });
    if (!result.ok) return failureResponse(result);
    return NextResponse.json(
      {
        lot: result.lot,
        stock: result.stock,
        trackedRemaining: result.trackedRemaining,
        untracked: result.untracked,
        drift: result.drift,
        idempotent: result.idempotent,
      },
      { status: result.idempotent ? 200 : 201 },
    );
  } catch {
    console.error("POST /api/pos/inventory/lots failed");
    return NextResponse.json({ error: "未能入庫", code: "INTERNAL" }, { status: 500 });
  }
}

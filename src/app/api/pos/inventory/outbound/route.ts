import { NextRequest, NextResponse } from "next/server";
import { apiError, failureResponse, requireStaff } from "@/lib/http-json";
import { commitOutbound, type MoveReason } from "@/lib/inventory/store";

const REASONS = new Set<MoveReason>(["POS_SALE", "SPECIAL_ORDER", "ADJUSTMENT"]);

export async function POST(request: NextRequest) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const body = (await request.json().catch(() => null)) as {
    variantId?: unknown;
    quantity?: unknown;
    reason?: unknown;
    allowUntracked?: unknown;
    posSaleId?: unknown;
    specialOrderId?: unknown;
  } | null;
  if (!body || typeof body.variantId !== "string" || !body.variantId.trim()) {
    return apiError(400, "VALIDATION", "請提供貨品規格");
  }
  if (typeof body.quantity !== "number") return apiError(400, "QUANTITY_INVALID", "數量必須是 1 或以上的整數");
  const reason = (body.reason ?? "ADJUSTMENT") as string;
  if (!REASONS.has(reason as MoveReason)) return apiError(400, "VALIDATION", "出庫原因不正確");
  if (body.allowUntracked !== undefined && typeof body.allowUntracked !== "boolean") {
    return apiError(400, "VALIDATION", "allowUntracked 必須是布林值");
  }
  try {
    const result = await commitOutbound({
      variantId: body.variantId.trim(),
      quantity: body.quantity,
      reason: reason as MoveReason,
      allowUntracked: body.allowUntracked === true,
      posSaleId: typeof body.posSaleId === "string" ? body.posSaleId : null,
      specialOrderId: typeof body.specialOrderId === "string" ? body.specialOrderId : null,
    });
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({
      variantId: result.variantId,
      quantity: result.quantity,
      heal: result.heal,
      takes: result.takes,
      untrackedQuantity: result.untrackedQuantity,
      stock: result.stock,
      trackedRemaining: result.trackedRemaining,
      untracked: result.untracked,
    });
  } catch {
    console.error("POST /api/pos/inventory/outbound failed");
    return NextResponse.json({ error: "未能出庫", code: "INTERNAL" }, { status: 500 });
  }
}

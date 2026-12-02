import { NextRequest, NextResponse } from "next/server";
import { apiError, failureResponse, requireStaff } from "@/lib/http-json";
import { reconcileVariant } from "@/lib/inventory/store";

export async function POST(request: NextRequest) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const body = (await request.json().catch(() => null)) as { variantId?: unknown } | null;
  if (!body || typeof body.variantId !== "string" || !body.variantId.trim()) {
    return apiError(400, "VALIDATION", "請提供貨品規格");
  }
  try {
    const result = await reconcileVariant(body.variantId.trim());
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({
      healed: result.healed,
      takes: result.takes,
      stock: result.stock,
      trackedRemaining: result.trackedRemaining,
      untracked: result.untracked,
      drift: result.drift,
    });
  } catch {
    console.error("POST /api/pos/inventory/reconcile failed");
    return NextResponse.json({ error: "未能核對批次", code: "INTERNAL" }, { status: 500 });
  }
}

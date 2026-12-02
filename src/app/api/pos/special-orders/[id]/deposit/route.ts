import { NextRequest, NextResponse } from "next/server";
import { failureResponse, requireStaff } from "@/lib/http-json";
import { recordSpecialOrderDeposit } from "@/lib/special-order/store";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  try {
    const result = await recordSpecialOrderDeposit(id, body);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({ order: result.order });
  } catch {
    console.error("POST /api/pos/special-orders/[id]/deposit failed");
    return NextResponse.json({ error: "未能記下訂金", code: "INTERNAL" }, { status: 500 });
  }
}

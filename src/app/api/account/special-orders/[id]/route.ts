import { NextRequest, NextResponse } from "next/server";
import { apiError, failureResponse, requireCustomer } from "@/lib/http-json";
import { getSpecialOrder } from "@/lib/special-order/store";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authCheck = await requireCustomer();
  if (!authCheck.ok) return authCheck.response;
  const userId = authCheck.session.user.id;
  if (!userId) return apiError(401, "UNAUTHENTICATED", "請先登入");
  const { id } = await params;
  try {
    const result = await getSpecialOrder(id, "customer", userId);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({ order: result.order });
  } catch {
    console.error("GET /api/account/special-orders/[id] failed");
    return NextResponse.json({ error: "未能讀取落訂單", code: "INTERNAL" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { apiError, failureResponse, requireCustomer } from "@/lib/http-json";
import { listSpecialOrders } from "@/lib/special-order/store";

export async function GET(request: NextRequest) {
  const authCheck = await requireCustomer();
  if (!authCheck.ok) return authCheck.response;
  const requested = request.nextUrl.searchParams.get("userId");
  const userId = authCheck.session.user.id;
  if (!userId) return apiError(401, "UNAUTHENTICATED", "請先登入");
  if (requested && requested !== userId) {
    return apiError(403, "FORBIDDEN", "只能查看自己的落訂單");
  }
  try {
    const result = await listSpecialOrders({
      status: request.nextUrl.searchParams.get("status"),
      page: Number(request.nextUrl.searchParams.get("page") ?? "1"),
      limit: Number(request.nextUrl.searchParams.get("limit") ?? "50"),
      userId,
      audience: "customer",
    });
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({
      orders: result.orders,
      page: result.page,
      limit: result.limit,
      total: result.total,
    });
  } catch {
    console.error("GET /api/account/special-orders failed");
    return NextResponse.json({ error: "未能讀取落訂單", code: "INTERNAL" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { failureResponse, requireStaff } from "@/lib/http-json";
import { createSpecialOrder, listSpecialOrders } from "@/lib/special-order/store";

export async function GET(request: NextRequest) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const params = request.nextUrl.searchParams;
  try {
    const result = await listSpecialOrders({
      status: params.get("status"),
      phone: params.get("phone"),
      q: params.get("q"),
      page: Number(params.get("page") ?? "1"),
      limit: Number(params.get("limit") ?? "50"),
      audience: "staff",
    });
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({
      orders: result.orders,
      page: result.page,
      limit: result.limit,
      total: result.total,
    });
  } catch {
    console.error("GET /api/pos/special-orders failed");
    return NextResponse.json({ error: "未能讀取落訂單", code: "INTERNAL" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const body = await request.json().catch(() => null);
  try {
    const result = await createSpecialOrder(body);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({ order: result.order }, { status: 201 });
  } catch {
    console.error("POST /api/pos/special-orders failed");
    return NextResponse.json({ error: "未能建立落訂單", code: "INTERNAL" }, { status: 500 });
  }
}

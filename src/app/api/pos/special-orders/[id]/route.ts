import { NextRequest, NextResponse } from "next/server";
import { failureResponse, requireStaff } from "@/lib/http-json";
import { getSpecialOrder, updateSpecialOrder } from "@/lib/special-order/store";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const { id } = await params;
  try {
    const result = await getSpecialOrder(id, "staff");
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({ order: result.order });
  } catch {
    console.error("GET /api/pos/special-orders/[id] failed");
    return NextResponse.json({ error: "未能讀取落訂單", code: "INTERNAL" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  try {
    const result = await updateSpecialOrder(id, body);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({ order: result.order });
  } catch {
    console.error("PATCH /api/pos/special-orders/[id] failed");
    return NextResponse.json({ error: "未能更新落訂單", code: "INTERNAL" }, { status: 500 });
  }
}

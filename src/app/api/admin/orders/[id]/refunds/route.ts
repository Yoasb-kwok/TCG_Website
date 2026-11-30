import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { refundMerchandise } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  let body: {
    refundKey?: unknown;
    amountHkd?: unknown;
    eligibleHkd?: unknown;
    lines?: { orderItemId?: unknown; quantity?: unknown }[];
    note?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }
  const { id } = await params;
  const lines = Array.isArray(body.lines)
    ? body.lines
        .map((line) => ({
          orderItemId: typeof line.orderItemId === "string" ? line.orderItemId : "",
          quantity: typeof line.quantity === "number" ? line.quantity : Number(line.quantity),
        }))
        .filter((line) => line.orderItemId)
    : undefined;
  const result = await refundMerchandise(getPrisma(), {
    orderId: id,
    refundKey: typeof body.refundKey === "string" ? body.refundKey : "",
    amountHkd: typeof body.amountHkd === "number" ? body.amountHkd : undefined,
    eligibleHkd: typeof body.eligibleHkd === "number" ? body.eligibleHkd : undefined,
    lines,
    note: typeof body.note === "string" ? body.note : undefined,
    now: new Date(),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

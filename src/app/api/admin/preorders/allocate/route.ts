import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { allocatePreorders } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  let body: { variantId?: unknown; quantity?: unknown; confirmRefunds?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }
  if (typeof body.variantId !== "string" || !body.variantId.trim()) {
    return NextResponse.json({ error: "請提供 variantId" }, { status: 400 });
  }
  const quantity = typeof body.quantity === "number" ? body.quantity : Number(body.quantity);
  const result = await allocatePreorders(getPrisma(), {
    variantId: body.variantId.trim(),
    quantity,
    confirmRefunds: body.confirmRefunds === true,
    now: new Date(),
  });
  if (!result.ok) return NextResponse.json(result, { status: result.status });
  return NextResponse.json(result);
}

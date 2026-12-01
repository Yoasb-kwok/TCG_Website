import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { canMarkCompleted } from "@/lib/phase2/preorder";
import { accruePointsForCompletedOrder } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const { id } = await params;
  const { status } = (await request.json()) as { status: string };
  const allowed = ["PENDING", "PAID", "SHIPPED", "COMPLETED", "CANCELLED"] as const;
  if (!allowed.includes(status as (typeof allowed)[number])) {
    return NextResponse.json({ error: "訂單狀態不正確" }, { status: 400 });
  }
  const nextStatus = status as (typeof allowed)[number];
  const prisma = getPrisma();
  const existing = await prisma.order.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!existing) return NextResponse.json({ error: "找不到訂單" }, { status: 404 });
  if (nextStatus === "COMPLETED") {
    const check = canMarkCompleted(existing);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const order = await prisma.order.update({
    where: { id },
    data: { status: nextStatus },
    include: { items: { include: { variant: { include: { product: true } } } } },
  });

  let points = null;
  if (nextStatus === "COMPLETED" && existing.status !== "COMPLETED") {
    const previouslyPaid = existing.status === "PAID" || existing.status === "SHIPPED";
    points = await accruePointsForCompletedOrder(prisma, id, new Date(), previouslyPaid);
  }

  return NextResponse.json({ order, points });
}

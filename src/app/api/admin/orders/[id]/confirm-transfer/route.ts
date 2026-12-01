import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { confirmTransferPayment } from "@/lib/phase2/store";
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
  const { id } = await params;
  let paymentId: string | null = null;
  try {
    const body = (await request.json()) as { paymentId?: unknown };
    if (typeof body.paymentId === "string" && body.paymentId.trim()) paymentId = body.paymentId.trim();
  } catch {
    paymentId = null;
  }
  const result = await confirmTransferPayment(getPrisma(), { orderId: id, paymentId, now: new Date() });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, paymentId: result.paymentId });
}

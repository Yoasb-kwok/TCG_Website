import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { buildArrivalNotice } from "@/lib/phase2/preorder";
import { recordArrivalNotice } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const { id } = await params;
  const recorded = await recordArrivalNotice(getPrisma(), id, new Date());
  if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
  const notice = buildArrivalNotice({
    orderId: recorded.orderId,
    balanceDueAt: recorded.balanceDueAt,
    whatsappEnv: process.env.WHATSAPP_NUMBER,
    customerServiceEmail: process.env.CUSTOMER_SERVICE_EMAIL,
  });
  return NextResponse.json({
    ...notice,
    balanceAmount: recorded.balanceAmount,
    forfeitDueAt: recorded.forfeitDueAt.toISOString(),
  });
}

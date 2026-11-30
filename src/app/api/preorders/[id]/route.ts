import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-server";
import { getPreorderForActor } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireUser();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const { id } = await params;
  const result = await getPreorderForActor(
    getPrisma(),
    id,
    authCheck.session.user.id,
    authCheck.session.user.role === "ADMIN",
  );
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  const order = { ...result.order };
  delete order.userId;
  return NextResponse.json({ order });
}

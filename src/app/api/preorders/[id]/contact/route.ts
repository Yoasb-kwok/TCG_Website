import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-server";
import { recordPreorderContact } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireUser();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const { id } = await params;
  const result = await recordPreorderContact(getPrisma(), {
    orderId: id,
    userId: authCheck.session.user.id,
    isAdmin: authCheck.session.user.role === "ADMIN",
    now: new Date(),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

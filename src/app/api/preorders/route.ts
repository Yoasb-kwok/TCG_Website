import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-server";
import { listPreordersForUser } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function GET() {
  const authCheck = await requireUser();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const orders = await listPreordersForUser(getPrisma(), authCheck.session.user.id);
  return NextResponse.json({ orders });
}

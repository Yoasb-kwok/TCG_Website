import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { isTournamentStatus, parseTournamentInput } from "@/lib/admin-tournaments";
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
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseTournamentInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const prisma = getPrisma();
  const existing = await prisma.tournament.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "找不到賽事" }, { status: 404 });

  const tournament = await prisma.tournament.update({
    where: { id },
    data: {
      ...parsed.data,
      ...(isTournamentStatus(body?.status) ? { status: body.status } : {}),
    },
  });
  return NextResponse.json({ tournament });
}

/** Registrations go with the tournament (FK is ON DELETE CASCADE; removed explicitly too). */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const { id } = await params;
  const prisma = getPrisma();
  const existing = await prisma.tournament.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "找不到賽事" }, { status: 404 });

  try {
    const [registrations] = await prisma.$transaction([
      prisma.tournamentRegistration.deleteMany({ where: { tournamentId: id } }),
      prisma.tournament.delete({ where: { id } }),
    ]);
    return NextResponse.json({ ok: true, id, deletedRegistrations: registrations.count });
  } catch (error) {
    console.error("tournament delete failed", error);
    return NextResponse.json({ error: "刪除失敗，請稍後再試" }, { status: 500 });
  }
}

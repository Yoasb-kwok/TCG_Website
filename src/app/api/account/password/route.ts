import { NextRequest, NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "@/lib/auth-password";
import { requireUser } from "@/lib/auth-server";
import { parseChangePassword } from "@/lib/change-password";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const authCheck = await requireUser();
  if (!authCheck.ok) return authCheck.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseChangePassword(body ?? {});
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, fields: parsed.fields }, { status: 400 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: authCheck.session.user.id },
    select: { id: true, passwordHash: true },
  });
  if (!user?.passwordHash || !(await verifyPassword(parsed.value.currentPassword, user.passwordHash))) {
    return NextResponse.json(
      { error: "目前密碼不正確", fields: { currentPassword: "目前密碼不正確" } },
      { status: 400 },
    );
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.value.newPassword) },
  });
  return NextResponse.json({ ok: true });
}

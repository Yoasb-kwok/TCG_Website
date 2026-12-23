import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth-password";
import { prismaOtpStore } from "@/lib/email-otp-store";
import { completeMemberSignup } from "@/lib/member-signup";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const prisma = getPrisma();
  const result = await completeMemberSignup(body as Record<string, unknown>, {
    otpStore: prismaOtpStore(),
    findUserByEmail: (email) => prisma.user.findUnique({ where: { email }, select: { id: true } }),
    createUser: (data) =>
      prisma.user.create({
        data: { ...data, role: "USER" },
        select: { id: true, email: true, name: true, phone: true, pokemonId: true, role: true },
      }),
    hashPassword,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  }
  return NextResponse.json({ user: result.user }, { status: 201 });
}

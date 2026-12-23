import { NextRequest, NextResponse } from "next/server";
import { createResendSender, emailConfig } from "@/lib/email";
import { requestEmailOtp, type OtpPurpose } from "@/lib/email-otp";
import { prismaOtpStore } from "@/lib/email-otp-store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { normalizeEmail } from "@/lib/registration-input";
import { getSiteBrand } from "@/lib/site-brand";
import { accountExistsError } from "@/lib/tournament-guest-signup";

const PURPOSES: Record<string, OtpPurpose> = {
  signup: "MEMBER_SIGNUP",
  tournament: "TOURNAMENT_SIGNUP",
};

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    email?: unknown;
    purpose?: unknown;
    slug?: unknown;
  } | null;
  const purpose = typeof body?.purpose === "string" ? PURPOSES[body.purpose] : undefined;
  if (!purpose) {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }
  const email = typeof body?.email === "string" ? normalizeEmail(body.email) : null;
  if (!email) {
    return NextResponse.json({ error: "請輸入正確的電郵地址", code: "INVALID_EMAIL" }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const config = emailConfig();
  if (!config.ok) {
    return NextResponse.json({ error: config.error, code: "EMAIL_NOT_CONFIGURED" }, { status: 503 });
  }

  const existing = await getPrisma().user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    if (purpose === "TOURNAMENT_SIGNUP") {
      const slug = typeof body?.slug === "string" ? body.slug : "";
      return NextResponse.json(accountExistsError(slug), { status: 409 });
    }
    return NextResponse.json({ error: "此電郵已被註冊", code: "ACCOUNT_EXISTS" }, { status: 409 });
  }

  const brand = await getSiteBrand();
  const result = await requestEmailOtp(email, purpose, {
    store: prismaOtpStore(),
    send: createResendSender(),
    brand: brand.name,
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, code: result.code, retryAfterSeconds: result.retryAfterSeconds },
      { status: result.status },
    );
  }
  return NextResponse.json(result);
}

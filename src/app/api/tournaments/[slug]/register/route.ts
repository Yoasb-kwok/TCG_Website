import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { hashPassword } from "@/lib/auth-password";
import { isCustomerAccount, isStaffAccount } from "@/lib/customer-prefill";
import { createResendSender, emailConfig } from "@/lib/email";
import { prismaOtpStore } from "@/lib/email-otp-store";
import { formatDate } from "@/lib/format";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { decodeRouteSlug } from "@/lib/registration-input";
import { getSiteBrand } from "@/lib/site-brand";
import { generateTemporaryPassword } from "@/lib/temporary-password";
import { registerGuestWithOtp } from "@/lib/tournament-guest-signup";
import {
  SIGNUP_COOKIE,
  cancelTournamentRegistration,
  findTournamentForRegistration,
  registerForTournament,
  removeSignupCookie,
  serializeSignupCookie,
  type CancelOwner,
  type RegistrationRecord,
} from "@/lib/tournament-registrations";

function signupCookie(value: string) {
  return {
    name: SIGNUP_COOKIE,
    value,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
    secure: process.env.NODE_ENV === "production",
  };
}

async function signedInOwner(): Promise<CancelOwner | null> {
  const session = await auth();
  const userId = session?.user?.id?.trim();
  const email = session?.user?.email?.trim();
  if (!userId || !email) return null;
  return { userId, email };
}

/** Staff entering a walk-in player must not link that entry to the staff account. */
async function registeringCustomer(): Promise<{
  owner: CancelOwner | null;
  staff: boolean;
  member: boolean;
}> {
  const session = await auth();
  if (isStaffAccount(session?.user)) return { owner: null, staff: true, member: false };
  const userId = session?.user?.id?.trim();
  const email = session?.user?.email?.trim();
  const member = isCustomerAccount(session?.user) && Boolean(userId && email);
  return { owner: member ? { userId: userId!, email: email! } : null, staff: false, member };
}

type RegisterBody = {
  playerName?: string;
  email?: string;
  phone?: string;
  otp?: string;
} | null;

function registeredResponse(
  request: NextRequest,
  slug: string,
  registration: RegistrationRecord,
  staff: boolean,
  extra: { accountCreated?: boolean; passwordEmailed?: boolean } = {},
) {
  const response = NextResponse.json(
    {
      registration: {
        id: registration.id,
        slug: registration.slug,
        playerName: registration.playerName,
        email: registration.email,
        phone: registration.phone,
        createdAt: registration.createdAt,
      },
      ...extra,
    },
    { status: 201 },
  );
  if (!staff) {
    response.cookies.set(
      signupCookie(serializeSignupCookie(request.cookies.get(SIGNUP_COOKIE)?.value, slug)),
    );
  }
  return response;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug: rawSlug } = await params;
  const slug = decodeRouteSlug(rawSlug);
  const [{ owner, staff, member }, body] = await Promise.all([
    registeringCustomer(),
    request.json().catch(() => null) as Promise<RegisterBody>,
  ]);
  const input = {
    playerName: body?.playerName ?? "",
    email: body?.email ?? "",
    phone: body?.phone ?? "",
  };

  // Signed-in members skip the email code. Staff walk-in entry stays as before (#116).
  // The local JSON demo without a database also skips the code.
  if (member || staff || !isDatabaseConfigured()) {
    const result = await registerForTournament(slug, input, undefined, owner);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return registeredResponse(request, slug, result.registration, staff);
  }

  const config = emailConfig();
  if (!config.ok) {
    return NextResponse.json({ error: config.error, code: "EMAIL_NOT_CONFIGURED" }, { status: 503 });
  }

  const prisma = getPrisma();
  const brand = await getSiteBrand();
  const loginUrl = new URL(
    `/login?callbackUrl=${encodeURIComponent("/account/password")}`,
    request.nextUrl.origin,
  ).toString();

  const result = await registerGuestWithOtp(
    slug,
    { ...input, otp: body?.otp ?? "" },
    {
      otpStore: prismaOtpStore(),
      findUserByEmail: (address) =>
        prisma.user.findUnique({ where: { email: address }, select: { id: true } }),
      findTournament: (target) => findTournamentForRegistration(target),
      register: (target, parsed) => registerForTournament(target, parsed, undefined, null),
      createMember: (data) =>
        prisma.user.create({ data: { ...data, role: "USER" }, select: { id: true } }),
      linkRegistration: async (registrationId, memberId) => {
        await prisma.tournamentRegistration.update({
          where: { id: registrationId },
          data: { userId: memberId },
        });
      },
      hashPassword,
      generatePassword: () => generateTemporaryPassword(),
      send: createResendSender(),
      brand: brand.name,
      loginUrl,
      formatStartsAt: formatDate,
    },
  );

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, code: result.code, loginUrl: result.loginUrl },
      { status: result.status },
    );
  }
  return registeredResponse(request, slug, result.registration, false, {
    accountCreated: result.accountCreated,
    passwordEmailed: result.passwordEmailed,
  });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug: rawSlug } = await params;
  const slug = decodeRouteSlug(rawSlug);
  const owner = await signedInOwner();
  if (!owner) {
    return NextResponse.json({ error: "請先登入" }, { status: 401 });
  }

  const result = await cancelTournamentRegistration(slug, owner);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(
    signupCookie(removeSignupCookie(request.cookies.get(SIGNUP_COOKIE)?.value, slug)),
  );
  return response;
}

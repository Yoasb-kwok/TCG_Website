import type { EmailSender } from "@/lib/email";
import { checkEmailOtp, consumeEmailOtp, type OtpStore } from "@/lib/email-otp";
import { tournamentWelcomeEmail } from "@/lib/email-templates";
import { parseRegistrationInput } from "@/lib/registration-input";
import type { RegistrationRecord } from "@/lib/tournament-registrations";
import type { RegistrationInput } from "@/lib/types";

export const ACCOUNT_EXISTS_MESSAGE = "此電郵已有會員帳戶，請先登入再報名。";

export function tournamentLoginUrl(slug: string): string {
  const back = `/tournaments/${encodeURIComponent(slug)}/register`;
  return `/login?callbackUrl=${encodeURIComponent(back)}`;
}

export function accountExistsError(slug: string) {
  return { error: ACCOUNT_EXISTS_MESSAGE, code: "ACCOUNT_EXISTS" as const, loginUrl: tournamentLoginUrl(slug) };
}

export type GuestTournament = { title: string; startsAt: string; location: string };

export type GuestSignupDeps = {
  otpStore: OtpStore;
  findUserByEmail(email: string): Promise<{ id: string } | null>;
  findTournament(slug: string): Promise<GuestTournament | null>;
  register(
    slug: string,
    input: RegistrationInput,
  ): Promise<{ ok: true; registration: RegistrationRecord } | { ok: false; error: string; status: number }>;
  createMember(data: {
    email: string;
    name: string;
    phone: string;
    passwordHash: string;
  }): Promise<{ id: string }>;
  linkRegistration(registrationId: string, userId: string): Promise<void>;
  hashPassword(password: string): Promise<string>;
  generatePassword(): string;
  send: EmailSender;
  brand: string;
  /** Absolute URL to the login page; it continues to the change-password page. */
  loginUrl: string;
  formatStartsAt(iso: string): string;
  now?: () => Date;
  otpSecret?: string;
};

export type GuestSignupResult =
  | {
      ok: true;
      registration: RegistrationRecord;
      accountCreated: boolean;
      passwordEmailed: boolean;
    }
  | { ok: false; error: string; status: number; code?: string; loginUrl?: string };

/**
 * First-time player, not signed in as a member:
 * the email must be new, the emailed code must match, then the seat is taken
 * and a member account with a one-time password is created and emailed.
 */
export async function registerGuestWithOtp(
  slug: string,
  body: { playerName?: string | null; email?: string | null; phone?: string | null; otp?: string | null },
  deps: GuestSignupDeps,
): Promise<GuestSignupResult> {
  const parsed = parseRegistrationInput(body);
  if (!parsed.ok) return parsed;
  const input = parsed.value;

  if (await deps.findUserByEmail(input.email)) {
    return { ok: false, status: 409, ...accountExistsError(slug) };
  }

  const otp = (body.otp ?? "").trim();
  if (!otp) {
    return { ok: false, error: "請先發送並輸入電郵驗證碼", status: 400, code: "OTP_REQUIRED" };
  }
  const verifyDeps = { store: deps.otpStore, now: deps.now, secret: deps.otpSecret };
  const verified = await checkEmailOtp(input.email, "TOURNAMENT_SIGNUP", otp, verifyDeps);
  if (!verified.ok) {
    return { ok: false, error: verified.error, status: verified.status, code: verified.code };
  }

  const registered = await deps.register(slug, input);
  if (!registered.ok) return registered;
  await consumeEmailOtp(verified.otpId, verifyDeps);

  const password = deps.generatePassword();
  let userId: string | null = null;
  try {
    const member = await deps.createMember({
      email: input.email,
      name: input.playerName,
      phone: input.phone,
      passwordHash: await deps.hashPassword(password),
    });
    userId = member.id;
  } catch (error) {
    // P2002: an account with this email appeared after the check above. The seat stays.
    if ((error as { code?: unknown } | null)?.code !== "P2002") {
      console.error("Tournament auto-signup failed:", error instanceof Error ? error.message : error);
    }
  }
  if (!userId) {
    return { ok: true, registration: registered.registration, accountCreated: false, passwordEmailed: false };
  }

  try {
    await deps.linkRegistration(registered.registration.id, userId);
  } catch (error) {
    console.error("Link registration to new member failed:", error instanceof Error ? error.message : error);
  }

  const tournament = await deps.findTournament(slug).catch(() => null);
  const sent = await deps.send(
    tournamentWelcomeEmail({
      to: input.email,
      brand: deps.brand,
      playerName: input.playerName,
      tournamentTitle: tournament?.title ?? slug,
      startsAtLabel: tournament ? deps.formatStartsAt(tournament.startsAt) : "",
      location: tournament?.location ?? "",
      temporaryPassword: password,
      loginUrl: deps.loginUrl,
    }),
  );

  return {
    ok: true,
    registration: { ...registered.registration, userId },
    accountCreated: true,
    passwordEmailed: sent.ok,
  };
}

import { checkEmailOtp, consumeEmailOtp, type OtpStore } from "@/lib/email-otp";
import { parseMemberRegistration } from "@/lib/member-register";

export type SignupMember = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  pokemonId: string | null;
  role: "USER" | "ADMIN";
};

export type MemberSignupDeps = {
  otpStore: OtpStore;
  findUserByEmail(email: string): Promise<{ id: string } | null>;
  createUser(data: {
    email: string;
    passwordHash: string;
    name: string | null;
    phone: string;
    pokemonId: string;
  }): Promise<SignupMember>;
  hashPassword(password: string): Promise<string>;
  now?: () => Date;
  otpSecret?: string;
};

export type MemberSignupResult =
  | { ok: true; user: SignupMember }
  | { ok: false; error: string; status: number; code?: string };

export async function completeMemberSignup(
  body: Record<string, unknown>,
  deps: MemberSignupDeps,
): Promise<MemberSignupResult> {
  const parsed = parseMemberRegistration(body);
  if (!parsed.ok) return { ok: false, error: parsed.error, status: parsed.status };

  const { email, password, otp, name, phone, pokemonId } = parsed.value;
  if (await deps.findUserByEmail(email)) {
    return { ok: false, error: "此電郵已被註冊", status: 409, code: "ACCOUNT_EXISTS" };
  }

  const verifyDeps = { store: deps.otpStore, now: deps.now, secret: deps.otpSecret };
  const verified = await checkEmailOtp(email, "MEMBER_SIGNUP", otp, verifyDeps);
  if (!verified.ok) return { ok: false, error: verified.error, status: verified.status, code: verified.code };

  const passwordHash = await deps.hashPassword(password);
  let user: SignupMember;
  try {
    user = await deps.createUser({ email, passwordHash, name, phone, pokemonId });
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "P2002") {
      return { ok: false, error: "此電郵已被註冊", status: 409, code: "ACCOUNT_EXISTS" };
    }
    throw error;
  }
  await consumeEmailOtp(verified.otpId, verifyDeps);
  return { ok: true, user };
}

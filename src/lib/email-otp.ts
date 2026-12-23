import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { EmailSender } from "@/lib/email";
import { otpEmail } from "@/lib/email-templates";

export type OtpPurpose = "MEMBER_SIGNUP" | "TOURNAMENT_SIGNUP";

export const OTP_TTL_MINUTES = 10;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_SENDS_PER_HOUR = 5;

const PURPOSE_LABEL: Record<OtpPurpose, string> = {
  MEMBER_SIGNUP: "註冊會員",
  TOURNAMENT_SIGNUP: "報名店賽",
};

export type OtpRow = {
  id: string;
  email: string;
  purpose: OtpPurpose;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
};

export type OtpStore = {
  latest(email: string, purpose: OtpPurpose): Promise<OtpRow | null>;
  countSince(email: string, purpose: OtpPurpose, since: Date): Promise<number>;
  create(row: Pick<OtpRow, "email" | "purpose" | "codeHash" | "expiresAt" | "createdAt">): Promise<OtpRow>;
  remove(id: string): Promise<void>;
  incrementAttempts(id: string): Promise<void>;
  /** Marks the row used only if it is still unused. Returns false when another request won. */
  consume(id: string, at: Date): Promise<boolean>;
};

export type OtpFailureCode =
  | "OTP_COOLDOWN"
  | "OTP_RATE_LIMITED"
  | "OTP_INVALID_FORMAT"
  | "OTP_NOT_FOUND"
  | "OTP_EXPIRED"
  | "OTP_TOO_MANY_ATTEMPTS"
  | "OTP_MISMATCH"
  | "EMAIL_NOT_CONFIGURED"
  | "EMAIL_SEND_FAILED";

export type OtpFailure = {
  ok: false;
  code: OtpFailureCode;
  error: string;
  status: number;
  retryAfterSeconds?: number;
};

export function isOtpCodeFormat(code: string): boolean {
  return /^\d{6}$/.test(code);
}

export function generateOtpCode(random: (max: number) => number = randomInt): string {
  let code = "";
  for (let i = 0; i < 6; i += 1) code += String(random(10));
  return code;
}

function otpSecret(env: NodeJS.ProcessEnv = process.env): string {
  return env.AUTH_SECRET?.trim() || "tcg-email-otp";
}

export function hashOtpCode(email: string, purpose: OtpPurpose, code: string, secret = otpSecret()): string {
  return createHmac("sha256", secret).update(`${purpose}:${email}:${code}`).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

export type RequestOtpDeps = {
  store: OtpStore;
  send: EmailSender;
  brand: string;
  now?: () => Date;
  generateCode?: () => string;
  secret?: string;
};

export async function requestEmailOtp(
  email: string,
  purpose: OtpPurpose,
  deps: RequestOtpDeps,
): Promise<{ ok: true; cooldownSeconds: number; expiresInSeconds: number } | OtpFailure> {
  const now = deps.now?.() ?? new Date();
  const latest = await deps.store.latest(email, purpose);
  if (latest) {
    const elapsed = Math.floor((now.getTime() - latest.createdAt.getTime()) / 1000);
    if (elapsed < OTP_RESEND_COOLDOWN_SECONDS) {
      const retryAfterSeconds = OTP_RESEND_COOLDOWN_SECONDS - elapsed;
      return {
        ok: false,
        code: "OTP_COOLDOWN",
        error: `請於 ${retryAfterSeconds} 秒後再重新發送驗證碼`,
        status: 429,
        retryAfterSeconds,
      };
    }
  }
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  if ((await deps.store.countSince(email, purpose, hourAgo)) >= OTP_MAX_SENDS_PER_HOUR) {
    return {
      ok: false,
      code: "OTP_RATE_LIMITED",
      error: "驗證碼發送次數過多，請一小時後再試",
      status: 429,
    };
  }

  const code = deps.generateCode?.() ?? generateOtpCode();
  const row = await deps.store.create({
    email,
    purpose,
    codeHash: hashOtpCode(email, purpose, code, deps.secret),
    expiresAt: new Date(now.getTime() + OTP_TTL_MINUTES * 60 * 1000),
    createdAt: now,
  });

  const sent = await deps.send(
    otpEmail({
      to: email,
      code,
      brand: deps.brand,
      purposeLabel: PURPOSE_LABEL[purpose],
      ttlMinutes: OTP_TTL_MINUTES,
    }),
  );
  if (!sent.ok) {
    await deps.store.remove(row.id);
    return { ok: false, code: sent.code, error: sent.error, status: sent.status };
  }
  return {
    ok: true,
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    expiresInSeconds: OTP_TTL_MINUTES * 60,
  };
}

export type VerifyOtpDeps = {
  store: OtpStore;
  now?: () => Date;
  secret?: string;
};

/**
 * Checks the latest code for this email and purpose without using it up,
 * so a signup that fails for an unrelated reason (full event, taken email) can retry.
 * Call consumeEmailOtp once the protected action succeeds.
 */
export async function checkEmailOtp(
  email: string,
  purpose: OtpPurpose,
  code: string,
  deps: VerifyOtpDeps,
): Promise<{ ok: true; otpId: string } | OtpFailure> {
  const trimmed = code.trim();
  if (!isOtpCodeFormat(trimmed)) {
    return { ok: false, code: "OTP_INVALID_FORMAT", error: "請輸入 6 位數字驗證碼", status: 400 };
  }
  const now = deps.now?.() ?? new Date();
  const row = await deps.store.latest(email, purpose);
  if (!row || row.consumedAt) {
    return { ok: false, code: "OTP_NOT_FOUND", error: "請先發送驗證碼到你的電郵", status: 400 };
  }
  if (row.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, code: "OTP_EXPIRED", error: "驗證碼已過期，請重新發送", status: 400 };
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    return {
      ok: false,
      code: "OTP_TOO_MANY_ATTEMPTS",
      error: "驗證碼錯誤次數過多，請重新發送",
      status: 429,
    };
  }
  if (!sameHash(row.codeHash, hashOtpCode(email, purpose, trimmed, deps.secret))) {
    await deps.store.incrementAttempts(row.id);
    const left = OTP_MAX_ATTEMPTS - row.attempts - 1;
    return {
      ok: false,
      code: "OTP_MISMATCH",
      error: left > 0 ? `驗證碼不正確（尚餘 ${left} 次機會）` : "驗證碼錯誤次數過多，請重新發送",
      status: 400,
    };
  }
  return { ok: true, otpId: row.id };
}

export async function consumeEmailOtp(otpId: string, deps: VerifyOtpDeps): Promise<boolean> {
  return deps.store.consume(otpId, deps.now?.() ?? new Date());
}

/** Test helper and local fallback. Production uses prismaOtpStore. */
export function memoryOtpStore(rows: OtpRow[] = []): OtpStore & { rows: OtpRow[] } {
  let seq = rows.length;
  return {
    rows,
    async latest(email, purpose) {
      const mine = rows
        .filter((row) => row.email === email && row.purpose === purpose)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return mine[0] ?? null;
    },
    async countSince(email, purpose, since) {
      return rows.filter(
        (row) => row.email === email && row.purpose === purpose && row.createdAt >= since,
      ).length;
    },
    async create(input) {
      seq += 1;
      const row: OtpRow = {
        id: `otp-${seq}`,
        attempts: 0,
        consumedAt: null,
        ...input,
      };
      rows.push(row);
      return row;
    },
    async remove(id) {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
    },
    async incrementAttempts(id) {
      const row = rows.find((item) => item.id === id);
      if (row) row.attempts += 1;
    },
    async consume(id, at) {
      const row = rows.find((item) => item.id === id);
      if (!row || row.consumedAt) return false;
      row.consumedAt = at;
      return true;
    },
  };
}

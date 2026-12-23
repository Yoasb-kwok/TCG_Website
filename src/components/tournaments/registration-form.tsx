"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmailOtpField, type OtpAccountExists } from "@/components/auth/email-otp-field";
import { CancelRegistrationButton } from "@/components/tournaments/cancel-registration-button";
import { TournamentCustomerActions } from "@/components/tournaments/customer-actions";
import { formatDate } from "@/lib/format";
import { normalizeEmail, normalizePhone } from "@/lib/registration-input";

const quietClass =
  "inline-flex h-8 items-center text-sm font-medium text-muted-foreground";
const detailClass =
  "inline-flex h-8 items-center justify-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted";

function DetailsLink({ slug }: { slug: string }) {
  return (
    <Link href={`/tournaments/${slug}`} className={detailClass}>
      比賽詳情
    </Link>
  );
}

export function RegistrationForm({
  slug,
  title,
  startsAt,
  location,
  closedLabel,
  accountEmail = null,
  accountName = null,
  isMember = false,
  isStaff = false,
  otpRequired = true,
  signedUp = false,
  canCancel = false,
}: {
  slug: string;
  title: string;
  startsAt: string;
  location: string;
  closedLabel: string | null;
  accountEmail?: string | null;
  accountName?: string | null;
  /** Signed in as a regular member. Guests verify their email with a code. */
  isMember?: boolean;
  /** Staff walk-in entry keeps the previous form: no OTP and no staff pre-fill. */
  isStaff?: boolean;
  /** False only for the local JSON demo without DATABASE_URL. */
  otpRequired?: boolean;
  /** Already on the roster when the page rendered. */
  signedUp?: boolean;
  canCancel?: boolean;
}) {
  const router = useRouter();
  const [playerName, setPlayerName] = useState(accountName ?? "");
  const [email, setEmail] = useState(accountEmail ?? "");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [otp, setOtp] = useState("");
  const [accountExists, setAccountExists] = useState<OtpAccountExists | null>(null);
  const [done, setDone] = useState(false);
  const [accountCreated, setAccountCreated] = useState<{ passwordEmailed: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const needsOtp = otpRequired && !isMember && !isStaff;
  const loginHref = `/login?callbackUrl=${encodeURIComponent(`/tournaments/${encodeURIComponent(slug)}/register`)}`;

  const phoneHint =
    phone.trim() && !normalizePhone(phone)
      ? `電話號碼必須為 8 位數字（目前 ${phone.replace(/\D/g, "").length} 位）`
      : "";

  // Kept above the roster check: router.refresh() flips signedUp right after a signup,
  // and this component must stay mounted so the confirmation does not disappear.
  if (!done && signedUp) {
    return (
      <div className="mt-8">
        <TournamentCustomerActions
          slug={slug}
          canRegister={false}
          signedUp
          canCancel={canCancel}
          closedLabel={closedLabel}
        />
      </div>
    );
  }

  if (!done && closedLabel) {
    return (
      <div className="mt-8 rounded-xl border border-border bg-card p-8 text-center">
        <p className="text-lg font-medium text-foreground">{closedLabel}</p>
        <p className="mt-2 text-sm text-muted-foreground">此賽事已不再接受報名</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <DetailsLink slug={slug} />
          <Link
            href="/tournaments"
            className="inline-flex h-8 items-center justify-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted"
          >
            查看其他賽事
          </Link>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mt-8 text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-500/20">
          <svg
            className="h-8 w-8 text-green-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-foreground">報名成功！</h2>
        <p className="mt-3 text-muted-foreground">
          你已成功報名 <span className="font-medium text-foreground">{title}</span>
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatDate(startsAt)} · {location}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          請於比賽當日到店，並帶同登記的手機號碼。
        </p>
        {accountCreated && (
          <div className="mx-auto mt-6 max-w-md rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-left text-sm text-foreground">
            <p className="font-medium">已為你建立會員帳戶</p>
            {accountCreated.passwordEmailed ? (
              <p className="mt-1 text-muted-foreground">
                一次性密碼已發送至 <span className="font-medium text-foreground">{email.trim()}</span>
                。請盡快
                <Link href="/login?callbackUrl=%2Faccount%2Fpassword" className="mx-1 underline">
                  登入
                </Link>
                並更改密碼。
              </p>
            ) : (
              <p className="mt-1 text-muted-foreground">
                密碼電郵暫時未能發送，請聯絡店舖協助重設密碼。
              </p>
            )}
          </div>
        )}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <span className={quietClass}>已報名</span>
          {accountEmail && normalizeEmail(email) === normalizeEmail(accountEmail) ? (
            <CancelRegistrationButton slug={slug} onCancelled={() => setDone(false)} />
          ) : null}
          <DetailsLink slug={slug} />
          <Link
            href="/tournaments"
            className="inline-flex h-8 items-center justify-center rounded-lg bg-white px-3 text-sm font-medium text-black hover:bg-white/90"
          >
            返回賽事列表
          </Link>
        </div>
      </div>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setAccountExists(null);
    if (!normalizePhone(phone)) {
      setError("電話號碼必須為 8 位數字");
      return;
    }
    if (needsOtp && !/^\d{6}$/.test(otp)) {
      setError("請先發送並輸入 6 位數字電郵驗證碼");
      return;
    }
    setPending(true);
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(slug)}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerName, email, phone, ...(needsOtp ? { otp } : {}) }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        loginUrl?: string;
        accountCreated?: boolean;
        passwordEmailed?: boolean;
      };
      if (!res.ok) {
        if (data.code === "ACCOUNT_EXISTS") {
          setAccountExists({ error: data.error ?? "此電郵已有會員帳戶", loginUrl: data.loginUrl });
          return;
        }
        setError(data.error ?? "報名失敗，請重試");
        return;
      }
      setAccountCreated(data.accountCreated ? { passwordEmailed: Boolean(data.passwordEmailed) } : null);
      setDone(true);
      router.refresh();
    } catch {
      setError("網絡錯誤，請檢查連接後重試");
    } finally {
      setPending(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="mt-8 space-y-5">
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="mb-5 text-lg font-semibold text-foreground">參賽者資料</h2>
        <div className="space-y-4">
          <div>
            <Label htmlFor="player-name">
              姓名 <span className="text-red-400">*</span>
            </Label>
            <Input
              id="player-name"
              required
              value={playerName}
              onChange={(event) => setPlayerName(event.target.value)}
              placeholder="你的中文或英文姓名"
              className="mt-1"
              autoComplete="name"
            />
          </div>
          <div>
            <Label htmlFor="player-email">
              電郵 <span className="text-red-400">*</span>
            </Label>
            <Input
              id="player-email"
              type="email"
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setAccountExists(null);
              }}
              placeholder="your@email.com"
              className="mt-1"
              autoComplete="email"
            />
          </div>
          <div>
            <Label htmlFor="player-phone">
              電話 <span className="text-red-400">*</span>
            </Label>
            <Input
              id="player-phone"
              type="tel"
              required
              inputMode="numeric"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="9876 5432"
              className="mt-1"
              autoComplete="tel"
            />
            {phoneHint && <p className="mt-1 text-xs text-red-400">{phoneHint}</p>}
          </div>
          {needsOtp && (
            <EmailOtpField
              id="player-email-otp"
              email={email}
              purpose="tournament"
              slug={slug}
              code={otp}
              onCodeChange={setOtp}
              onAccountExists={setAccountExists}
            />
          )}
        </div>
      </div>
      {needsOtp && !accountExists && (
        <p className="text-xs text-muted-foreground">
          已有會員帳戶？請先
          <Link href={loginHref} className="mx-1 underline">
            登入
          </Link>
          再報名。首次報名的玩家完成電郵驗證後，系統會自動為你建立會員帳戶。
        </p>
      )}
      {accountExists && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
        >
          <p>{accountExists.error}</p>
          <Link
            href={accountExists.loginUrl ?? loginHref}
            className="mt-2 inline-flex h-8 items-center justify-center rounded-lg bg-white px-3 text-sm font-medium text-black hover:bg-white/90"
          >
            前往登入
          </Link>
        </div>
      )}
      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <DetailsLink slug={slug} />
        <Button
          type="submit"
          disabled={pending}
          className="bg-white text-black hover:bg-white/90"
        >
          {pending ? "處理中..." : "確認報名"}
        </Button>
      </div>
    </form>
  );
}

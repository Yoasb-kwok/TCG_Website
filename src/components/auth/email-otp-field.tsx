"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeEmail } from "@/lib/registration-input";
import { cn } from "@/lib/utils";

export type OtpAccountExists = { error: string; loginUrl?: string };

export function EmailOtpField({
  id,
  email,
  purpose,
  slug,
  code,
  onCodeChange,
  onAccountExists,
  fieldError,
  inputClassName,
  buttonClassName,
}: {
  id: string;
  email: string;
  purpose: "signup" | "tournament";
  slug?: string;
  code: string;
  onCodeChange: (code: string) => void;
  onAccountExists?: (info: OtpAccountExists) => void;
  fieldError?: string;
  inputClassName?: string;
  buttonClassName?: string;
}) {
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const normalized = normalizeEmail(email);
  const changedSinceSend = Boolean(sentTo && normalized && sentTo !== normalized);

  const send = async () => {
    setMessage(null);
    if (!normalized) {
      setMessage({ tone: "error", text: "請先輸入正確的電郵地址" });
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized, purpose, slug }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        code?: string;
        loginUrl?: string;
        cooldownSeconds?: number;
        retryAfterSeconds?: number;
      } | null;
      if (!res.ok) {
        if (data?.code === "ACCOUNT_EXISTS" && onAccountExists) {
          onAccountExists({ error: data.error ?? "此電郵已有會員帳戶", loginUrl: data.loginUrl });
          return;
        }
        if (data?.retryAfterSeconds) setCooldown(data.retryAfterSeconds);
        setMessage({ tone: "error", text: data?.error ?? "驗證碼發送失敗，請稍後再試" });
        return;
      }
      setSentTo(normalized);
      setCooldown(data?.cooldownSeconds ?? 60);
      setMessage({ tone: "ok", text: `驗證碼已發送至 ${normalized}，10 分鐘內有效` });
    } catch {
      setMessage({ tone: "error", text: "網絡錯誤，請檢查連接後重試" });
    } finally {
      setSending(false);
    }
  };

  const buttonLabel = sending
    ? "發送中..."
    : cooldown > 0
      ? `重新發送（${cooldown} 秒）`
      : sentTo
        ? "重新發送驗證碼"
        : "發送驗證碼";

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        電郵驗證碼 <span className="text-red-500">*</span>
      </Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={code}
          onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6 位數字"
          maxLength={6}
          className={cn("flex-1", inputClassName)}
          aria-invalid={Boolean(fieldError)}
          required
        />
        <Button
          type="button"
          variant="outline"
          onClick={send}
          disabled={sending || cooldown > 0}
          className={cn("shrink-0", buttonClassName)}
        >
          {sending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
          {buttonLabel}
        </Button>
      </div>
      {changedSinceSend ? (
        <p className="text-xs text-amber-600">電郵已更改，請重新發送驗證碼到新電郵</p>
      ) : message ? (
        <p className={cn("text-xs", message.tone === "ok" ? "text-green-600" : "text-red-500")}>
          {message.text}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">按「發送驗證碼」後，請到電郵收取 6 位數字驗證碼</p>
      )}
      {fieldError && <p className="text-xs text-red-500">{fieldError}</p>}
    </div>
  );
}

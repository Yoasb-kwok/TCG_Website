"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseChangePassword, type ChangePasswordField } from "@/lib/change-password";
import { FORM_FIELD_INPUT_CLASS } from "@/lib/search-bar-styles";

export function ChangePasswordForm({ email }: { email: string }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fields, setFields] = useState<Partial<Record<ChangePasswordField, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsed = parseChangePassword({ currentPassword, newPassword, confirmPassword });
    if (!parsed.ok) {
      setFields(parsed.fields);
      setError(parsed.error);
      return;
    }
    setFields({});
    setPending(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        fields?: Partial<Record<ChangePasswordField, string>>;
      } | null;
      if (!res.ok) {
        setFields(data?.fields ?? {});
        setError(data?.error ?? "更改密碼失敗，請重試");
        return;
      }
      setDone(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setError("網絡錯誤，請檢查連接後重試");
    } finally {
      setPending(false);
    }
  };

  const field = (
    id: ChangePasswordField,
    label: string,
    value: string,
    onChange: (value: string) => void,
    autoComplete: string,
  ) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={FORM_FIELD_INPUT_CLASS}
        autoComplete={autoComplete}
        aria-invalid={Boolean(fields[id])}
        required
      />
      {fields[id] && <p className="text-xs text-red-500">{fields[id]}</p>}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[480px] rounded-[24px] bg-white px-6 py-10 shadow-[0_18px_42px_rgba(0,0,0,0.08)] sm:px-10">
      <h1 className="text-[28px] font-medium text-[#0a0a09]">更改密碼</h1>
      {email && <p className="mt-2 text-sm text-[#625f58]">帳戶：{email}</p>}
      <p className="mt-2 text-[13px] leading-[1.6] text-[#625f58]">
        如你使用電郵收到的一次性密碼登入，請在此設定新密碼。
      </p>

      {done ? (
        <div className="mt-8 space-y-6">
          <p className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-700">
            密碼已更新，下次請使用新密碼登入。
          </p>
          <Link
            href="/"
            className="inline-flex h-12 w-fit items-center rounded-[10px] bg-trtcg-quiet px-5 text-[14px] font-medium text-trtcg-header transition hover:bg-trtcg-lime"
          >
            ← 返回首頁
          </Link>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="mt-8 flex flex-col gap-4">
          {field("currentPassword", "目前密碼", currentPassword, setCurrentPassword, "current-password")}
          {field("newPassword", "新密碼（至少 6 個字元）", newPassword, setNewPassword, "new-password")}
          {field("confirmPassword", "確認新密碼", confirmPassword, setConfirmPassword, "new-password")}
          {error && <p className="text-sm text-red-500">{error}</p>}
          <Button
            type="submit"
            className="h-12 w-full rounded-[10px] border border-trtcg-gold bg-trtcg-header text-white transition hover:bg-trtcg-header/80"
            disabled={pending}
          >
            {pending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                處理中...
              </>
            ) : (
              "更新密碼"
            )}
          </Button>
        </form>
      )}
    </div>
  );
}

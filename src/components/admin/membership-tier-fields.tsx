"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type TierKey = "goldHkd" | "blackHkd" | "diamondHkd";

const FIELDS: { key: TierKey; label: string }[] = [
  { key: "goldHkd", label: "金卡" },
  { key: "blackHkd", label: "黑卡" },
  { key: "diamondHkd", label: "鑽石卡" },
];

const EMPTY: Record<TierKey, string> = { goldHkd: "", blackHkd: "", diamondHkd: "" };

function toInput(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

export function MembershipTierFields() {
  const [values, setValues] = useState(EMPTY);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/admin/membership-tiers");
        if (res.status === 404) return;
        const data = (await res.json()) as Partial<Record<TierKey, number | null>> & { error?: string };
        if (!res.ok || cancelled) return;
        setValues({
          goldHkd: toInput(data.goldHkd),
          blackHkd: toInput(data.blackHkd),
          diamondHkd: toInput(data.diamondHkd),
        });
      } catch {
        // Leave the fields empty when the settings API is not on this branch.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    const body: Record<TierKey, number | null> = { goldHkd: null, blackHkd: null, diamondHkd: null };
    for (const field of FIELDS) {
      const raw = values[field.key].trim();
      if (!raw) continue;
      const amount = Number(raw);
      if (!Number.isFinite(amount) || amount < 0) {
        setError(`${field.label}要是未設定，或 0 以上的港幣金額。`);
        setSaving(false);
        return;
      }
      body[field.key] = amount;
    }
    try {
      const res = await fetch("/api/admin/membership-tiers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 404) {
        setError("門檻 API 尚未在這條分支。欄位保持空白，不會套用金卡、黑卡或鑽石卡。");
        return;
      }
      const data = (await res.json()) as { error?: string; tiersApply?: boolean };
      if (!res.ok) throw new Error(data.error ?? "未能儲存門檻");
      setMessage(data.tiersApply ? "三個門檻已儲存，會員卡可以套用。" : "已儲存。未設定齊三個門檻之前，不會套用任何會員卡。");
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能儲存門檻");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="max-w-xl space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-base font-medium">會員卡消費門檻</h2>
      <p className="text-sm text-muted-foreground">
        金卡、黑卡、鑽石卡按可計消費額升級。三個欄位出廠留空，沒有預設港幣金額。未設定齊全，而且不是金卡少於黑卡、黑卡少於鑽石卡之前，店面不會顯示或套用任何卡。
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {FIELDS.map((field) => (
          <label key={field.key} className="text-sm">
            {field.label}
            <Input
              inputMode="decimal"
              value={values[field.key]}
              placeholder="未設定"
              aria-label={`${field.label}消費門檻`}
              className="mt-1"
              onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
            />
          </label>
        ))}
      </div>
      <Button type="button" onClick={() => void save()} disabled={saving}>
        {saving ? "儲存中…" : "儲存門檻"}
      </Button>
      {error ? <p className="text-sm text-red-500">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
    </section>
  );
}

/**
 * 金卡、黑卡、鑽石卡 upgrade by eligible completed spend, not by points.
 * Thresholds are unset until staff save them. No HKD defaults live here.
 */

export const MEMBERSHIP_TIER_NAMES = ["金卡", "黑卡", "鑽石卡"] as const;

export type MembershipTierName = (typeof MEMBERSHIP_TIER_NAMES)[number];

export type TierThresholds = {
  goldHkd: number | null;
  blackHkd: number | null;
  diamondHkd: number | null;
};

export const UNSET_TIER_THRESHOLDS: TierThresholds = {
  goldHkd: null,
  blackHkd: null,
  diamondHkd: null,
};

const THRESHOLD_KEYS = ["goldHkd", "blackHkd", "diamondHkd"] as const;

export function thresholdsApply(thresholds: TierThresholds): boolean {
  const { goldHkd, blackHkd, diamondHkd } = thresholds;
  return (
    typeof goldHkd === "number" &&
    typeof blackHkd === "number" &&
    typeof diamondHkd === "number" &&
    goldHkd < blackHkd &&
    blackHkd < diamondHkd
  );
}

/**
 * No tier while any threshold is unset, or while the three amounts are not
 * strictly increasing. Points are not an input. Spend below 金卡 is also no tier.
 */
export function resolveMembershipTier(spendHkd: number, thresholds: TierThresholds): MembershipTierName | null {
  if (!thresholdsApply(thresholds)) return null;
  if (!Number.isFinite(spendHkd) || spendHkd < 0) return null;
  const gold = thresholds.goldHkd as number;
  const black = thresholds.blackHkd as number;
  const diamond = thresholds.diamondHkd as number;
  if (spendHkd >= diamond) return "鑽石卡";
  if (spendHkd >= black) return "黑卡";
  if (spendHkd >= gold) return "金卡";
  return null;
}

function parseAmount(
  value: unknown,
  label: string,
): { ok: true; amount: number | null } | { ok: false; error: string } {
  if (value === null) return { ok: true, amount: null };
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { ok: false, error: `${label}必須是大於 0 的數字，或 null` };
  }
  if (value <= 0) {
    return { ok: false, error: `${label}必須大於 0。未設定請用 null，不要用 0` };
  }
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 1e-6) {
    return { ok: false, error: `${label}最多兩位小數` };
  }
  return { ok: true, amount: cents / 100 };
}

/** Replace all three thresholds. Omitted keys are rejected, not filled in. */
export function parseTierThresholdUpdate(
  body: unknown,
): { ok: true; thresholds: TierThresholds } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "資料格式不正確" };
  }
  const record = body as Record<string, unknown>;
  const extra = Object.keys(record).filter((key) => !THRESHOLD_KEYS.includes(key as (typeof THRESHOLD_KEYS)[number]));
  if (extra.length > 0) {
    return { ok: false, error: "只能設定 goldHkd、blackHkd、diamondHkd" };
  }
  for (const key of THRESHOLD_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return { ok: false, error: "請同時提供 goldHkd、blackHkd、diamondHkd；未設定的門檻用 null" };
    }
  }
  const gold = parseAmount(record.goldHkd, "金卡門檻");
  if (!gold.ok) return gold;
  const black = parseAmount(record.blackHkd, "黑卡門檻");
  if (!black.ok) return black;
  const diamond = parseAmount(record.diamondHkd, "鑽石卡門檻");
  if (!diamond.ok) return diamond;
  const thresholds: TierThresholds = {
    goldHkd: gold.amount,
    blackHkd: black.amount,
    diamondHkd: diamond.amount,
  };
  const setCount = [thresholds.goldHkd, thresholds.blackHkd, thresholds.diamondHkd].filter((value) => value != null).length;
  if (setCount === 3 && !thresholdsApply(thresholds)) {
    return {
      ok: false,
      error: "三個門檻必須嚴格遞增：金卡 < 黑卡 < 鑽石卡。不會用預設金額補上。",
    };
  }
  return { ok: true, thresholds };
}

export function tierSettingsView(thresholds: TierThresholds, storage: { storageReady: boolean; persisted: boolean }) {
  const values = [thresholds.goldHkd, thresholds.blackHkd, thresholds.diamondHkd];
  const setCount = values.filter((value) => value != null).length;
  return {
    goldHkd: thresholds.goldHkd,
    blackHkd: thresholds.blackHkd,
    diamondHkd: thresholds.diamondHkd,
    tiersApply: thresholdsApply(thresholds),
    partial: setCount > 0 && setCount < 3,
    basis: "eligible_completed_spend" as const,
    currency: "HKD" as const,
    tiers: MEMBERSHIP_TIER_NAMES,
    storageReady: storage.storageReady,
    persisted: storage.persisted,
  };
}

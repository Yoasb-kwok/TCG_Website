/** Same cent rounding the Stripe line items already use: Math.round(hkd * 100). */
export function hkdToCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function centsToHkd(cents: number): number {
  return cents / 100;
}

export const HKT_OFFSET_MS = 8 * 60 * 60 * 1000;

export function hktYear(now: Date): number {
  return new Date(now.getTime() + HKT_OFFSET_MS).getUTCFullYear();
}

/** 31 Dec 23:59:59.999 in Asia/Hong_Kong, expressed as a UTC instant. */
export function yearEndCutoff(year: number): Date {
  return new Date(Date.UTC(year, 11, 31, 15, 59, 59, 999));
}

/** The 31 Dec on which the current unused balance expires. */
export function comingYearEndDate(now: Date): string {
  const year = hktYear(now);
  if (now.getTime() > yearEndCutoff(year).getTime()) return `${year + 1}-12-31`;
  return `${year}-12-31`;
}

/**
 * Latest calendar year whose 31 Dec cutoff has been reached.
 * Null only when `now` is before the previous year-end, which does not happen
 * for real clock values after 1970.
 */
export function latestExpiryYearDue(now: Date): number | null {
  const year = hktYear(now);
  if (now.getTime() >= yearEndCutoff(year).getTime()) return year;
  if (now.getTime() >= yearEndCutoff(year - 1).getTime()) return year - 1;
  return null;
}

export function formatHkt(date: Date): string {
  const shifted = new Date(date.getTime() + HKT_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm} HKT`;
}

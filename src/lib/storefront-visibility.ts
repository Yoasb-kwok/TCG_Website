export interface StorefrontVisibilityRow {
  value: string;
  active?: boolean;
}

/**
 * A storefront choice stays visible unless every matching taxonomy row is
 * explicitly inactive. Missing rows and active rows keep today's menu.
 */
export function isStorefrontOptionHidden(
  rows: StorefrontVisibilityRow[] | null | undefined,
  value: string,
): boolean {
  const key = value.trim();
  if (!key || !rows?.length) return false;
  const matches = rows.filter(
    (row) => row.value.localeCompare(key, "en", { sensitivity: "accent" }) === 0,
  );
  return matches.length > 0 && matches.every((row) => row.active === false);
}

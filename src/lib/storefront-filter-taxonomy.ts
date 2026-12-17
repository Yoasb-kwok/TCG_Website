import { CATALOG_GAMES, type CatalogGameSlug } from "@/lib/games";
import { languageLabel } from "@/lib/storefront-categories";
import { ALL_TAXONOMY_KINDS, type TaxonomyKind } from "@/lib/taxonomy-types";

export interface StorefrontTaxonomySeed {
  value: string;
  label: string;
  sortIndex: number;
}

/** Admin rows for the game column. Labels are the existing menu names. */
export function storefrontGameTaxonomyRows(): StorefrontTaxonomySeed[] {
  return (
    Object.entries(CATALOG_GAMES) as [CatalogGameSlug, (typeof CATALOG_GAMES)[CatalogGameSlug]][]
  ).map(([slug, game], sortIndex) => ({
    value: slug,
    label: "secondary" in game ? `${game.label} ${game.secondary}` : game.label,
    sortIndex,
  }));
}

const KNOWN_LANGUAGE_CODES = ["zh-HK", "zh-TW", "zh", "en", "ja"] as const;

/** Known shop languages, plus any other language already stored on a product. */
export function storefrontLanguageTaxonomyRows(extra: string[] = []): StorefrontTaxonomySeed[] {
  const values: string[] = [...KNOWN_LANGUAGE_CODES];
  const seen = new Set(values.map((value) => value.toLocaleLowerCase("en-US")));
  for (const raw of extra) {
    const value = raw.trim();
    if (!value) continue;
    const key = value.toLocaleLowerCase("en-US");
    if (seen.has(key)) continue;
    seen.add(key);
    values.push(value);
  }
  return values.map((value, sortIndex) => ({
    value,
    label: languageLabel(value),
    sortIndex,
  }));
}

/** Ids minted by taxonomy fallback, before a database row exists. */
export function parseFallbackTaxonomyId(id: string): {
  kind: TaxonomyKind;
  parentValue: string | null;
  value: string;
} | null {
  if (!id.startsWith("fallback:")) return null;
  const rest = id.slice("fallback:".length);
  const kindEnd = rest.indexOf(":");
  if (kindEnd <= 0) return null;
  const parentEnd = rest.indexOf(":", kindEnd + 1);
  if (parentEnd < 0) return null;
  const kind = rest.slice(0, kindEnd);
  if (!ALL_TAXONOMY_KINDS.includes(kind as TaxonomyKind)) return null;
  const value = rest.slice(parentEnd + 1).trim();
  if (!value) return null;
  const parent = rest.slice(kindEnd + 1, parentEnd).trim();
  return {
    kind: kind as TaxonomyKind,
    parentValue: parent || null,
    value,
  };
}

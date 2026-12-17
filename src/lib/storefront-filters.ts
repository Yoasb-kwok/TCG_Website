import { getRarityTierLabel, getSetSeriesLabel, RARITY_TIERS } from "@/lib/card-taxonomy";
import { isHiddenStorefrontProductType, languageLabel } from "@/lib/storefront-categories";
import { isStorefrontOptionHidden } from "@/lib/storefront-visibility";

export interface TaxonomyLabelSource {
  value: string;
  label: string;
  sortIndex?: number;
  active?: boolean;
}

/** Facets already returned by GET /api/products. Empty lists stay hidden. */
export interface CatalogFilterFacets {
  types?: string[] | null;
  setCodes?: string[] | null;
  rarityTiers?: string[] | null;
  rarities?: string[] | null;
  pokemonTypes?: string[] | null;
  languages?: string[] | null;
}

export interface LabeledFilterOption {
  value: string;
  label: string;
}

export interface StorefrontFilterOptions {
  types: LabeledFilterOption[];
  /** Set codes stocked on singles. Non-singles in the live catalog are OTHER. */
  setCodes: LabeledFilterOption[];
  rarityTiers: LabeledFilterOption[];
  pokemonTypes: LabeledFilterOption[];
  languages: LabeledFilterOption[];
}

const TYPE_ORDER = [
  "SINGLE",
  "SEALED_BOX",
  "BOOSTER_PACK",
  "GIFT_BOX",
  "ACCESSORY",
  "FOOD_BEVERAGE",
  "TIN",
  "BOTTLE",
] as const;

/** Shop labels already used by taxonomy. Shown only when that type has products. */
const TYPE_LABELS: Record<string, string> = {
  SINGLE: "單卡",
  SEALED_BOX: "封盒",
  BOOSTER_PACK: "補充包",
  GIFT_BOX: "禮盒",
  ACCESSORY: "配件",
  FOOD_BEVERAGE: "飲品／零食",
  TIN: "罐裝",
  BOTTLE: "支裝",
};

const LANGUAGE_ORDER = ["zh-HK", "zh-TW", "zh", "en", "ja"] as const;

function clean(values?: string[] | null): string[] {
  return [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))];
}

function taxonomyRow(
  options: TaxonomyLabelSource[] | null | undefined,
  value: string,
): TaxonomyLabelSource | undefined {
  return options?.find(
    (option) => option.active !== false && option.value.localeCompare(value, "en", { sensitivity: "accent" }) === 0,
  );
}

function taxonomyLabel(
  options: TaxonomyLabelSource[] | null | undefined,
  value: string,
): string | null {
  const label = taxonomyRow(options, value)?.label?.trim();
  return label || null;
}

function taxonomyRank(
  options: TaxonomyLabelSource[] | null | undefined,
  value: string,
): number | null {
  const rank = taxonomyRow(options, value)?.sortIndex;
  return typeof rank === "number" ? rank : null;
}

function byRank(rank: (value: string) => number) {
  return (a: string, b: string) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
  };
}

function typeRank(value: string, taxonomy?: TaxonomyLabelSource[] | null): number {
  const fromTaxonomy = taxonomyRank(taxonomy, value);
  if (fromTaxonomy != null) return fromTaxonomy;
  const fallback = TYPE_ORDER.indexOf(value as (typeof TYPE_ORDER)[number]);
  return fallback === -1 ? 500 : 100 + fallback;
}

function setRank(value: string, taxonomy?: TaxonomyLabelSource[] | null): number {
  if (value.toUpperCase() === "OTHER") return 10_000;
  const fromTaxonomy = taxonomyRank(taxonomy, value);
  if (fromTaxonomy != null) return fromTaxonomy;
  return 1_000;
}

function rarityRank(value: string, taxonomy?: TaxonomyLabelSource[] | null): number {
  if (value.toUpperCase() === "OTHER") return 10_000;
  const fromTaxonomy = taxonomyRank(taxonomy, value);
  if (fromTaxonomy != null) return fromTaxonomy;
  const known = RARITY_TIERS.find((tier) => tier.value === value);
  return known ? 100 + known.sortIndex : 1_000;
}

function languageRank(value: string): number {
  const index = LANGUAGE_ORDER.indexOf(value as (typeof LANGUAGE_ORDER)[number]);
  return index === -1 ? 100 : index;
}

function attributeRank(value: string, taxonomy?: TaxonomyLabelSource[] | null): number {
  const fromTaxonomy = taxonomyRank(taxonomy, value);
  return fromTaxonomy ?? 1_000;
}

function keepVisible(values: string[], rows?: TaxonomyLabelSource[] | null): string[] {
  return values.filter((value) => !isStorefrontOptionHidden(rows, value));
}

/**
 * Left-column options. Catalog facets decide what exists. Taxonomy renames and
 * orders a stocked value, and a row with active false hides that choice.
 * A value with no taxonomy row stays visible. Empty groups are empty arrays.
 */
export function buildStorefrontFilterOptions(
  facets: CatalogFilterFacets,
  taxonomy?: {
    productTypes?: TaxonomyLabelSource[] | null;
    setCodes?: TaxonomyLabelSource[] | null;
    rarities?: TaxonomyLabelSource[] | null;
    pokemonAttributes?: TaxonomyLabelSource[] | null;
    languages?: TaxonomyLabelSource[] | null;
  },
): StorefrontFilterOptions {
  const raritySource = clean(facets.rarityTiers).length
    ? clean(facets.rarityTiers)
    : clean(facets.rarities);
  const languages = keepVisible(clean(facets.languages), taxonomy?.languages);

  return {
    types: keepVisible(clean(facets.types), taxonomy?.productTypes)
      .sort(byRank((value) => typeRank(value, taxonomy?.productTypes)))
      .map((value) => ({
        value,
        label: taxonomyLabel(taxonomy?.productTypes, value) ?? TYPE_LABELS[value] ?? value,
      }))
      .filter((option) => !isHiddenStorefrontProductType(option.value, option.label)),
    setCodes: keepVisible(clean(facets.setCodes), taxonomy?.setCodes)
      .sort(byRank((value) => setRank(value, taxonomy?.setCodes)))
      .map((value) => ({
        value,
        label: taxonomyLabel(taxonomy?.setCodes, value) ?? getSetSeriesLabel(value),
      })),
    rarityTiers: keepVisible(raritySource, taxonomy?.rarities)
      .sort(byRank((value) => rarityRank(value, taxonomy?.rarities)))
      .map((value) => ({
        value,
        label: taxonomyLabel(taxonomy?.rarities, value) ?? getRarityTierLabel(value),
      })),
    pokemonTypes: keepVisible(clean(facets.pokemonTypes), taxonomy?.pokemonAttributes)
      .sort(byRank((value) => attributeRank(value, taxonomy?.pokemonAttributes)))
      .map((value) => ({
        value,
        label: taxonomyLabel(taxonomy?.pokemonAttributes, value) ?? value,
      })),
    languages:
      languages.length > 1
        ? languages.sort(byRank(languageRank)).map((value) => ({
            value,
            label: taxonomyLabel(taxonomy?.languages, value) ?? languageLabel(value),
          }))
        : [],
  };
}

/**
 * Sections open the first time the filter panel mounts. Price is always in the
 * panel; the others render only when that group has choices.
 */
export function defaultOpenFilterSections(
  options: Pick<StorefrontFilterOptions, "types" | "rarityTiers" | "pokemonTypes" | "languages">,
): string[] {
  return [
    ...(options.types.length > 0 ? ["format"] : []),
    ...(options.rarityTiers.length > 0 ? ["rarityTier"] : []),
    "price",
    ...(options.pokemonTypes.length > 0 ? ["ptype"] : []),
    ...(options.languages.length > 0 ? ["language"] : []),
  ];
}

/** Checking a series under 單卡 also selects 單卡, so OTHER does not pull in sealed stock. */
export function selectStorefrontSetCode(
  state: { types: string[]; setCodes: string[] },
  code: string,
): { types: string[]; setCodes: string[] } {
  const turningOff = state.setCodes.includes(code);
  const setCodes = turningOff
    ? state.setCodes.filter((item) => item !== code)
    : [...state.setCodes, code];
  if (turningOff || state.types.includes("SINGLE")) {
    return { types: state.types, setCodes };
  }
  return { types: [...state.types, "SINGLE"], setCodes };
}

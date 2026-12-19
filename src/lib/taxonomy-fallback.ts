import { PRODUCT_TYPES } from "@/lib/constants";
import {
  storefrontGameTaxonomyRows,
  storefrontInStockTaxonomyRows,
  storefrontLanguageTaxonomyRows,
  storefrontSortTaxonomyRows,
} from "@/lib/storefront-filter-taxonomy";
import { DEFAULT_TAXONOMY_ROWS } from "@/lib/taxonomy-defaults";
import { LIVE_RARITIES, LIVE_SET_CODES } from "@/lib/taxonomy-product-seed";
import type { TaxonomyKind, TaxonomyOptionDto } from "@/lib/taxonomy-types";

export interface TaxonomyLabelValue {
  value: string;
  label: string;
}

export interface TaxonomySupplements {
  setCodes: TaxonomyLabelValue[];
  rarities: TaxonomyLabelValue[];
  categories: TaxonomyLabelValue[];
  attributes: string[];
  productTypes: TaxonomyLabelValue[];
  cardNumbers: { parent: string; value: string }[];
  languages: string[];
}

export const EMPTY_TAXONOMY_SUPPLEMENTS: TaxonomySupplements = {
  setCodes: [],
  rarities: [],
  categories: [],
  attributes: [],
  productTypes: [],
  cardNumbers: [],
  languages: [],
};

type Grouped = Record<TaxonomyKind, TaxonomyOptionDto[]>;

function emptyGroups(): Grouped {
  return {
    SET_CODE: [],
    RARITY: [],
    CARD_NUMBER: [],
    CARD_CATEGORY: [],
    POKEMON_ATTRIBUTE: [],
    PRODUCT_TYPE: [],
    GAME: [],
    LANGUAGE: [],
    SORT: [],
    IN_STOCK: [],
  };
}

function option(
  kind: TaxonomyKind,
  value: string,
  label: string,
  sortIndex: number,
  parentValue: string | null = null,
): TaxonomyOptionDto {
  return {
    id: `fallback:${kind}:${parentValue ?? ""}:${value}`,
    kind,
    value,
    label,
    sortIndex,
    parentValue,
    cardSuffix: null,
    active: true,
  };
}

function addMissing(
  list: TaxonomyOptionDto[],
  kind: TaxonomyKind,
  items: { value: string; label: string; parent?: string | null; sortIndex?: number }[],
): TaxonomyOptionDto[] {
  const seen = new Set(list.map((row) => `${row.parentValue ?? ""}:${row.value}`));
  const next = [...list];
  items.forEach((item, index) => {
    const value = item.value.trim();
    if (!value) return;
    const parent = item.parent ?? null;
    const key = `${parent ?? ""}:${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    next.push(option(kind, value, item.label.trim() || value, item.sortIndex ?? 1000 + index, parent));
  });
  return next;
}

function defaultsFor(kind: TaxonomyKind) {
  return DEFAULT_TAXONOMY_ROWS.filter((row) => row.kind === kind).map((row) => ({
    value: row.value,
    label: row.label,
    parent: row.parentValue ?? null,
    sortIndex: row.sortIndex,
  }));
}

/**
 * Series and rarity options are the live product seed plus values already on
 * products. Card type stays empty until Boss provides a list. Nothing here writes.
 */
export function supplementTaxonomyGroups(
  grouped: Grouped,
  supplements: TaxonomySupplements = EMPTY_TAXONOMY_SUPPLEMENTS,
): Grouped {
  const next = emptyGroups();
  (Object.keys(next) as TaxonomyKind[]).forEach((kind) => {
    next[kind] = [...(grouped[kind] ?? [])];
  });

  next.SET_CODE = addMissing(next.SET_CODE, "SET_CODE", [
    ...LIVE_SET_CODES.map((value, sortIndex) => ({ value, label: value, sortIndex })),
    ...supplements.setCodes,
  ]);
  next.RARITY = addMissing(next.RARITY, "RARITY", [
    ...LIVE_RARITIES.map((value, sortIndex) => ({ value, label: value, sortIndex })),
    ...supplements.rarities,
  ]);

  next.CARD_CATEGORY = (grouped.CARD_CATEGORY ?? []).filter((row) => row.active !== false);
  next.CARD_CATEGORY = next.CARD_CATEGORY.filter(
    (row) => !DEFAULT_TAXONOMY_ROWS.some((item) => item.kind === "CARD_CATEGORY" && item.value === row.value),
  );

  // Built-in attributes stay listed after the first stored row; otherwise saving
  // one attribute would make every unsaved built-in vanish from the admin list.
  next.POKEMON_ATTRIBUTE = addMissing(next.POKEMON_ATTRIBUTE, "POKEMON_ATTRIBUTE", [
    ...defaultsFor("POKEMON_ATTRIBUTE"),
    ...supplements.attributes.map((value) => ({ value, label: value })),
  ]);

  const typeSource = next.PRODUCT_TYPE.length === 0 ? [] : next.PRODUCT_TYPE;
  next.PRODUCT_TYPE = addMissing(typeSource, "PRODUCT_TYPE", [
    ...PRODUCT_TYPES.map((type, index) => ({
      value: type.value,
      label: type.label,
      sortIndex: index,
    })),
    ...supplements.productTypes,
  ]);

  next.CARD_NUMBER = addMissing(
    next.CARD_NUMBER,
    "CARD_NUMBER",
    supplements.cardNumbers.map((card) => ({
      value: card.value,
      label: card.value,
      parent: card.parent,
    })),
  );

  next.GAME = addMissing(next.GAME, "GAME", storefrontGameTaxonomyRows());
  next.LANGUAGE = addMissing(
    next.LANGUAGE,
    "LANGUAGE",
    storefrontLanguageTaxonomyRows(supplements.languages),
  );
  next.SORT = addMissing(next.SORT, "SORT", storefrontSortTaxonomyRows());
  next.IN_STOCK = addMissing(next.IN_STOCK, "IN_STOCK", storefrontInStockTaxonomyRows());

  return next;
}

export function fallbackTaxonomyGroups(): Grouped {
  return supplementTaxonomyGroups(emptyGroups());
}

import { PRODUCT_TYPES } from "@/lib/constants";
import { DEFAULT_TAXONOMY_ROWS } from "@/lib/taxonomy-defaults";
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
}

export const EMPTY_TAXONOMY_SUPPLEMENTS: TaxonomySupplements = {
  setCodes: [],
  rarities: [],
  categories: [],
  attributes: [],
  productTypes: [],
  cardNumbers: [],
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
 * Dropdowns stay usable when TaxonomyOption rows for a kind were never seeded.
 * Code defaults fill an empty kind. Values already on products or the card catalog
 * are added either way. Nothing here writes to the database.
 */
export function supplementTaxonomyGroups(
  grouped: Grouped,
  supplements: TaxonomySupplements = EMPTY_TAXONOMY_SUPPLEMENTS,
): Grouped {
  const next = emptyGroups();
  (Object.keys(next) as TaxonomyKind[]).forEach((kind) => {
    next[kind] = [...(grouped[kind] ?? [])];
  });

  if (next.SET_CODE.length === 0) {
    next.SET_CODE = addMissing(next.SET_CODE, "SET_CODE", defaultsFor("SET_CODE"));
  }
  next.SET_CODE = addMissing(next.SET_CODE, "SET_CODE", supplements.setCodes);

  if (next.RARITY.length === 0) {
    next.RARITY = addMissing(next.RARITY, "RARITY", defaultsFor("RARITY"));
  }
  next.RARITY = addMissing(next.RARITY, "RARITY", supplements.rarities);

  if (next.CARD_CATEGORY.length === 0) {
    next.CARD_CATEGORY = addMissing(next.CARD_CATEGORY, "CARD_CATEGORY", defaultsFor("CARD_CATEGORY"));
  }
  next.CARD_CATEGORY = addMissing(next.CARD_CATEGORY, "CARD_CATEGORY", supplements.categories);

  if (next.POKEMON_ATTRIBUTE.length === 0) {
    next.POKEMON_ATTRIBUTE = addMissing(
      next.POKEMON_ATTRIBUTE,
      "POKEMON_ATTRIBUTE",
      defaultsFor("POKEMON_ATTRIBUTE"),
    );
  }
  next.POKEMON_ATTRIBUTE = addMissing(
    next.POKEMON_ATTRIBUTE,
    "POKEMON_ATTRIBUTE",
    supplements.attributes.map((value) => ({ value, label: value })),
  );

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

  return next;
}

export function fallbackTaxonomyGroups(): Grouped {
  return supplementTaxonomyGroups(emptyGroups());
}

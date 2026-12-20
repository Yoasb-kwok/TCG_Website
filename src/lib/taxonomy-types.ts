export type TaxonomyKind =
  | "SET_CODE"
  | "RARITY"
  | "CARD_NUMBER"
  | "CARD_CATEGORY"
  | "POKEMON_ATTRIBUTE"
  | "PRODUCT_TYPE"
  | "GAME"
  | "LANGUAGE"
  | "SORT"
  | "IN_STOCK";

export interface TaxonomyOptionDto {
  id: string;
  kind: TaxonomyKind;
  value: string;
  label: string;
  sortIndex: number;
  parentValue: string | null;
  /** 系列固定後綴（僅 SET_CODE，如 063） */
  cardSuffix?: string | null;
  active: boolean;
}

export const TAXONOMY_KIND_META: Record<
  TaxonomyKind,
  { label: string; valueHint: string; labelHint: string }
> = {
  SET_CODE: {
    label: "系列編號",
    valueHint: "M3",
    labelHint: "M3",
  },
  RARITY: {
    label: "稀有度",
    valueHint: "RR",
    labelHint: "RR",
  },
  CARD_NUMBER: {
    label: "卡號",
    valueHint: "001/063",
    labelHint: "批次產生",
  },
  CARD_CATEGORY: {
    label: "類型",
    valueHint: "POKEMON",
    labelHint: "寶可夢",
  },
  POKEMON_ATTRIBUTE: {
    label: "屬性",
    valueHint: "火",
    labelHint: "火",
  },
  PRODUCT_TYPE: {
    label: "商品類型",
    valueHint: "BOOSTER_PACK",
    labelHint: "補充包",
  },
  GAME: {
    label: "遊戲",
    valueHint: "pokemon",
    labelHint: "Pokémon TCG",
  },
  LANGUAGE: {
    label: "語言",
    valueHint: "zh-HK",
    labelHint: "繁體中文版",
  },
  SORT: {
    label: "排序",
    valueHint: "newest",
    labelHint: "最新上架",
  },
  IN_STOCK: {
    label: "有現貨",
    valueHint: "inStock",
    labelHint: "有現貨",
  },
};

export const ALL_TAXONOMY_KINDS: TaxonomyKind[] = [
  "SET_CODE",
  "RARITY",
  "CARD_NUMBER",
  "CARD_CATEGORY",
  "POKEMON_ATTRIBUTE",
  "PRODUCT_TYPE",
  "GAME",
  "LANGUAGE",
  "SORT",
  "IN_STOCK",
];

/**
 * Tabs shown in 標籤管理. 類型, 語言, 排序, 有現貨 and 遊戲 rows stay in the database,
 * but the storefront always shows sorting and 有現貨, languages go under 遊戲, and
 * game themes are managed on 遊戲主題 (/admin/games).
 */
export const ADMIN_TAXONOMY_TABS: TaxonomyKind[] = [
  "SET_CODE",
  "RARITY",
  "CARD_NUMBER",
  "POKEMON_ATTRIBUTE",
  "PRODUCT_TYPE",
];

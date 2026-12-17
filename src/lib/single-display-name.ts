import { cardCategoryDisplayLabel } from "@/lib/card-category";

/**
 * 單卡畫面上的卡名次序：系列、名字、稀有度、類型。
 * 只重組顯示文字，不改 Product.name、SKU、slug 或目錄列。
 * 卡號留在原本的獨立欄位，不放進這個名字。
 */

const SERIES_TOKEN = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const CARD_NUMBER_TOKEN = /^\d{1,4}(?:\/\d{1,4})?$/;
/**
 * 印在卡名最後、而且本身就是稀有度代碼的片段。
 * ex、VMAX 這類卡名用字不在這裡，中文卡名也不會對上。
 */
const PRINTED_RARITY = new Set([
  "c",
  "u",
  "r",
  "rr",
  "rrr",
  "sr",
  "sar",
  "ar",
  "ur",
  "hr",
  "chr",
  "csr",
  "mur",
  "ace",
  "ssr",
  "s",
  "a",
  "k",
  "h",
  "p",
  "tr",
  "pr",
  "r_shiny",
]);

export interface SingleNameSource {
  type: string;
  name: string;
  setCode?: string | null;
  cardSet?: string | null;
  cardNumber?: string | null;
  rarity?: string | null;
  rarityTier?: string | null;
}

function same(stored: string | null | undefined, token: string): boolean {
  return (stored ?? "").trim().toLowerCase() === token.trim().toLowerCase();
}

/** rarityTier 優先，否則用 rarity。兩欄都空就沒有可顯示的稀有度。 */
export function storedRarityPiece(source: SingleNameSource): string {
  const tier = source.rarityTier?.trim() ?? "";
  if (tier) return tier;
  return source.rarity?.trim() ?? "";
}

function printedRarityToken(token: string): boolean {
  return PRINTED_RARITY.has(token.trim().toLowerCase());
}

/**
 * 儲存名是「系列 卡號 名字」或「系列 卡號 名字 稀有度」才拆開。
 * 名字可以含空格。最後一段只有在它是稀有度代碼時才當稀有度，中文卡名不會被拆走。
 */
export function parseStoredSingleName(
  source: SingleNameSource,
): { series: string; cardName: string; rarity: string } | null {
  if (source.type !== "SINGLE") return null;
  const name = source.name.trim().replace(/\s+/g, " ");
  const parts = name.split(" ");
  if (parts.length < 3) return null;

  const series = parts[0] ?? "";
  const number = parts[1] ?? "";
  const rest = parts.slice(2);
  if (!series || !number || rest.length === 0) return null;
  if (!SERIES_TOKEN.test(series)) return null;
  const numberMatchesStored = Boolean(source.cardNumber?.trim()) && same(source.cardNumber, number);
  if (!CARD_NUMBER_TOKEN.test(number) && !numberMatchesStored) return null;
  if (source.setCode?.trim() && !same(source.setCode, series) && !same(source.cardSet, series)) {
    return null;
  }
  if (source.cardNumber?.trim() && !same(source.cardNumber, number)) return null;

  const last = rest[rest.length - 1] ?? "";
  const stored = storedRarityPiece(source);
  const lastMatchesStored = Boolean(stored) && same(stored, last);
  const lastIsPrintedRarity = printedRarityToken(last);

  if (lastIsPrintedRarity && stored && !lastMatchesStored) return null;

  const trailingRarity = lastMatchesStored || (lastIsPrintedRarity && !stored);
  const rarity = trailingRarity ? stored || last : stored;
  const nameParts = trailingRarity ? rest.slice(0, -1) : rest;
  const cardName = nameParts.join(" ").trim();
  if (!cardName) return null;

  return { series, cardName, rarity };
}

export function singleCardDisplayName(source: SingleNameSource, typeLabel?: string | null): string {
  const parsed = parseStoredSingleName(source);
  if (!parsed) return source.name;
  const type = typeLabel?.trim() ?? "";
  return [parsed.series, parsed.cardName, parsed.rarity, type].filter(Boolean).join(" ");
}

/**
 * 類型只用已填的欄位。cardCategory 優先；沒有才用 pokemonType。
 * 兩欄都空就省略。不從卡名猜類型。
 */
export function storedSingleTypeLabel(
  product: { cardCategory?: string | null; pokemonType?: string | null },
  labelFor?: (kind: "CARD_CATEGORY" | "POKEMON_ATTRIBUTE", value: string) => string,
): string | null {
  const category = product.cardCategory?.trim() ?? "";
  if (category) {
    return cardCategoryDisplayLabel(category, labelFor?.("CARD_CATEGORY", category));
  }
  const attribute = product.pokemonType?.trim() ?? "";
  if (!attribute) return null;
  const taxonomy = labelFor?.("POKEMON_ATTRIBUTE", attribute)?.trim() ?? "";
  if (taxonomy && taxonomy !== "—" && taxonomy !== attribute) return taxonomy;
  return attribute;
}

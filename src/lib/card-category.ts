import { getCardCategoryLabel } from "@/lib/card-taxonomy";

/** Boss 2026-12-02: staff pick these two. More can be added later in taxonomy admin. */
export const STAFF_CARD_CATEGORIES = [
  { value: "道具", label: "道具" },
  { value: "場地", label: "場地" },
] as const;

/** Old default list. Do not offer these as new choices. */
const RETIRED_CARD_CATEGORIES = new Set(["POKEMON", "TRAINER", "ITEM", "ENERGY", "STADIUM"]);

export function normalizeCardCategory(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export function cardCategoryChoices(
  taxonomy: { value: string; label: string }[] = [],
  current?: string | null,
): { value: string; label: string }[] {
  const choices: { value: string; label: string }[] = [
    { value: "", label: "未設定" },
    ...STAFF_CARD_CATEGORIES.map((option) => ({ value: option.value, label: option.label })),
  ];
  for (const option of taxonomy) {
    const value = option.value.trim();
    if (!value || RETIRED_CARD_CATEGORIES.has(value)) continue;
    if (choices.some((choice) => choice.value === value)) continue;
    choices.push({ value, label: option.label.trim() || value });
  }
  const currentValue = current?.trim() ?? "";
  if (currentValue && !choices.some((choice) => choice.value === currentValue)) {
    choices.push({ value: currentValue, label: currentValue });
  }
  return choices;
}

/** Null and blank stay hidden. A set value shows its taxonomy label, or the stored text. */
export function cardCategoryDisplayLabel(
  value: string | null | undefined,
  taxonomyLabel?: string | null,
): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  const fromTaxonomy = taxonomyLabel?.trim() ?? "";
  if (fromTaxonomy && fromTaxonomy !== "—" && fromTaxonomy !== trimmed) return fromTaxonomy;
  const known = getCardCategoryLabel(trimmed);
  return known === "—" ? null : known;
}

/** Unset category keeps 「單卡 · {set}」. A set category is inserted and never invented from null. */
export function catalogTypeLine(
  typeLabel: string,
  cardSet: string | null | undefined,
  categoryLabel: string | null | undefined,
): string {
  const setName = cardSet?.trim() ?? "";
  const category = categoryLabel?.trim() ?? "";
  if (!category) return setName ? `${typeLabel} · ${setName}` : typeLabel;
  return [typeLabel, category, setName].filter(Boolean).join(" · ");
}

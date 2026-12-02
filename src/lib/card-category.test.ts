import assert from "node:assert/strict";
import test from "node:test";
import {
  cardCategoryChoices,
  cardCategoryDisplayLabel,
  catalogTypeLine,
  normalizeCardCategory,
} from "./card-category";

test("staff card kinds are only 道具 and 場地, plus unset", () => {
  assert.deepEqual(
    cardCategoryChoices().map((option) => option.label),
    ["未設定", "道具", "場地"],
  );
  assert.deepEqual(cardCategoryChoices().map((option) => option.value), ["", "道具", "場地"]);
});

test("retired defaults stay out, staff-added taxonomy rows stay in, and a stored value is kept", () => {
  const choices = cardCategoryChoices(
    [
      { value: "POKEMON", label: "寶可夢" },
      { value: "TRAINER", label: "訓練家" },
      { value: "ITEM", label: "物品" },
      { value: "ENERGY", label: "能量" },
      { value: "STADIUM", label: "場地" },
      { value: "TOOL", label: "特殊道具" },
    ],
    "POKEMON",
  );
  assert.deepEqual(
    choices.map((option) => option.value),
    ["", "道具", "場地", "TOOL", "POKEMON"],
  );
  assert.equal(choices.find((option) => option.value === "TOOL")?.label, "特殊道具");
});

test("null card category does not become 道具", () => {
  assert.equal(normalizeCardCategory(undefined), null);
  assert.equal(normalizeCardCategory(""), null);
  assert.equal(normalizeCardCategory("  道具  "), "道具");
  assert.equal(cardCategoryDisplayLabel(null), null);
  assert.equal(cardCategoryDisplayLabel(""), null);
  assert.equal(cardCategoryDisplayLabel("道具"), "道具");
  assert.equal(cardCategoryDisplayLabel("場地"), "場地");
  assert.equal(catalogTypeLine("單卡", "M2F", null), "單卡 · M2F");
  assert.equal(catalogTypeLine("單卡", "M2F", "道具"), "單卡 · 道具 · M2F");
  assert.equal(catalogTypeLine("單卡", "M2a", "場地"), "單卡 · 場地 · M2a");
});

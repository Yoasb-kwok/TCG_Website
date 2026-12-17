import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildStorefrontFilterOptions,
  defaultOpenFilterSections,
  selectStorefrontSetCode,
} from "./storefront-filters";

const LIVE_TYPES = [
  "GIFT_BOX",
  "ACCESSORY",
  "FOOD_BEVERAGE",
  "SEALED_BOX",
  "SINGLE",
  "BOOSTER_PACK",
];

describe("storefront filter options", () => {
  it("builds the stocked format tree from catalog facets when taxonomy is empty", () => {
    const options = buildStorefrontFilterOptions({
      types: LIVE_TYPES,
      setCodes: ["OTHER", "SV8aF", "M6aF", "M2aF"],
      rarityTiers: ["UR", "SAR", "OTHER", "R_SHINY"],
      pokemonTypes: ["Fire", "Darkness"],
      languages: ["en", "zh-HK"],
    });

    assert.deepEqual(
      options.types.map((option) => [option.value, option.label]),
      [
        ["SINGLE", "單卡"],
        ["SEALED_BOX", "封盒"],
        ["BOOSTER_PACK", "補充包"],
        ["GIFT_BOX", "禮盒"],
        ["ACCESSORY", "配件"],
      ],
    );
    assert.equal(
      options.types.some((option) => option.value === "FOOD_BEVERAGE" || option.label.includes("零食")),
      false,
    );
    assert.equal(
      options.types.some((option) => option.value === "TIN" || option.value === "BOTTLE"),
      false,
    );
    assert.deepEqual(
      options.setCodes.map((option) => [option.value, option.label]),
      [
        ["M2aF", "M2aF"],
        ["M6aF", "M6aF"],
        ["SV8aF", "SV8aF"],
        ["OTHER", "其他系列"],
      ],
    );
    assert.equal(options.rarityTiers.find((option) => option.value === "R_SHINY")?.label, "R閃");
    assert.deepEqual(
      options.rarityTiers.map((option) => option.value),
      ["SAR", "OTHER", "R_SHINY", "UR"],
    );
    assert.deepEqual(
      options.pokemonTypes.map((option) => option.label),
      ["Darkness", "Fire"],
    );
    assert.deepEqual(
      options.languages.map((option) => option.label),
      ["繁體中文版", "英文版"],
    );
  });

  it("orders stocked rarities by the named sequence even when taxonomy indexes disagree", () => {
    const options = buildStorefrontFilterOptions(
      {
        rarityTiers: ["C", "UR", "MUR", "FUR", "AR", "ACE", "R閃", "U", "MA", "RR", "R", "SR", "SAR", "OTHER", "R_SHINY"],
      },
      {
        rarities: [
          { value: "AR", label: "AR", sortIndex: 0 },
          { value: "UR", label: "UR", sortIndex: 1 },
          { value: "MUR", label: "MUR", sortIndex: 50 },
        ],
      },
    );
    assert.deepEqual(
      options.rarityTiers.map((option) => option.value),
      ["MUR", "FUR", "SAR", "SR", "AR", "RR", "R", "C", "ACE", "MA", "OTHER", "R_SHINY", "R閃", "U", "UR"],
    );
  });

  it("prefers taxonomy labels and hides groups with nothing to choose", () => {
    const options = buildStorefrontFilterOptions(
      {
        types: ["SINGLE", "TIN"],
        setCodes: ["M6aF", "OTHER"],
        rarityTiers: [],
        rarities: ["Secret Rare"],
        pokemonTypes: ["Fire"],
        languages: ["zh-HK"],
      },
      {
        productTypes: [{ value: "SINGLE", label: "單卡", sortIndex: 2 }],
        setCodes: [{ value: "m6af", label: "M6aF 已有名稱", sortIndex: 4 }],
        pokemonAttributes: [{ value: "Fire", label: "火", sortIndex: 0 }],
      },
    );

    assert.deepEqual(
      options.types.map((option) => option.label),
      ["單卡", "罐裝"],
    );
    assert.equal(options.setCodes[0]?.label, "M6aF 已有名稱");
    assert.deepEqual(options.rarityTiers, [{ value: "Secret Rare", label: "Secret Rare" }]);
    assert.deepEqual(options.pokemonTypes, [{ value: "Fire", label: "火" }]);
    assert.deepEqual(options.languages, []);
  });

  it("omits snacks from the customer filter even when that type is stocked", () => {
    const options = buildStorefrontFilterOptions(
      { types: ["SINGLE", "FOOD_BEVERAGE", "SNACK"] },
      { productTypes: [{ value: "SNACK", label: "零食飲品" }] },
    );

    assert.deepEqual(
      options.types.map((option) => option.value),
      ["SINGLE"],
    );
  });

  it("hides a stocked choice only when every matching taxonomy row is inactive", () => {
    const facets = {
      types: ["SINGLE", "ACCESSORY", "SEALED_BOX"],
      setCodes: ["M6aF", "SV8aF"],
      rarityTiers: ["UR", "SAR"],
      pokemonTypes: ["Fire", "Darkness"],
      languages: ["en", "zh-HK", "ja"],
    };
    const hidden = buildStorefrontFilterOptions(facets, {
      productTypes: [{ value: "ACCESSORY", label: "配件", active: false }],
      setCodes: [{ value: "m6af", label: "M6aF 已有名稱", active: false }],
      rarities: [{ value: "SAR", label: "SAR", active: false }],
      pokemonAttributes: [{ value: "Fire", label: "火", active: false }],
      languages: [{ value: "ja", label: "日文版", active: false }],
    });

    assert.deepEqual(
      hidden.types.map((option) => option.value),
      ["SINGLE", "SEALED_BOX"],
    );
    assert.deepEqual(
      hidden.setCodes.map((option) => option.value),
      ["SV8aF"],
    );
    assert.deepEqual(
      hidden.rarityTiers.map((option) => option.value),
      ["UR"],
    );
    assert.deepEqual(
      hidden.pokemonTypes.map((option) => option.value),
      ["Darkness"],
    );
    assert.deepEqual(
      hidden.languages.map((option) => [option.value, option.label]),
      [
        ["zh-HK", "繁體中文版"],
        ["en", "英文版"],
      ],
    );

    const stillVisible = buildStorefrontFilterOptions(facets, {
      productTypes: [
        { value: "ACCESSORY", label: "配件", active: false },
        { value: "accessory", label: "配件", active: true },
      ],
      setCodes: [{ value: "M6aF", label: "保留", active: true }],
      languages: [{ value: "ja", label: "日文", active: true }],
    });
    assert.equal(
      stillVisible.types.some((option) => option.value === "ACCESSORY"),
      true,
    );
    assert.equal(stillVisible.setCodes.find((option) => option.value === "M6aF")?.label, "保留");
    assert.equal(stillVisible.languages.find((option) => option.value === "ja")?.label, "日文");
  });

  it("keeps stocked choices visible when taxonomy has no inactive row for them", () => {
    const options = buildStorefrontFilterOptions(
      {
        types: ["SINGLE"],
        setCodes: ["M6aF"],
        rarityTiers: ["UR"],
        pokemonTypes: ["Fire"],
        languages: ["en", "zh-HK"],
      },
      {
        setCodes: [{ value: "OTHER", label: "其他系列", active: false }],
        rarities: [{ value: "SAR", label: "SAR", active: false }],
      },
    );

    assert.deepEqual(
      options.types.map((option) => option.value),
      ["SINGLE"],
    );
    assert.deepEqual(
      options.setCodes.map((option) => option.value),
      ["M6aF"],
    );
    assert.deepEqual(
      options.rarityTiers.map((option) => option.value),
      ["UR"],
    );
    assert.deepEqual(options.pokemonTypes.map((option) => option.value), ["Fire"]);
    assert.equal(options.languages.length, 2);
  });

  it("opens every filter section that the panel renders", () => {
    const stocked = buildStorefrontFilterOptions({
      types: LIVE_TYPES,
      setCodes: ["M6aF"],
      rarityTiers: ["UR"],
      pokemonTypes: ["Fire"],
      languages: ["en", "zh-HK"],
    });
    assert.deepEqual(defaultOpenFilterSections(stocked), [
      "format",
      "rarityTier",
      "price",
      "ptype",
      "language",
    ]);

    const priceOnly = buildStorefrontFilterOptions({});
    assert.deepEqual(defaultOpenFilterSections(priceOnly), ["price"]);

    const singleLanguage = buildStorefrontFilterOptions({
      types: ["SINGLE"],
      languages: ["zh-HK"],
    });
    assert.deepEqual(defaultOpenFilterSections(singleLanguage), ["format", "price"]);
  });

  it("returns no accordions when the catalog has no facets", () => {
    assert.deepEqual(buildStorefrontFilterOptions({}), {
      types: [],
      setCodes: [],
      rarityTiers: [],
      pokemonTypes: [],
      languages: [],
    });
  });

  it("selecting a series under 單卡 also selects 單卡", () => {
    assert.deepEqual(selectStorefrontSetCode({ types: [], setCodes: [] }, "OTHER"), {
      types: ["SINGLE"],
      setCodes: ["OTHER"],
    });
    assert.deepEqual(
      selectStorefrontSetCode({ types: ["SEALED_BOX"], setCodes: [] }, "M6aF"),
      { types: ["SEALED_BOX", "SINGLE"], setCodes: ["M6aF"] },
    );
    assert.deepEqual(
      selectStorefrontSetCode({ types: ["SINGLE"], setCodes: ["M6aF"] }, "M6aF"),
      { types: ["SINGLE"], setCodes: [] },
    );
  });
});
